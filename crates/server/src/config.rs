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
    #[error("fichier illisible pour {0}_FILE")]
    Unreadable(&'static str),
}

/// Réglages du serveur.
#[derive(Clone)]
pub struct Config {
    /// Adresse d'écoute.
    pub bind: SocketAddr,
    /// Chaîne de connexion PostgreSQL (secret : jamais journalisée).
    pub database_url: String,
    /// Mot de passe donné à part : il remplace celui de l'adresse, qui se colle
    /// alors telle que Supabase la montre (`[YOUR-PASSWORD]`).
    pub database_password: Option<String>,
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
    /// Nombre de proxys de confiance qui ajoutent chacun une adresse à
    /// `X-Forwarded-For` (1 par défaut). L'adresse du client est celle
    /// placée par le plus lointain d'entre eux : la n-ième en partant de la
    /// droite. Ce qui est plus à gauche peut être inventé par le client.
    pub proxy_hops: usize,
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
    /// Redis pour les limites de débit partagées (secret : jamais
    /// journalisé). Absent : compteurs en mémoire, propres à chaque copie.
    pub redis_url: Option<String>,
    /// Préfixe des clés Redis (plusieurs environnements sur un même Redis).
    pub redis_prefix: String,
    /// Délai maximum d'une demande à Redis ; au-delà, la mémoire prend le relais.
    pub redis_timeout: Duration,
    /// Sites web (origines exactes, ex. `https://app.wordmobile.dev`) dont
    /// les pages peuvent appeler l'API depuis le navigateur : l'éditeur.
    /// Vide : aucun site, seuls les clients hors navigateur (scripts,
    /// Claude Code) peuvent appeler l'API.
    pub cors_origins: Vec<String>,
    /// Adresse publique du serveur (ex. `https://api.wordmobile.dev`), sans
    /// barre finale. Sert à annoncer le serveur MCP (`<adresse>/mcp`) aux
    /// clients OAuth comme Claude Code. Absente : pas de découverte OAuth,
    /// seuls les jetons donnés à la main fonctionnent.
    pub public_url: Option<String>,
    /// Étape 4 : réglages de l'IA (absents : IA désactivée).
    pub ai: Option<crate::ai::AiConfig>,
    /// GitHub App du lien permanent (absente : lien non proposé).
    pub github: Option<crate::github::GitHubConfig>,
}

impl std::fmt::Debug for Config {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Config")
            .field("bind", &self.bind)
            .field("database_url", &"<secret>")
            .field(
                "database_password",
                &self.database_password.as_ref().map(|_| "<secret>"),
            )
            .field("db_max_connections", &self.db_max_connections)
            .field("trust_proxy", &self.trust_proxy)
            .field("db_app_role", &self.db_app_role)
            .field("redis_url", &self.redis_url.as_ref().map(|_| "<secret>"))
            .field("redis_prefix", &self.redis_prefix)
            .field("cors_origins", &self.cors_origins)
            .field("public_url", &self.public_url)
            .field("ai", &self.ai)
            .field("github", &self.github)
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
            database_password: None,
            db_max_connections: 10,
            db_statement_timeout: Duration::from_secs(5),
            request_timeout: Duration::from_secs(15),
            max_body_bytes: wordmobile_validator::Limits::default().max_bytes,
            ip_rate_per_sec: 20,
            ip_burst: 60,
            user_rate_per_sec: 10,
            user_burst: 40,
            trust_proxy: false,
            proxy_hops: 1,
            keep_versions: 100,
            max_projects_per_org: 1_000,
            max_tokens_per_user: 20,
            db_app_role: "wordmobile_app".into(),
            oidc: None,
            max_members_per_org: 200,
            max_pending_invitations: 50,
            redis_url: None,
            redis_prefix: "wm:".into(),
            redis_timeout: Duration::from_millis(250),
            cors_origins: Vec::new(),
            public_url: None,
            ai: None,
            github: None,
        }
    }

    /// Lit les réglages dans l'environnement.
    ///
    /// `PORT` (fourni par Render) fait écouter sur `0.0.0.0:PORT` ;
    /// sinon `BIND_ADDR`, sinon `127.0.0.1:8080`.
    pub fn from_env() -> Result<Self, ConfigError> {
        let database_url = secret("DATABASE_URL")?.ok_or(ConfigError::Missing("DATABASE_URL"))?;
        let mut c = Config::with_database_url(database_url);
        c.database_password = secret("DATABASE_PASSWORD")?;
        if c.database_password.is_none() && c.database_url.contains("[YOUR-PASSWORD]") {
            return Err(ConfigError::Missing("DATABASE_PASSWORD"));
        }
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
        c.proxy_hops = num("TRUST_PROXY_HOPS", c.proxy_hops)?;
        if !(1..=5).contains(&c.proxy_hops) {
            return Err(ConfigError::Invalid("TRUST_PROXY_HOPS"));
        }
        if let Ok(role) = std::env::var("DB_APP_ROLE") {
            c.db_app_role = role;
        }
        if !is_identifier(&c.db_app_role) {
            return Err(ConfigError::Invalid("DB_APP_ROLE"));
        }
        c.oidc = oidc_from_env()?;
        c.redis_url = secret("REDIS_URL")?;
        if let Some(url) = &c.redis_url {
            if !url.starts_with("redis://") && !url.starts_with("rediss://") {
                return Err(ConfigError::Invalid("REDIS_URL (redis:// ou rediss://)"));
            }
        }
        if let Ok(prefix) = std::env::var("REDIS_PREFIX") {
            if prefix.len() > 32 || prefix.chars().any(|c| c.is_whitespace() || c.is_control()) {
                return Err(ConfigError::Invalid("REDIS_PREFIX"));
            }
            c.redis_prefix = prefix;
        }
        let redis_ms: u64 = num("REDIS_TIMEOUT_MS", 250)?;
        if redis_ms == 0 || redis_ms > 5_000 {
            return Err(ConfigError::Invalid("REDIS_TIMEOUT_MS (1 à 5000)"));
        }
        c.redis_timeout = Duration::from_millis(redis_ms);
        if let Ok(list) = std::env::var("CORS_ALLOWED_ORIGINS") {
            c.cors_origins = parse_origins(&list)?;
        }
        // Render donne lui-même son adresse publique au service.
        if let Ok(url) =
            std::env::var("PUBLIC_URL").or_else(|_| std::env::var("RENDER_EXTERNAL_URL"))
        {
            let url = url.trim().trim_end_matches('/').to_owned();
            if !is_origin(&url) {
                return Err(ConfigError::Invalid(
                    "PUBLIC_URL (https://hôte[:port], sans chemin ; http:// seulement pour localhost)",
                ));
            }
            c.public_url = Some(url);
        }
        c.ai = crate::ai::AiConfig::from_env()?;
        c.github = crate::github::GitHubConfig::from_env()?;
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

/// Lit la liste des origines autorisées (séparées par des virgules).
///
/// Chaque origine doit être exacte : `https://hôte` ou `https://hôte:port`,
/// sans chemin ni barre finale. `http://` n'est accepté que pour
/// `localhost`, `127.0.0.1` (développement) et une adresse IP de réseau privé
/// (essayer l'aperçu sur son téléphone, en Wi-Fi). `*` est refusé : l'éditeur
/// envoie un jeton, l'API ne doit répondre qu'aux sites connus.
pub fn parse_origins(list: &str) -> Result<Vec<String>, ConfigError> {
    let mut out = Vec::new();
    for raw in list.split(',') {
        let o = raw.trim();
        if o.is_empty() {
            continue;
        }
        if !is_origin(o) && !is_private_origin(o) {
            return Err(ConfigError::Invalid(
                "CORS_ALLOWED_ORIGINS (https://hôte[:port], séparées par des virgules ; http:// seulement pour localhost ou une adresse IP privée)",
            ));
        }
        if !out.iter().any(|x: &String| x == o) {
            out.push(o.to_string());
        }
    }
    if out.len() > 20 {
        return Err(ConfigError::Invalid("CORS_ALLOWED_ORIGINS (20 au plus)"));
    }
    Ok(out)
}

fn is_origin(o: &str) -> bool {
    let (rest, local_only) = if let Some(r) = o.strip_prefix("https://") {
        (r, false)
    } else if let Some(r) = o.strip_prefix("http://") {
        (r, true)
    } else {
        return false;
    };
    let (host, port) = match rest.rsplit_once(':') {
        Some((h, p)) => (h, Some(p)),
        None => (rest, None),
    };
    if let Some(p) = port {
        if p.is_empty() || p.len() > 5 || !p.bytes().all(|b| b.is_ascii_digit()) {
            return false;
        }
        if p.parse::<u32>().map_or(true, |n| n == 0 || n > 65_535) {
            return false;
        }
    }
    let host_ok = !host.is_empty()
        && host.len() <= 253
        && host
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'.')
        && !host.starts_with(['.', '-'])
        && !host.ends_with(['.', '-']);
    host_ok && (!local_only || host == "localhost" || host == "127.0.0.1")
}

/// `http://` suivi d'une adresse IPv4 privée (10.x, 172.16 à 31.x, 192.168.x)
/// et d'un port facultatif. Un nom d'hôte est refusé : lui peut mener ailleurs.
fn is_private_origin(o: &str) -> bool {
    let Some(rest) = o.strip_prefix("http://") else {
        return false;
    };
    let ip = match rest.parse::<std::net::SocketAddrV4>() {
        Ok(a) if a.port() != 0 => Some(*a.ip()),
        Ok(_) => None,
        Err(_) => rest.parse().ok(),
    };
    ip.is_some_and(|ip: std::net::Ipv4Addr| ip.is_private())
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

/// Lit un secret : soit `NOM`, soit le contenu du fichier `NOM_FILE`
/// (secrets montés en fichier par Docker, Kubernetes ou Render). Les deux à
/// la fois sont refusés, pour éviter de se tromper de valeur.
pub fn secret(name: &'static str) -> Result<Option<String>, ConfigError> {
    let file_var = format!("{name}_FILE");
    let direct = std::env::var(name).ok().filter(|v| !v.is_empty());
    let file = std::env::var(&file_var).ok().filter(|v| !v.is_empty());
    match (direct, file) {
        (Some(_), Some(_)) => Err(ConfigError::Invalid(name)),
        (Some(v), None) => Ok(Some(v)),
        (None, Some(path)) => {
            let v = std::fs::read_to_string(&path).map_err(|_| ConfigError::Unreadable(name))?;
            let v = v.trim().to_owned();
            if v.is_empty() {
                return Err(ConfigError::Invalid(name));
            }
            Ok(Some(v))
        }
        (None, None) => Ok(None),
    }
}

fn num<T: std::str::FromStr>(name: &'static str, default: T) -> Result<T, ConfigError> {
    match std::env::var(name) {
        Ok(v) => v.parse().map_err(|_| ConfigError::Invalid(name)),
        Err(_) => Ok(default),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Chaque test utilise ses propres noms de variables : les tests tournent
    // en parallèle dans le même processus.

    #[test]
    fn secret_from_variable_or_file() {
        assert_eq!(secret("WM_T1_SECRET").unwrap(), None);
        std::env::set_var("WM_T2_SECRET", "abc");
        assert_eq!(secret("WM_T2_SECRET").unwrap().as_deref(), Some("abc"));

        let path = std::env::temp_dir().join(format!("wm-secret-{}", std::process::id()));
        std::fs::write(&path, "  depuis-un-fichier\n").unwrap();
        std::env::set_var("WM_T3_SECRET_FILE", &path);
        assert_eq!(
            secret("WM_T3_SECRET").unwrap().as_deref(),
            Some("depuis-un-fichier")
        );
        // Les deux à la fois : refusé.
        std::env::set_var("WM_T3_SECRET", "autre");
        assert!(secret("WM_T3_SECRET").is_err());
        std::fs::remove_file(&path).ok();

        std::env::set_var("WM_T4_SECRET_FILE", "/chemin/qui/n/existe/pas");
        assert!(matches!(
            secret("WM_T4_SECRET"),
            Err(ConfigError::Unreadable(_))
        ));
    }

    #[test]
    fn cors_origins_are_exact_and_safe() {
        let ok = parse_origins(
            " https://app.wordmobile.dev, http://localhost:5173,http://127.0.0.1:4173 ,https://app.wordmobile.dev",
        )
        .unwrap();
        assert_eq!(
            ok,
            vec![
                "https://app.wordmobile.dev",
                "http://localhost:5173",
                "http://127.0.0.1:4173"
            ]
        );
        assert!(parse_origins("").unwrap().is_empty());
        for lan in ["http://192.168.1.20:4173", "http://10.0.0.5"] {
            assert_eq!(parse_origins(lan).unwrap(), [lan]);
        }
        for bad in [
            "*",
            "null",
            "app.wordmobile.dev",
            "http://app.wordmobile.dev",
            "http://8.8.8.8:4173",
            "http://192.168.1.20.exemple.app",
            "http://192.168.1.20:0",
            "http://192.168.1.20:4173/",
            "https://app.wordmobile.dev/",
            "https://app.wordmobile.dev/editeur",
            "https://APP.wordmobile.dev",
            "https://app.wordmobile.dev:0",
            "https://app.wordmobile.dev:99999",
            "https://app.wordmobile.dev:",
            "https://*.wordmobile.dev",
            "https://user@app.wordmobile.dev",
            "https://.wordmobile.dev",
        ] {
            assert!(parse_origins(bad).is_err(), "{bad} aurait dû être refusée");
        }
    }

    #[test]
    fn secrets_never_appear_in_debug_output() {
        let mut c = Config::with_database_url("postgres://u:motdepasse@h/db");
        c.redis_url = Some("rediss://:cleredis@h:6379".into());
        let mut ai = crate::ai::AiConfig::for_tests("https://api.anthropic.com");
        ai.api_key = "sk-ant-clesecrete".into();
        c.ai = Some(ai);
        let shown = format!("{c:?}");
        assert!(!shown.contains("motdepasse"), "{shown}");
        assert!(!shown.contains("cleredis"), "{shown}");
        assert!(!shown.contains("clesecrete"), "{shown}");
        assert!(shown.contains("claude-opus-5-5"), "{shown}");
        assert!(shown.contains("<secret>"));
    }
}
