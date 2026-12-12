//! Jetons d'accès de la personne connectée : lister, créer, révoquer.
//! Le jeton en clair n'est renvoyé qu'une fois, à la création.

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::audit::{self, Action, Entry};
use crate::auth::{generate_token, AuthUser};
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{self, clean_name, Path};
use crate::AppState;

/// Durée de vie par défaut et maximum d'un jeton, en jours.
pub const DEFAULT_TTL_DAYS: i64 = 90;
pub const MAX_TTL_DAYS: i64 = 365;

#[derive(Serialize, sqlx::FromRow)]
pub struct TokenInfo {
    pub id: Uuid,
    pub name: String,
    /// Début du jeton, pour le reconnaître (jamais le jeton entier).
    pub prefix: String,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub last_used_at: Option<DateTime<Utc>>,
}

pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
) -> ApiResult<Json<Vec<TokenInfo>>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let tokens: Vec<TokenInfo> = sqlx::query_as(
        "SELECT id, name, prefix, created_at, expires_at, last_used_at
           FROM api_tokens
          WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
          ORDER BY created_at DESC",
    )
    .bind(user.user_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(tokens))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateToken {
    pub name: String,
    /// Entre 1 et 365 jours (90 par défaut).
    pub expires_in_days: Option<i64>,
}

#[derive(Serialize)]
pub struct CreatedToken {
    #[serde(flatten)]
    pub info: TokenInfo,
    /// Le jeton en clair. Montré une seule fois : à garder en lieu sûr.
    pub token: String,
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    extract::Json(body): extract::Json<CreateToken>,
) -> ApiResult<(StatusCode, Json<CreatedToken>)> {
    let name = clean_name(&body.name, "nom du jeton")?;
    let days = body.expires_in_days.unwrap_or(DEFAULT_TTL_DAYS);
    if !(1..=MAX_TTL_DAYS).contains(&days) {
        return Err(ApiError::bad_request(format!(
            "expires_in_days : entre 1 et {MAX_TTL_DAYS}"
        )));
    }
    let mut tx = begin_as(&state.db, user.user_id).await?;
    sqlx::query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE")
        .bind(user.user_id)
        .execute(&mut *tx)
        .await?;
    let active: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM api_tokens
          WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()",
    )
    .bind(user.user_id)
    .fetch_one(&mut *tx)
    .await?;
    if active >= state.config.max_tokens_per_user {
        return Err(ApiError::conflict(
            "quota_exceeded",
            format!(
                "au plus {} jetons actifs : révoquez-en un d'abord",
                state.config.max_tokens_per_user
            ),
        ));
    }
    let new = generate_token();
    let info: TokenInfo = sqlx::query_as(
        "INSERT INTO api_tokens (user_id, name, token_hash, prefix, expires_at)
         VALUES ($1, $2, $3, $4, now() + make_interval(days => $5::int))
         RETURNING id, name, prefix, created_at, expires_at, last_used_at",
    )
    .bind(user.user_id)
    .bind(&name)
    .bind(&new.hash)
    .bind(&new.prefix)
    .bind(days as i32)
    .fetch_one(&mut *tx)
    .await?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::TokenCreated)
            .target("token", info.id)
            .details(serde_json::json!({
                "name": info.name,
                "prefix": info.prefix,
                "expires_at": info.expires_at,
            })),
    )
    .await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        Json(CreatedToken {
            info,
            token: new.plaintext,
        }),
    ))
}

/// Révoque un de ses jetons (y compris celui utilisé pour la requête).
pub async fn revoke(
    State(state): State<AppState>,
    user: AuthUser,
    Path(token_id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let done = sqlx::query(
        "UPDATE api_tokens SET revoked_at = now()
          WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL",
    )
    .bind(token_id)
    .bind(user.user_id)
    .execute(&mut *tx)
    .await?;
    if done.rows_affected() == 0 {
        return Err(ApiError::not_found("jeton introuvable"));
    }
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::TokenRevoked).target("token", token_id),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
