//! Réglages lus dans les variables d'environnement. Aucun secret n'a de
//! valeur par défaut, et aucun n'est jamais écrit dans les journaux.

use std::net::SocketAddr;
use std::time::Duration;

use thiserror::Error;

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
}

impl std::fmt::Debug for Config {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Config")
            .field("bind", &self.bind)
            .field("database_url", &"<secret>")
            .field("db_max_connections", &self.db_max_connections)
            .field("trust_proxy", &self.trust_proxy)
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

fn num<T: std::str::FromStr>(name: &'static str, default: T) -> Result<T, ConfigError> {
    match std::env::var(name) {
        Ok(v) => v.parse().map_err(|_| ConfigError::Invalid(name)),
        Err(_) => Ok(default),
    }
}
