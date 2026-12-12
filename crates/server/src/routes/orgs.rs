//! Équipes. En F2 : lister les siennes et en créer une (on en devient
//! propriétaire). Les invitations et la gestion des membres arrivent en F3.

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::extract::{self, clean_name};
use crate::AppState;

/// Nombre maximum d'équipes qu'une personne peut posséder.
const MAX_OWNED_ORGS: i64 = 20;

#[derive(Serialize, sqlx::FromRow)]
pub struct Org {
    pub id: Uuid,
    pub name: String,
    pub role: String,
    pub created_at: DateTime<Utc>,
}

pub async fn list(State(state): State<AppState>, user: AuthUser) -> ApiResult<Json<Vec<Org>>> {
    let orgs: Vec<Org> = sqlx::query_as(
        "SELECT o.id, o.name, m.role, o.created_at
           FROM memberships m
           JOIN organizations o ON o.id = m.org_id
          WHERE m.user_id = $1
          ORDER BY o.created_at, o.id
          LIMIT 200",
    )
    .bind(user.user_id)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(orgs))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateOrg {
    pub name: String,
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    extract::Json(body): extract::Json<CreateOrg>,
) -> ApiResult<(StatusCode, Json<Org>)> {
    let name = clean_name(&body.name, "nom de l'équipe")?;
    let mut tx = state.db.begin().await?;
    // Verrou sur la personne : deux créations simultanées ne peuvent pas
    // dépasser la limite ensemble.
    sqlx::query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE")
        .bind(user.user_id)
        .execute(&mut *tx)
        .await?;
    let owned: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM memberships WHERE user_id = $1 AND role = 'owner'",
    )
    .bind(user.user_id)
    .fetch_one(&mut *tx)
    .await?;
    if owned >= MAX_OWNED_ORGS {
        return Err(ApiError::conflict(
            "quota_exceeded",
            format!("au plus {MAX_OWNED_ORGS} équipes par personne"),
        ));
    }
    let (id, created_at): (Uuid, DateTime<Utc>) =
        sqlx::query_as("INSERT INTO organizations (name) VALUES ($1) RETURNING id, created_at")
            .bind(&name)
            .fetch_one(&mut *tx)
            .await?;
    sqlx::query("INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'owner')")
        .bind(id)
        .bind(user.user_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        Json(Org {
            id,
            name,
            role: "owner".into(),
            created_at,
        }),
    ))
}
