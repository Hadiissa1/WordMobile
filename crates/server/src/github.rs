//! Le lien permanent avec GitHub (docs/48), par une GitHub App.
//!
//! La personne accepte une fois sur GitHub et y choisit ses dépôts. GitHub
//! donne alors deux jetons : un d'accès (8 heures) et un de renouvellement
//! (6 mois, remplacé à chaque usage). Le serveur les garde chiffrés ; il ne
//! donne à l'éditeur que celui de 8 heures, et l'éditeur parle lui-même à
//! GitHub, comme avant.
//!
//! Un seul secret à régler, celui de l'application (`GITHUB_APP_CLIENT_SECRET`).
//! La clé de chiffrement et celle des demandes en sont tirées : changer ce
//! secret défait les liens, et chacun relie GitHub à nouveau.

use std::time::Duration;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::{DateTime, TimeDelta, Utc};
use rand::RngCore;
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM, NONCE_LEN};
use ring::hmac;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::config::{secret, ConfigError};

/// Durée d'une demande : le temps d'accepter sur GitHub.
const STATE_MINUTES: i64 = 15;
/// Plus court que `idle_in_transaction_session_timeout` : un renouvellement
/// attend GitHub avec sa ligne verrouillée.
const TIMEOUT: Duration = Duration::from_secs(6);
const NONCE: usize = 16;

/// Réglages de la GitHub App. Absents : le lien n'est pas proposé.
#[derive(Clone)]
pub struct GitHubConfig {
    pub client_id: String,
    /// Secret : jamais journalisé, jamais renvoyé.
    pub client_secret: String,
    /// Le nom de l'application dans son adresse : `github.com/apps/<slug>`.
    pub slug: String,
    /// Changées seulement pour les tests.
    pub web_url: String,
    pub api_url: String,
}

impl std::fmt::Debug for GitHubConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("GitHubConfig")
            .field("client_id", &self.client_id)
            .field("client_secret", &"<secret>")
            .field("slug", &self.slug)
            .finish_non_exhaustive()
    }
}

impl GitHubConfig {
    /// Il faut les trois réglages.
    pub fn from_env() -> Result<Option<Self>, ConfigError> {
        let var = |name| {
            std::env::var(name)
                .ok()
                .map(|v: String| v.trim().to_owned())
                .filter(|v| !v.is_empty())
        };
        let client_id = var("GITHUB_APP_CLIENT_ID");
        let slug = var("GITHUB_APP_SLUG");
        let client_secret = secret("GITHUB_APP_CLIENT_SECRET")?.map(|s| s.trim().to_owned());
        // Le secret est collé à la main, avant ou après le reste : tant qu'il
        // manque un réglage, le lien reste simplement fermé.
        let (Some(client_id), Some(slug), Some(client_secret)) = (client_id, slug, client_secret)
        else {
            return Ok(None);
        };
        let simple = |s: &str| {
            s.len() <= 100
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.')
        };
        if !simple(&client_id) {
            return Err(ConfigError::Invalid("GITHUB_APP_CLIENT_ID"));
        }
        if !simple(&slug) {
            return Err(ConfigError::Invalid("GITHUB_APP_SLUG"));
        }
        // GitHub donne 40 caractères : bien moins, c'est une erreur de copie.
        if client_secret.len() < 32 {
            return Err(ConfigError::Invalid("GITHUB_APP_CLIENT_SECRET"));
        }
        Ok(Some(GitHubConfig {
            client_id,
            client_secret,
            slug,
            web_url: "https://github.com".into(),
            api_url: "https://api.github.com".into(),
        }))
    }
}

/// Pourquoi GitHub n'a pas donné ce qu'on lui demandait.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GitHubError {
    /// Code ou jeton refusé : la personne doit recommencer.
    Refused,
    /// GitHub en panne, trop lent, ou réglage de l'application à corriger.
    Unavailable,
}

/// Les jetons reçus de GitHub, en clair : jamais journalisés.
pub struct Tokens {
    pub access: String,
    pub access_expires_at: DateTime<Utc>,
    pub refresh: String,
    pub refresh_expires_at: DateTime<Utc>,
}

#[derive(Deserialize)]
struct Answer {
    access_token: Option<String>,
    expires_in: Option<i64>,
    refresh_token: Option<String>,
    refresh_token_expires_in: Option<i64>,
    error: Option<String>,
}

pub struct GitHub {
    cfg: GitHubConfig,
    http: reqwest::Client,
    seal: LessSafeKey,
    sign: hmac::Key,
}

impl GitHub {
    pub fn new(cfg: GitHubConfig) -> Self {
        let http = reqwest::Client::builder()
            .timeout(TIMEOUT)
            .connect_timeout(Duration::from_secs(3))
            // Le secret ne doit jamais suivre une redirection.
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(concat!("wordmobile-server/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("client HTTP");
        let root = hmac::Key::new(hmac::HMAC_SHA256, cfg.client_secret.as_bytes());
        let derive = |what: &[u8]| hmac::sign(&root, what);
        let seal = UnboundKey::new(&AES_256_GCM, derive(b"wordmobile/github/jetons/1").as_ref())
            .expect("clé de 32 octets");
        let sign = hmac::Key::new(
            hmac::HMAC_SHA256,
            derive(b"wordmobile/github/demande/1").as_ref(),
        );
        GitHub {
            cfg,
            http,
            seal: LessSafeKey::new(seal),
            sign,
        }
    }

    /// Où la personne choisit les dépôts que WordMobile peut voir.
    pub fn choose_url(&self) -> String {
        format!(
            "{}/apps/{}/installations/new",
            self.cfg.web_url, self.cfg.slug
        )
    }

    // ---------- La demande ----------

    fn state_mac(&self, user: Uuid, body: &[u8]) -> hmac::Tag {
        let mut ctx = hmac::Context::with_key(&self.sign);
        ctx.update(b"state");
        ctx.update(user.as_bytes());
        ctx.update(body);
        ctx.sign()
    }

    /// Preuve PKCE : recalculée au retour, donc jamais gardée ni envoyée au
    /// navigateur.
    fn verifier(&self, state: &str) -> String {
        let mut ctx = hmac::Context::with_key(&self.sign);
        ctx.update(b"pkce");
        ctx.update(state.as_bytes());
        URL_SAFE_NO_PAD.encode(ctx.sign())
    }

    /// L'adresse de GitHub où accepter. `state` est signé pour cette personne :
    /// un lien préparé par quelqu'un d'autre est refusé au retour.
    pub fn authorize_url(&self, user: Uuid) -> String {
        self.authorize_url_until(user, Utc::now() + TimeDelta::minutes(STATE_MINUTES))
    }

    fn authorize_url_until(&self, user: Uuid, until: DateTime<Utc>) -> String {
        let mut body = [0u8; NONCE + 8];
        rand::rng().fill_bytes(&mut body[..NONCE]);
        body[NONCE..].copy_from_slice(&until.timestamp().to_be_bytes());
        let mut state = body.to_vec();
        state.extend_from_slice(self.state_mac(user, &body).as_ref());
        let state = URL_SAFE_NO_PAD.encode(state);
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(self.verifier(&state)));
        // Sans `redirect_uri`, GitHub revient à l'adresse déclarée par
        // l'application. Tout ici est déjà sûr dans une adresse.
        format!(
            "{}/login/oauth/authorize?client_id={}&state={state}&code_challenge={challenge}&code_challenge_method=S256",
            self.cfg.web_url, self.cfg.client_id
        )
    }

    fn check_state(&self, user: Uuid, state: &str) -> bool {
        let Ok(raw) = URL_SAFE_NO_PAD.decode(state) else {
            return false;
        };
        if raw.len() != NONCE + 8 + 32 {
            return false;
        }
        let (body, mac) = raw.split_at(NONCE + 8);
        let mut ctx = b"state".to_vec();
        ctx.extend_from_slice(user.as_bytes());
        ctx.extend_from_slice(body);
        // Comparaison en temps constant.
        if hmac::verify(&self.sign, &ctx, mac).is_err() {
            return false;
        }
        let until = i64::from_be_bytes(body[NONCE..].try_into().expect("8 octets"));
        until > Utc::now().timestamp()
    }

    // ---------- Les échanges avec GitHub ----------

    /// Échange le code du retour contre les jetons.
    pub async fn exchange(
        &self,
        user: Uuid,
        code: &str,
        state: &str,
    ) -> Result<Tokens, GitHubError> {
        if !self.check_state(user, state) {
            return Err(GitHubError::Refused);
        }
        self.tokens(&[("code", code), ("code_verifier", &self.verifier(state))])
            .await
    }

    /// De nouveaux jetons. Les anciens cessent de marcher.
    pub async fn refresh(&self, refresh: &str) -> Result<Tokens, GitHubError> {
        self.tokens(&[("grant_type", "refresh_token"), ("refresh_token", refresh)])
            .await
    }

    async fn tokens(&self, more: &[(&str, &str)]) -> Result<Tokens, GitHubError> {
        let mut body = serde_json::json!({
            "client_id": self.cfg.client_id,
            "client_secret": self.cfg.client_secret,
        });
        for (k, v) in more {
            body[*k] = (*v).into();
        }
        let res = self
            .http
            .post(format!("{}/login/oauth/access_token", self.cfg.web_url))
            .header("accept", "application/json")
            .json(&body)
            .send()
            .await
            .map_err(unreachable)?;
        let status = res.status().as_u16();
        // GitHub dit ses refus avec un statut 200 et un champ `error`.
        let answer: Answer = res.json().await.map_err(unreachable)?;
        if let Some(error) = answer.error.as_deref() {
            if matches!(
                error,
                "bad_verification_code" | "bad_refresh_token" | "unverified_user_email"
            ) {
                return Err(GitHubError::Refused);
            }
            // Secret faux, application suspendue... : les liens restent.
            let error: String = error.chars().take(60).collect();
            tracing::error!(
                status,
                error,
                "GitHub refuse l'application : réglage à voir"
            );
            return Err(GitHubError::Unavailable);
        }
        let now = Utc::now();
        match answer {
            Answer {
                access_token: Some(access),
                expires_in: Some(a),
                refresh_token: Some(refresh),
                refresh_token_expires_in: Some(r),
                ..
            } => Ok(Tokens {
                access,
                access_expires_at: now + TimeDelta::seconds(a.clamp(0, 86_400)),
                refresh,
                refresh_expires_at: now + TimeDelta::seconds(r.clamp(0, 31_536_000)),
            }),
            _ => {
                tracing::error!(
                    status,
                    "réponse de GitHub incomplète : l'expiration des jetons est-elle activée ?"
                );
                Err(GitHubError::Unavailable)
            }
        }
    }

    /// Le nom du compte GitHub relié.
    pub async fn login(&self, access: &str) -> Result<String, GitHubError> {
        #[derive(Deserialize)]
        struct Account {
            login: String,
        }
        let res = self
            .http
            .get(format!("{}/user", self.cfg.api_url))
            .bearer_auth(access)
            .header("accept", "application/vnd.github+json")
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(unreachable)?;
        Ok(res.json::<Account>().await.map_err(unreachable)?.login)
    }

    /// Retire l'accès chez GitHub : tous les jetons de cette personne pour
    /// WordMobile cessent de marcher.
    pub async fn revoke(&self, access: &str) -> Result<(), GitHubError> {
        self.http
            .delete(format!(
                "{}/applications/{}/grant",
                self.cfg.api_url, self.cfg.client_id
            ))
            .basic_auth(&self.cfg.client_id, Some(&self.cfg.client_secret))
            .header("accept", "application/vnd.github+json")
            .json(&serde_json::json!({ "access_token": access }))
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(unreachable)?;
        Ok(())
    }

    // ---------- Le chiffrement ----------

    /// `nonce || texte chiffré || étiquette`. Lié à la personne et à l'usage :
    /// une ligne copiée vers un autre compte ne s'ouvre pas.
    pub fn close(&self, user: Uuid, what: &str, text: &str) -> Vec<u8> {
        let mut nonce = [0u8; NONCE_LEN];
        rand::rng().fill_bytes(&mut nonce);
        let mut data = text.as_bytes().to_vec();
        self.seal
            .seal_in_place_append_tag(
                Nonce::assume_unique_for_key(nonce),
                aad(user, what),
                &mut data,
            )
            .expect("jeton de quelques octets");
        [nonce.as_slice(), &data].concat()
    }

    /// `None` : abîmé, ou chiffré avec un autre secret.
    pub fn open(&self, user: Uuid, what: &str, sealed: &[u8]) -> Option<String> {
        let (nonce, data) = sealed.split_at_checked(NONCE_LEN)?;
        let nonce = Nonce::try_assume_unique_for_key(nonce).ok()?;
        let mut data = data.to_vec();
        let text = self
            .seal
            .open_in_place(nonce, aad(user, what), &mut data)
            .ok()?;
        String::from_utf8(text.to_vec()).ok()
    }
}

fn aad(user: Uuid, what: &str) -> Aad<Vec<u8>> {
    Aad::from([user.as_bytes().as_slice(), what.as_bytes()].concat())
}

/// Sans l'adresse ni le corps : rien de secret ne va au journal.
fn unreachable(e: reqwest::Error) -> GitHubError {
    tracing::warn!(error = %e.without_url(), "GitHub injoignable ou réponse illisible");
    GitHubError::Unavailable
}

#[cfg(test)]
mod tests {
    use super::*;

    fn github(secret: &str) -> GitHub {
        GitHub::new(GitHubConfig {
            client_id: "Iv23test".into(),
            client_secret: secret.into(),
            slug: "wordmobile".into(),
            web_url: "https://github.com".into(),
            api_url: "https://api.github.com".into(),
        })
    }
    fn state(url: &str) -> String {
        let (_, rest) = url.split_once("&state=").unwrap();
        rest.split('&').next().unwrap().to_owned()
    }

    #[test]
    fn a_request_only_serves_its_person_and_expires() {
        let (g, ada, bob) = (github("s1"), Uuid::new_v4(), Uuid::new_v4());
        let s = state(&g.authorize_url(ada));
        assert!(g.check_state(ada, &s));
        assert!(!g.check_state(bob, &s));
        assert!(!github("s2").check_state(ada, &s));
        for bad in ["", "abc", &s[1..], &format!("{s}AAAA")] {
            assert!(!g.check_state(ada, bad), "{bad}");
        }
        let old = state(&g.authorize_url_until(ada, Utc::now() - TimeDelta::seconds(1)));
        assert!(!g.check_state(ada, &old));
    }

    #[test]
    fn tokens_open_only_for_their_person_use_and_secret() {
        let (g, ada) = (github("s1"), Uuid::new_v4());
        let sealed = g.close(ada, "access", "ghu_abc");
        assert_ne!(sealed, g.close(ada, "access", "ghu_abc"));
        assert_eq!(g.open(ada, "access", &sealed).as_deref(), Some("ghu_abc"));
        assert_eq!(g.open(ada, "refresh", &sealed), None);
        assert_eq!(g.open(Uuid::new_v4(), "access", &sealed), None);
        assert_eq!(github("s2").open(ada, "access", &sealed), None);
        assert_eq!(g.open(ada, "access", &sealed[..8]), None);
    }

    #[test]
    fn the_secret_is_never_shown() {
        let c = github("tres-secret").cfg;
        assert!(!format!("{c:?}").contains("tres-secret"));
    }
}
