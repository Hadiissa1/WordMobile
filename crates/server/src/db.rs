//! Connexion à PostgreSQL et migrations.

use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use sqlx::{Executor, PgPool};
use std::str::FromStr;
use std::time::Duration;

use crate::Config;

/// Les migrations SQL de `crates/server/migrations`, embarquées dans le binaire.
pub static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!("./migrations");

/// Ouvre un groupe de connexions. Chaque connexion reçoit un délai maximum
/// par requête SQL, et un délai maximum pour une transaction oubliée : une
/// requête lente ou bloquée ne peut pas monopoliser la base.
pub async fn connect(config: &Config) -> Result<PgPool, sqlx::Error> {
    let options = PgConnectOptions::from_str(&config.database_url)?.application_name("wordmobile");
    let statement_ms = config.db_statement_timeout.as_millis();
    PgPoolOptions::new()
        .max_connections(config.db_max_connections)
        .acquire_timeout(Duration::from_secs(5))
        .after_connect(move |conn, _meta| {
            Box::pin(async move {
                conn.execute(
                    format!(
                        "SET statement_timeout = {statement_ms}; \
                         SET idle_in_transaction_session_timeout = 10000; \
                         SET lock_timeout = 3000;"
                    )
                    .as_str(),
                )
                .await?;
                Ok(())
            })
        })
        .connect_with(options)
        .await
}

/// Applique les migrations qui manquent.
pub async fn migrate(pool: &PgPool) -> Result<(), sqlx::migrate::MigrateError> {
    MIGRATOR.run(pool).await
}
