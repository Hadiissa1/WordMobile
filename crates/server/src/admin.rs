//! Actions d'administration, lancées en ligne de commande sur le serveur
//! (pas exposées par HTTP).

use sqlx::PgPool;
use uuid::Uuid;

use crate::auth::generate_token;
use crate::extract::clean_name;

pub struct Bootstrap {
    pub user_id: Uuid,
    pub org_id: Uuid,
    /// Le jeton en clair, à afficher une seule fois.
    pub token: String,
}

#[derive(Debug, thiserror::Error)]
pub enum AdminError {
    #[error("nom invalide : {0}")]
    InvalidName(String),
    #[error(transparent)]
    Db(#[from] sqlx::Error),
}

/// Crée une personne, son équipe personnelle (dont elle est propriétaire)
/// et un premier jeton d'accès valable `days` jours.
///
/// En F3, les comptes seront créés à la première connexion OIDC ; cette
/// commande restera pour l'administration et les tests.
pub async fn create_user(pool: &PgPool, name: &str, days: i32) -> Result<Bootstrap, AdminError> {
    let name = clean_name(name, "nom").map_err(|e| AdminError::InvalidName(e.message))?;
    let days = days.clamp(1, crate::routes::tokens::MAX_TTL_DAYS as i32);
    let mut tx = pool.begin().await?;
    let user_id: Uuid =
        sqlx::query_scalar("INSERT INTO users (display_name) VALUES ($1) RETURNING id")
            .bind(&name)
            .fetch_one(&mut *tx)
            .await?;
    let org_name: String = format!("Équipe de {name}").chars().take(100).collect();
    let org_id: Uuid =
        sqlx::query_scalar("INSERT INTO organizations (name) VALUES ($1) RETURNING id")
            .bind(&org_name)
            .fetch_one(&mut *tx)
            .await?;
    sqlx::query("INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'owner')")
        .bind(org_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    // Journal d'audit : action du système (ligne de commande).
    sqlx::query(
        "INSERT INTO audit_log (org_id, action, target_type, target_id, via)
         VALUES ($1, 'account.created', 'user', $2, 'system')",
    )
    .bind(org_id)
    .bind(user_id)
    .execute(&mut *tx)
    .await?;
    let token = generate_token();
    sqlx::query(
        "INSERT INTO api_tokens (user_id, name, token_hash, prefix, expires_at)
         VALUES ($1, 'initial', $2, $3, now() + make_interval(days => $4))",
    )
    .bind(user_id)
    .bind(&token.hash)
    .bind(&token.prefix)
    .bind(days)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Bootstrap {
        user_id,
        org_id,
        token: token.plaintext,
    })
}
