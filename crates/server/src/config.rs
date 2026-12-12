//! Réglages lus dans les variables d'environnement. Aucun secret n'a de
//! valeur par défaut, et aucun n'est jamais écrit dans les journaux.

use std::net::SocketAddr;
use std::time::Duration;

use thiserror::Error;

use crate::oidc::{parse_algorithms, JwksSource, OidcConfig, DEFAULT_ALGORITHMS};

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("variable d'environnement manquante : {0}")]
    Missing(&'static str),
    #[error("valeur invalide pour {0}")]
    Invalid(&'static str),
}

/// Réglages du serveur.
#[derive(Clone)]
pub struct Config {
    /// Adresse d'écoute.
    pub bind: SocketAddr,
    /// Chaîne de connexion PostgreSQL (secret : jamais journalisée).
    pub database_url: String,
    /// Connexions maximum ouvertes vers la base, par copie du serveur.
    pub db_max_connections: u32,
    /// Délai maximum d'une requête SQL.
    pub db_statement_timeout: Duration,
    /// Délai maximum d'une requête HTTP complète.
    pub request_timeout: Duration,
    /// Taille maximum d'un corps de requête (un design fait au plus 2 Mio).
    pub max_body_bytes: usize,
    /// Requêtes par seconde autorisées par adresse IP, et rafale.
    pub ip_rate_per_sec: u32,
    pub ip_burst: u32,
    /// Requêtes par seconde autorisées par compte, et rafale.
    pub user_rate_per_sec: u32,
    pub user_burst: u32,
    /// Lire l'adresse du client dans `X-Forwarded-For` (seulement derrière
    /// un proxy de confiance, comme celui de Render).
    pub trust_proxy: bool,
    /// Nombre de révisions gardées dans l'historique de chaque design.
    pub keep_versions: i64,
    /// Nombre maximum de projets par équipe.
    pub max_projects_per_org: i64,
    /// Nombre maximum de jetons actifs par compte.
    pub max_tokens_per_user: i64,
    /// Rôle PostgreSQL pris par chaque connexion de l'API (sans BYPASSRLS),
    /// pour que la sécurité au niveau des lignes s'applique.
    pub db_app_role: String,
    /// Connexion OIDC (absente : seuls les jetons d'API `wm_` sont acceptés).
    pub oidc: Option<OidcConfig>,
    /// Nombre maximum de membres par équipe.
    pub max_members_per_org: i64,
    /// Nombre maximum d'invitations en attente par équipe.
    pub max_pending_invitations: i64,
}

impl std::fmt::Debug for Config {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Config")
            .field("bind", &self.bind)
            .field("database_url", &"<secret>")
            .field("db_max_connections", &self.db_max_connections)
            .field("trust_proxy", &self.trust_proxy)
            .field("db_app_role", &self.db_app_role)
            .field(
                "oidc_issuer",
                &self.oidc.as_ref().map(|o| o.issuer.as_str()),
            )
            .finish_non_exhaustive()
    }
}

impl Config {
    /// Réglages par défaut, avec la base donnée. Utile pour les tests.
    pub fn with_database_url(database_url: impl Into<String>) -> Self {
        Config {
            bind: SocketAddr::from(([127, 0, 0, 1], 8080)),
            database_url: database_url.into(),
            db_max_connections: 10,
            db_statement_timeout: Duration::from_secs(5),
            request_timeout: Duration::from_secs(15),
            max_body_bytes: wordmobile_validator::Limits::default().max_bytes,
            ip_rate_per_sec: 20,
            ip_burst: 60,
            user_rate_per_sec: 10,
            user_burst: 40,
            trust_proxy: false,
            keep_versions: 100,
            max_projects_per_org: 1_000,
            max_tokens_per_user: 20,
            db_app_role: "wordmobile_app".into(),
            oidc: None,
            max_members_per_org: 200,
            max_pending_invitations: 50,
        }
    }

    /// Lit les réglages dans l'environnement.
    ///
    /// `PORT` (fourni par Render) fait écouter sur `0.0.0.0:PORT` ;
    /// sinon `BIND_ADDR`, sinon `127.0.0.1:8080`.
    pub fn from_env() -> Result<Self, ConfigError> {
        let database_url =
            std::env::var("DATABASE_URL").map_err(|_| ConfigError::Missing("DATABASE_URL"))?;
        let mut c = Config::with_database_url(database_url);
        if let Ok(port) = std::env::var("PORT") {
            let port: u16 = port.parse().map_err(|_| ConfigError::Invalid("PORT"))?;
            c.bind = SocketAddr::from(([0, 0, 0, 0], port));
        } else if let Ok(addr) = std::env::var("BIND_ADDR") {
            c.bind = addr
                .parse()
                .map_err(|_| ConfigError::Invalid("BIND_ADDR"))?;
        }
        c.db_max_connections = num("DB_MAX_CONNECTIONS", c.db_max_connections)?;
        c.ip_rate_per_sec = num("RATE_LIMIT_IP_PER_SEC", c.ip_rate_per_sec)?;
        c.ip_burst = num("RATE_LIMIT_IP_BURST", c.ip_burst)?;
        c.user_rate_per_sec = num("RATE_LIMIT_USER_PER_SEC", c.user_rate_per_sec)?;
        c.user_burst = num("RATE_LIMIT_USER_BURST", c.user_burst)?;
        c.keep_versions = num("KEEP_DESIGN_VERSIONS", c.keep_versions)?;
        c.trust_proxy = matches!(
            std::env::var("TRUST_PROXY").as_deref(),
            Ok("1") | Ok("true")
        );
        if let Ok(role) = std::env::var("DB_APP_ROLE") {
            c.db_app_role = role;
        }
        if !is_identifier(&c.db_app_role) {
            return Err(ConfigError::Invalid("DB_APP_ROLE"));
        }
        c.oidc = oidc_from_env()?;
        if c.db_max_connections == 0
            || c.ip_rate_per_sec == 0
            || c.ip_burst == 0
            || c.user_rate_per_sec == 0
            || c.user_burst == 0
            || c.keep_versions < 1
        {
            return Err(ConfigError::Invalid("valeurs nulles"));
        }
        Ok(c)
    }
}

/// Nom de rôle PostgreSQL sûr : il est écrit dans `SET ROLE`, qui
/// n'accepte pas de paramètre lié.
pub fn is_identifier(s: &str) -> bool {
    let mut chars = s.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_lowercase() || c == '_')
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
        && s.len() <= 63
}

/// `OIDC_ISSUER` active la connexion OIDC. `OIDC_AUDIENCE` est alors
/// obligatoire ; `OIDC_JWKS_URL` vaut par défaut `<émetteur>/.well-known/jwks.json`
/// (cas de Supabase et d'Auth0).
fn oidc_from_env() -> Result<Option<OidcConfig>, ConfigError> {
    let Ok(issuer) = std::env::var("OIDC_ISSUER") else {
        return Ok(None);
    };
    let issuer = issuer.trim().to_owned();
    if !issuer.starts_with("https://") && !issuer.starts_with("http://localhost") {
        return Err(ConfigError::Invalid("OIDC_ISSUER (https:// obligatoire)"));
    }
    let audience =
        std::env::var("OIDC_AUDIENCE").map_err(|_| ConfigError::Missing("OIDC_AUDIENCE"))?;
    let jwks_url = std::env::var("OIDC_JWKS_URL")
        .unwrap_or_else(|_| format!("{}/.well-known/jwks.json", issuer.trim_end_matches('/')));
    if !jwks_url.starts_with("https://") && !jwks_url.starts_with("http://localhost") {
        return Err(ConfigError::Invalid("OIDC_JWKS_URL (https:// obligatoire)"));
    }
    let algorithms = match std::env::var("OIDC_ALGORITHMS") {
        Ok(s) => parse_algorithms(&s).ok_or(ConfigError::Invalid("OIDC_ALGORITHMS"))?,
        Err(_) => DEFAULT_ALGORITHMS.to_vec(),
    };
    Ok(Some(OidcConfig {
        issuer,
        audience,
        jwks: JwksSource::Url(jwks_url),
        algorithms,
        trust_email: matches!(
            std::env::var("OIDC_TRUST_EMAIL").as_deref(),
            Ok("1") | Ok("true")
        ),
    }))
}

fn num<T: std::str::FromStr>(name: &'static str, default: T) -> Result<T, ConfigError> {
    match std::env::var(name) {
        Ok(v) => v.parse().map_err(|_| ConfigError::Invalid(name)),
        Err(_) => Ok(default),
    }
}
