//! Lecture du journal d'audit (F4).
//!
//! - `GET /v1/orgs/{org_id}/audit` : journal d'une équipe, pour ses
//!   propriétaires seulement ;
//! - `GET /v1/me/audit` : ses propres actions personnelles (jetons,
//!   « déconnecter partout »).
//!
//! Du plus récent au plus ancien ; `before` (identifiant d'entrée) pour la
//! page suivante. Les règles par ligne de la base filtrent aussi ces lectures.

use axum::extract::State;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use super::access::{org_role, Need};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{Path, Query};
use crate::AppState;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AuditParams {
    /// Entre 1 et 200 (50 par défaut).
    pub limit: Option<i64>,
    /// Ne renvoyer que les entrées plus anciennes que celle-ci.
    pub before: Option<i64>,
    /// Filtre sur une action (`member.removed`...).
    pub action: Option<String>,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct AuditEntry {
    pub id: i64,
    pub at: DateTime<Utc>,
    pub actor_id: Option<Uuid>,
    pub org_id: Option<Uuid>,
    pub action: String,
    pub target_type: Option<String>,
    pub target_id: Option<Uuid>,
    pub via: String,
    pub token_id: Option<Uuid>,
    pub ip: Option<String>,
    pub request_id: Option<String>,
    pub details: Value,
}

const COLUMNS: &str = "id, at, actor_id, org_id, action, target_type, target_id, via, token_id,
                       host(ip) AS ip, request_id, details";

fn params(p: &AuditParams) -> Result<i64, ApiError> {
    let limit = p.limit.unwrap_or(50);
    if !(1..=200).contains(&limit) {
        return Err(ApiError::bad_request("limit : entre 1 et 200"));
    }
    if let Some(a) = &p.action {
        let ok = a.len() <= 61
            && a.split_once('.').is_some_and(|(x, y)| {
                !x.is_empty()
                    && !y.is_empty()
                    && x.bytes()
                        .chain(y.bytes())
                        .all(|b| b.is_ascii_lowercase() || b == b'_')
            });
        if !ok {
            return Err(ApiError::bad_request("action : forme « objet.verbe »"));
        }
    }
    Ok(limit)
}

/// Journal d'une équipe (propriétaires).
pub async fn org(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
    Query(p): Query<AuditParams>,
) -> ApiResult<Json<Vec<AuditEntry>>> {
    let limit = params(&p)?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Admin).await?;
    let entries: Vec<AuditEntry> = sqlx::query_as(&format!(
        "SELECT {COLUMNS} FROM audit_log
          WHERE org_id = $1
            AND ($2::bigint IS NULL OR id < $2)
            AND ($3::text IS NULL OR action = $3)
          ORDER BY id DESC
          LIMIT $4"
    ))
    .bind(org_id)
    .bind(p.before)
    .bind(&p.action)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(entries))
}

/// Ses propres actions personnelles.
pub async fn mine(
    State(state): State<AppState>,
    user: AuthUser,
    Query(p): Query<AuditParams>,
) -> ApiResult<Json<Vec<AuditEntry>>> {
    let limit = params(&p)?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let entries: Vec<AuditEntry> = sqlx::query_as(&format!(
        "SELECT {COLUMNS} FROM audit_log
          WHERE org_id IS NULL AND actor_id = $1
            AND ($2::bigint IS NULL OR id < $2)
            AND ($3::text IS NULL OR action = $3)
          ORDER BY id DESC
          LIMIT $4"
    ))
    .bind(user.user_id)
    .bind(p.before)
    .bind(&p.action)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(entries))
}
