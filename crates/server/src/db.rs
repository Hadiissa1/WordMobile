//! Connexion à PostgreSQL, migrations, et transactions « au nom de ».
//!
//! Deux sortes de connexions :
//!
//! - **administration** ([`connect_admin`]) : le rôle de connexion tel quel,
//!   pour les migrations et les commandes en ligne (`create-user`) ;
//! - **application** ([`connect`]) : chaque connexion prend le rôle
//!   `wordmobile_app` (`SET ROLE`), qui n'a pas le droit de contourner la
//!   sécurité au niveau des lignes. C'est la seule utilisée par l'API.
//!
//! Toute requête de l'API passe par [`begin_as`] : une transaction qui
//! annonce la personne connectée à PostgreSQL. Les règles de la migration
//! `0002_accounts_rls.sql` filtrent alors chaque ligne lue ou écrite.

use sqlx::postgres::{PgConnectOptions, PgPoolOptions, PgSslMode};
use sqlx::{Executor, PgPool, Postgres, Transaction};
use std::str::FromStr;
use std::time::Duration;
use uuid::Uuid;

use crate::Config;

/// Les migrations SQL de `crates/server/migrations`, embarquées dans le binaire.
pub static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!("./migrations");

fn session_settings(config: &Config, role: Option<&str>) -> String {
    let statement_ms = config.db_statement_timeout.as_millis();
    let mut sql = format!(
        "SET statement_timeout = {statement_ms}; \
         SET idle_in_transaction_session_timeout = 10000; \
         SET lock_timeout = 3000;"
    );
    if let Some(role) = role {
        // `role` est vérifié par `config::is_identifier` : pas d'injection.
        debug_assert!(crate::config::is_identifier(role));
        sql.push_str(&format!(" SET ROLE {role};"));
    }
    sql
}

/// Refuse une chaîne de connexion qui passe par un pooler en **mode
/// transaction** (Supabase : port 6543, ou `pgbouncer=true`). Dans ce mode,
/// deux requêtes d'une même connexion peuvent partir sur deux connexions
/// PostgreSQL différentes : le `SET ROLE` posé à l'ouverture serait perdu,
/// ou pire, appliqué à un autre client. Il faut le **mode session** (port
/// 5432 du pooler) ou une connexion directe.
pub fn check_not_transaction_pooler(url: &str) -> Result<(), sqlx::Error> {
    let options = PgConnectOptions::from_str(url)?;
    let lower = url.to_ascii_lowercase();
    if options.get_port() == 6543 || lower.contains("pgbouncer=true") {
        return Err(sqlx::Error::Configuration(
            "DATABASE_URL pointe vers un pooler en mode transaction (port 6543) : \
             utilisez le mode session (port 5432) du pooler Supabase"
                .into(),
        ));
    }
    Ok(())
}

/// Le certificat racine public de Supabase (menu *Database, SSL Configuration*).
const SUPABASE_CA: &[u8] = include_bytes!("../supabase-ca-2021.crt");

/// Lit la chaîne de connexion. Chez Supabase, sans `sslmode` écrit, la
/// connexion est chiffrée et le certificat vérifié : on colle la chaîne
/// telle quelle. Un `sslmode` écrit est respecté.
fn read_url(url: &str) -> Result<PgConnectOptions, sqlx::Error> {
    let options = PgConnectOptions::from_str(url)?;
    let host = options.get_host().to_ascii_lowercase();
    let supabase = host.ends_with(".supabase.com") || host.ends_with(".supabase.co");
    let lower = url.to_ascii_lowercase();
    if !supabase || lower.contains("sslmode=") || lower.contains("ssl-mode=") {
        return Ok(options);
    }
    Ok(options
        .ssl_mode(PgSslMode::VerifyFull)
        .ssl_root_cert_from_pem(SUPABASE_CA.to_vec()))
}

fn read_config(config: &Config) -> Result<PgConnectOptions, sqlx::Error> {
    let options = read_url(&config.database_url)?;
    Ok(match &config.database_password {
        Some(password) => options.password(password),
        None => options,
    })
}

async fn open(
    config: &Config,
    options: PgConnectOptions,
    role: Option<&str>,
) -> Result<PgPool, sqlx::Error> {
    if let Some(r) = role {
        if !crate::config::is_identifier(r) {
            return Err(sqlx::Error::Configuration("DB_APP_ROLE invalide".into()));
        }
    }
    let settings = session_settings(config, role);
    let expected_role = role.map(str::to_owned);
    PgPoolOptions::new()
        .max_connections(config.db_max_connections)
        .acquire_timeout(Duration::from_secs(5))
        .after_connect(move |conn, _meta| {
            let settings = settings.clone();
            let expected = expected_role.clone();
            Box::pin(async move {
                conn.execute(settings.as_str()).await?;
                // Vérifie que le rôle restreint est bien actif sur cette
                // connexion : sinon l'API tournerait sans sécurité par ligne.
                if let Some(role) = expected {
                    let current: String = sqlx::query_scalar("SELECT current_user::text")
                        .fetch_one(&mut *conn)
                        .await?;
                    if current != role {
                        return Err(sqlx::Error::Configuration(
                            format!("rôle actif inattendu : {current}").into(),
                        ));
                    }
                }
                Ok(())
            })
        })
        .connect_with(options.application_name("wordmobile"))
        .await
}

/// Connexions de l'API : rôle `wordmobile_app`, délais SQL. Une requête
/// lente ou bloquée ne peut pas monopoliser la base.
pub async fn connect(config: &Config) -> Result<PgPool, sqlx::Error> {
    check_not_transaction_pooler(&config.database_url)?;
    let options = read_config(config)?;
    open(config, options, Some(&config.db_app_role)).await
}

/// Connexions d'administration (migrations, commandes en ligne).
pub async fn connect_admin(config: &Config) -> Result<PgPool, sqlx::Error> {
    let mut c = config.clone();
    c.db_max_connections = 2;
    check_not_transaction_pooler(&config.database_url)?;
    let options = read_config(config)?;
    open(&c, options, None).await
}

/// Connexions de l'API à partir d'options déjà construites (tests).
pub async fn connect_with(
    config: &Config,
    options: PgConnectOptions,
) -> Result<PgPool, sqlx::Error> {
    open(config, options, Some(&config.db_app_role)).await
}

/// Applique les migrations qui manquent (avec une connexion d'administration).
pub async fn migrate(pool: &PgPool) -> Result<(), sqlx::migrate::MigrateError> {
    MIGRATOR.run(pool).await
}

/// Ce que [`check_deployment`] trouve d'anormal.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Exposure {
    /// Tables du schéma public sans sécurité au niveau des lignes.
    pub tables_without_rls: Vec<String>,
    /// Tables encore accessibles aux rôles de l'API REST de Supabase.
    pub tables_open_to_public_api: Vec<String>,
}

impl Exposure {
    pub fn is_safe(&self) -> bool {
        self.tables_without_rls.is_empty() && self.tables_open_to_public_api.is_empty()
    }
}

/// Contrôle de sécurité au démarrage (connexion d'administration) :
/// referme l'API REST de Supabase, puis vérifie que **chaque** table de
/// données a la sécurité au niveau des lignes et qu'aucune n'est ouverte à
/// `anon` ou `authenticated`. Le serveur refuse de démarrer sinon.
pub async fn check_deployment(admin: &PgPool) -> Result<Exposure, sqlx::Error> {
    sqlx::query("SELECT wm_close_public_api()")
        .execute(admin)
        .await?;
    let tables_without_rls: Vec<String> = sqlx::query_scalar(
        "SELECT c.relname::text
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
            AND NOT c.relrowsecurity
            AND c.relname <> '_sqlx_migrations'
          ORDER BY 1",
    )
    .fetch_all(admin)
    .await?;
    let tables_open_to_public_api: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT c.relname::text
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           JOIN pg_roles r ON r.rolname IN ('anon', 'authenticated')
          WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')
            AND (has_table_privilege(r.oid, c.oid, 'SELECT')
              OR has_table_privilege(r.oid, c.oid, 'INSERT')
              OR has_table_privilege(r.oid, c.oid, 'UPDATE')
              OR has_table_privilege(r.oid, c.oid, 'DELETE'))
          ORDER BY 1",
    )
    .fetch_all(admin)
    .await?;
    Ok(Exposure {
        tables_without_rls,
        tables_open_to_public_api,
    })
}

/// Ouvre une transaction au nom d'une personne. Le réglage est local à la
/// transaction : il disparaît avec elle et ne fuit jamais vers la requête
/// suivante qui réutilise la connexion.
pub async fn begin_as(
    pool: &PgPool,
    user: Uuid,
) -> Result<Transaction<'static, Postgres>, sqlx::Error> {
    let mut tx = pool.begin().await?;
    sqlx::query("SELECT set_config('wordmobile.user_id', $1, true)")
        .bind(user.to_string())
        .execute(&mut *tx)
        .await?;
    Ok(tx)
}

#[cfg(test)]
mod tests {
    use super::{check_not_transaction_pooler as check, read_url};
    use sqlx::postgres::PgSslMode;

    #[test]
    fn supabase_is_verified_unless_told_otherwise() {
        let mode = |url: &str| read_url(url).unwrap().get_ssl_mode();
        let pooler =
            "postgresql://postgres.ref:p@aws-0-eu-central-1.pooler.supabase.com:5432/postgres";
        assert!(matches!(mode(pooler), PgSslMode::VerifyFull));
        // La chaîne collée telle que Supabase la montre.
        assert!(matches!(
            mode(&pooler.replace(":p@", ":[YOUR-PASSWORD]@")),
            PgSslMode::VerifyFull
        ));
        assert!(matches!(
            mode(&format!("{pooler}?sslmode=require")),
            PgSslMode::Require
        ));
        assert!(matches!(
            mode("postgres://u:p@supabase.com.example.org/postgres"),
            PgSslMode::Prefer
        ));
    }

    #[test]
    fn transaction_pooler_is_refused() {
        assert!(
            check("postgres://u:p@aws-0-eu-central-1.pooler.supabase.com:6543/postgres").is_err()
        );
        assert!(check("postgres://u:p@h:5432/postgres?pgbouncer=true").is_err());
        assert!(
            check("postgres://u:p@aws-0-eu-central-1.pooler.supabase.com:5432/postgres").is_ok()
        );
        assert!(check("postgres://postgres:postgres@localhost/postgres").is_ok());
    }
}
