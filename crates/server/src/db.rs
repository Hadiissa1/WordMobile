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

use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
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
    PgPoolOptions::new()
        .max_connections(config.db_max_connections)
        .acquire_timeout(Duration::from_secs(5))
        .after_connect(move |conn, _meta| {
            let settings = settings.clone();
            Box::pin(async move {
                conn.execute(settings.as_str()).await?;
                Ok(())
            })
        })
        .connect_with(options.application_name("wordmobile"))
        .await
}

/// Connexions de l'API : rôle `wordmobile_app`, délais SQL. Une requête
/// lente ou bloquée ne peut pas monopoliser la base.
pub async fn connect(config: &Config) -> Result<PgPool, sqlx::Error> {
    let options = PgConnectOptions::from_str(&config.database_url)?;
    open(config, options, Some(&config.db_app_role)).await
}

/// Connexions d'administration (migrations, commandes en ligne).
pub async fn connect_admin(config: &Config) -> Result<PgPool, sqlx::Error> {
    let mut c = config.clone();
    c.db_max_connections = 2;
    let options = PgConnectOptions::from_str(&config.database_url)?;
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
