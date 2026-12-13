//! Connexion des personnes par un fournisseur d'identité OpenID Connect
//! (Supabase Auth, Auth0, Zitadel, Keycloak...).
//!
//! WordMobile ne gère **aucun mot de passe** : la personne se connecte chez
//! le fournisseur (mot de passe, passkey, double authentification), qui lui
//! remet un jeton signé (JWT). Le serveur vérifie ce jeton à chaque requête :
//!
//! - la signature, avec les clés publiques du fournisseur (JWKS), téléchargées
//!   puis gardées en mémoire, et rechargées quand une clé inconnue apparaît
//!   (rotation des clés) ;
//! - l'algorithme, dans une liste fermée de signatures **asymétriques**
//!   (`RS256`, `ES256`, `EdDSA` par défaut) : `none` et les secrets partagés
//!   (`HS256`) sont toujours refusés ;
//! - l'émetteur (`iss`), le public visé (`aud`), l'expiration (`exp`), le
//!   début de validité (`nbf`) et le sujet (`sub`).

use std::collections::HashSet;
use std::sync::Arc;
use std::time::{Duration, Instant};

use jsonwebtoken::jwk::{Jwk, JwkSet, PublicKeyUse};
use jsonwebtoken::{Algorithm, DecodingKey, Validation};
use serde::Deserialize;
use tokio::sync::{Mutex, RwLock};

/// Délai minimum entre deux téléchargements des clés : une avalanche de
/// jetons à clé inconnue ne peut pas transformer le serveur en attaquant du
/// fournisseur.
const MIN_REFRESH: Duration = Duration::from_secs(30);
/// Les clés sont rechargées au plus tard après ce délai.
const MAX_AGE: Duration = Duration::from_secs(6 * 3600);
/// Tolérance d'horloge entre le fournisseur et le serveur.
const LEEWAY_SECS: u64 = 30;
/// Taille maximum acceptée pour le document JWKS.
const MAX_JWKS_BYTES: usize = 64 * 1024;
/// Taille maximum d'un jeton présenté.
pub const MAX_JWT_BYTES: usize = 8 * 1024;

/// Réglages OIDC.
#[derive(Debug, Clone)]
pub struct OidcConfig {
    /// Émetteur attendu (`iss`), par exemple `https://<ref>.supabase.co/auth/v1`.
    pub issuer: String,
    /// Public attendu (`aud`), par exemple `authenticated` chez Supabase.
    pub audience: String,
    /// Où lire les clés publiques.
    pub jwks: JwksSource,
    /// Algorithmes acceptés (asymétriques uniquement).
    pub algorithms: Vec<Algorithm>,
    /// Accepter la revendication `email` même sans `email_verified: true`
    /// (pour les fournisseurs qui ne délivrent un jeton qu'après
    /// confirmation de l'adresse, comme Supabase avec la confirmation activée).
    pub trust_email: bool,
}

#[derive(Debug, Clone)]
pub enum JwksSource {
    Url(String),
    /// Clés fixes (tests, ou fournisseur sans URL de clés).
    Static(JwkSet),
}

pub const DEFAULT_ALGORITHMS: [Algorithm; 3] =
    [Algorithm::RS256, Algorithm::ES256, Algorithm::EdDSA];

/// Ce que le serveur retient d'un jeton vérifié.
#[derive(Debug, Clone)]
pub struct Identity {
    pub issuer: String,
    pub subject: String,
    /// Adresse, seulement si le fournisseur la dit vérifiée.
    pub email: Option<String>,
    pub name: String,
    /// Date d'émission (secondes Unix), si présente.
    pub issued_at: Option<i64>,
    /// Application tierce à qui la personne a donné ce jeton par OAuth
    /// (revendication `client_id` de Supabase, par exemple Claude Code).
    /// Absent pour une connexion directe à l'éditeur.
    pub client_id: Option<String>,
}

#[derive(Deserialize)]
struct Claims {
    iss: String,
    sub: String,
    #[serde(default)]
    iat: Option<i64>,
    #[serde(default)]
    email: Option<String>,
    #[serde(default)]
    email_verified: Option<bool>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    preferred_username: Option<String>,
    #[serde(default)]
    user_metadata: Option<UserMetadata>,
    #[serde(default)]
    client_id: Option<String>,
}

/// Champs que Supabase range dans `user_metadata`.
#[derive(Deserialize)]
struct UserMetadata {
    #[serde(default)]
    full_name: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    email_verified: Option<bool>,
}

#[derive(Debug, thiserror::Error)]
pub enum OidcError {
    #[error("jeton refusé : {0}")]
    Rejected(&'static str),
    #[error("clés du fournisseur indisponibles")]
    KeysUnavailable,
}

struct Cache {
    keys: JwkSet,
    fetched_at: Option<Instant>,
}

/// Vérifie les jetons d'un fournisseur. Se partage entre les requêtes.
pub struct Verifier {
    config: OidcConfig,
    cache: RwLock<Cache>,
    /// Une seule recharge des clés à la fois.
    refresh: Mutex<()>,
    http: reqwest::Client,
}

impl Verifier {
    pub fn new(config: OidcConfig) -> Arc<Self> {
        let keys = match &config.jwks {
            JwksSource::Static(set) => set.clone(),
            JwksSource::Url(_) => JwkSet { keys: Vec::new() },
        };
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .connect_timeout(Duration::from_secs(3))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent("wordmobile-server")
            .build()
            .expect("client HTTP");
        Arc::new(Verifier {
            config,
            cache: RwLock::new(Cache {
                keys,
                fetched_at: None,
            }),
            refresh: Mutex::new(()),
            http,
        })
    }

    pub fn config(&self) -> &OidcConfig {
        &self.config
    }

    /// Vérifie un jeton et en extrait l'identité.
    pub async fn verify(&self, token: &str) -> Result<Identity, OidcError> {
        if token.len() > MAX_JWT_BYTES {
            return Err(OidcError::Rejected("trop long"));
        }
        let header =
            jsonwebtoken::decode_header(token).map_err(|_| OidcError::Rejected("en-tête"))?;
        if !self.config.algorithms.contains(&header.alg) || !is_asymmetric(header.alg) {
            return Err(OidcError::Rejected("algorithme non accepté"));
        }
        let kid = header.kid.as_deref();
        let jwk = match self.find_key(kid, header.alg).await {
            Some(k) => k,
            None => {
                // Clé inconnue : le fournisseur a peut-être fait tourner ses clés.
                self.reload(false).await?;
                self.find_key(kid, header.alg)
                    .await
                    .ok_or(OidcError::Rejected("clé inconnue"))?
            }
        };
        let key = DecodingKey::from_jwk(&jwk).map_err(|_| OidcError::Rejected("clé"))?;

        let mut v = Validation::new(header.alg);
        v.algorithms = vec![header.alg];
        v.leeway = LEEWAY_SECS;
        v.validate_exp = true;
        v.validate_nbf = true;
        v.set_issuer(&[&self.config.issuer]);
        v.set_audience(&[&self.config.audience]);
        v.set_required_spec_claims(&["exp", "iss", "aud", "sub"]);

        let data = jsonwebtoken::decode::<Claims>(token, &key, &v)
            .map_err(|_| OidcError::Rejected("signature ou revendications"))?;
        let c = data.claims;
        if c.sub.is_empty() || c.sub.len() > 255 || c.sub.chars().any(char::is_control) {
            return Err(OidcError::Rejected("sujet"));
        }
        let meta = c.user_metadata.as_ref();
        let verified = c.email_verified.unwrap_or(false)
            || meta.and_then(|m| m.email_verified).unwrap_or(false)
            || self.config.trust_email;
        let email = c
            .email
            .map(|e| e.trim().to_lowercase())
            .filter(|e| verified && is_plausible_email(e));
        let name = [
            c.name.clone(),
            meta.and_then(|m| m.full_name.clone()),
            meta.and_then(|m| m.name.clone()),
            c.preferred_username.clone(),
            email
                .as_ref()
                .and_then(|e| e.split('@').next().map(str::to_owned)),
        ]
        .into_iter()
        .flatten()
        .map(|n| clean_display_name(&n))
        .find(|n| !n.is_empty())
        .unwrap_or_else(|| "Nouvelle personne".to_owned());
        let client_id = match c.client_id {
            None => None,
            Some(id)
                if !id.is_empty()
                    && id.len() <= 255
                    && id.bytes().all(|b| b.is_ascii_graphic()) =>
            {
                Some(id)
            }
            // Un jeton d'application dont on ne peut pas lire l'application
            // est refusé, plutôt que pris pour une connexion directe.
            Some(_) => return Err(OidcError::Rejected("client_id")),
        };
        Ok(Identity {
            issuer: c.iss,
            subject: c.sub,
            email,
            name,
            issued_at: c.iat,
            client_id,
        })
    }

    async fn find_key(&self, kid: Option<&str>, alg: Algorithm) -> Option<Jwk> {
        let stale = {
            let cache = self.cache.read().await;
            matches!(self.config.jwks, JwksSource::Url(_))
                && cache.fetched_at.is_none_or(|t| t.elapsed() > MAX_AGE)
        };
        if stale {
            // Échec de rechargement : on garde les anciennes clés.
            let _ = self.reload(true).await;
        }
        let cache = self.cache.read().await;
        cache
            .keys
            .keys
            .iter()
            .filter(|k| {
                !matches!(k.common.public_key_use, Some(PublicKeyUse::Encryption))
                    && k.common
                        .key_algorithm
                        .is_none_or(|a| a.to_string() == format!("{alg:?}"))
            })
            .find(|k| match kid {
                Some(kid) => k.common.key_id.as_deref() == Some(kid),
                // Sans `kid`, on n'accepte que s'il n'y a qu'une clé.
                None => cache.keys.keys.len() == 1,
            })
            .cloned()
    }

    /// Recharge les clés depuis l'URL du fournisseur, au plus une fois toutes
    /// les 30 secondes (sauf `force` pour la première lecture ou l'âge maximum).
    async fn reload(&self, force: bool) -> Result<(), OidcError> {
        let JwksSource::Url(url) = &self.config.jwks else {
            return Ok(());
        };
        let _guard = self.refresh.lock().await;
        {
            let cache = self.cache.read().await;
            if let Some(t) = cache.fetched_at {
                if t.elapsed() < MIN_REFRESH || (force && t.elapsed() <= MAX_AGE) {
                    return Ok(());
                }
            }
        }
        let result = self.fetch(url).await;
        let mut cache = self.cache.write().await;
        // Même en cas d'échec, on attend avant de réessayer.
        cache.fetched_at = Some(Instant::now());
        match result {
            Ok(keys) => {
                cache.keys = keys;
                Ok(())
            }
            Err(e) => {
                tracing::warn!(error = %e, "téléchargement des clés OIDC impossible");
                if cache.keys.keys.is_empty() {
                    // Rien de connu : réessayer dès la requête suivante.
                    cache.fetched_at = None;
                }
                Err(OidcError::KeysUnavailable)
            }
        }
    }

    async fn fetch(&self, url: &str) -> Result<JwkSet, Box<dyn std::error::Error + Send + Sync>> {
        let mut res = self.http.get(url).send().await?.error_for_status()?;
        let mut body = Vec::new();
        while let Some(chunk) = res.chunk().await? {
            body.extend_from_slice(&chunk);
            if body.len() > MAX_JWKS_BYTES {
                return Err("document JWKS trop volumineux".into());
            }
        }
        let mut set: JwkSet = serde_json::from_slice(&body)?;
        // Les clés symétriques ou d'un type inconnu sont ignorées.
        set.keys.retain(|k| {
            k.is_supported()
                && !matches!(
                    k.algorithm,
                    jsonwebtoken::jwk::AlgorithmParameters::OctetKey(_)
                )
        });
        Ok(set)
    }
}

fn is_asymmetric(alg: Algorithm) -> bool {
    !matches!(alg, Algorithm::HS256 | Algorithm::HS384 | Algorithm::HS512)
}

fn is_plausible_email(e: &str) -> bool {
    let n = e.chars().count();
    (3..=320).contains(&n)
        && e.matches('@').count() == 1
        && !e.starts_with('@')
        && !e.ends_with('@')
        && !e.chars().any(|c| c.is_control() || c.is_whitespace())
}

/// Nom affiché : sans caractères de contrôle, 100 caractères au plus.
pub fn clean_display_name(raw: &str) -> String {
    raw.chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim()
        .chars()
        .take(100)
        .collect::<String>()
        .trim()
        .to_owned()
}

/// Lit la liste d'algorithmes d'une variable comme `RS256,ES256`.
pub fn parse_algorithms(s: &str) -> Option<Vec<Algorithm>> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for part in s.split(',').map(str::trim).filter(|p| !p.is_empty()) {
        let alg = match part {
            "RS256" => Algorithm::RS256,
            "RS384" => Algorithm::RS384,
            "RS512" => Algorithm::RS512,
            "PS256" => Algorithm::PS256,
            "PS384" => Algorithm::PS384,
            "PS512" => Algorithm::PS512,
            "ES256" => Algorithm::ES256,
            "ES384" => Algorithm::ES384,
            "EdDSA" => Algorithm::EdDSA,
            _ => return None,
        };
        if seen.insert(part) {
            out.push(alg);
        }
    }
    (!out.is_empty()).then_some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn algorithms_list_refuses_symmetric_and_unknown() {
        assert_eq!(
            parse_algorithms("ES256, RS256").unwrap(),
            vec![Algorithm::ES256, Algorithm::RS256]
        );
        assert!(parse_algorithms("HS256").is_none());
        assert!(parse_algorithms("none").is_none());
        assert!(parse_algorithms("").is_none());
    }

    #[test]
    fn display_names_are_cleaned() {
        assert_eq!(clean_display_name("  Ada\u{0007} L. "), "Ada L.");
        assert_eq!(clean_display_name(&"x".repeat(300)).chars().count(), 100);
    }

    #[test]
    fn emails_are_checked() {
        assert!(is_plausible_email("ada@example.com"));
        assert!(!is_plausible_email("ada"));
        assert!(!is_plausible_email("a@b@c"));
        assert!(!is_plausible_email("ada @example.com"));
    }
}
