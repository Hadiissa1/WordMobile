//! Membres d'une équipe : lister, changer un rôle, retirer quelqu'un ou
//! partir soi-même. Une équipe garde toujours au moins un propriétaire
//! (vérifié par la base : 409 `last_owner`).

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::access::{org_role, Need, Role};
use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{self, Path};
use crate::AppState;

#[derive(Serialize, sqlx::FromRow)]
pub struct Member {
    pub user_id: Uuid,
    pub display_name: String,
    pub role: String,
    pub joined_at: DateTime<Utc>,
}

pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
) -> ApiResult<Json<Vec<Member>>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Read).await?;
    let members: Vec<Member> = sqlx::query_as(
        "SELECT m.user_id, u.display_name, m.role, m.created_at AS joined_at
           FROM memberships m
           JOIN users u ON u.id = m.user_id
          WHERE m.org_id = $1
          ORDER BY m.created_at, m.user_id
          LIMIT 1000",
    )
    .bind(org_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(members))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ChangeRole {
    pub role: String,
}

/// Change le rôle d'un membre (propriétaire).
pub async fn change_role(
    State(state): State<AppState>,
    user: AuthUser,
    Path((org_id, member_id)): Path<(Uuid, Uuid)>,
    extract::Json(body): extract::Json<ChangeRole>,
) -> ApiResult<Json<Member>> {
    let role = Role::parse(&body.role)
        .ok_or_else(|| ApiError::bad_request("role : owner, editor ou viewer"))?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Admin).await?;
    let old: String = sqlx::query_scalar(
        "UPDATE memberships m SET role = $3
           FROM memberships old
          WHERE m.org_id = $1 AND m.user_id = $2
            AND old.org_id = m.org_id AND old.user_id = m.user_id
         RETURNING old.role",
    )
    .bind(org_id)
    .bind(member_id)
    .bind(role.as_str())
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::not_found("membre introuvable"))?;
    if old != role.as_str() {
        audit::record(
            &mut tx,
            &user,
            Entry::new(Action::MemberRoleChanged)
                .org(org_id)
                .target("user", member_id)
                .details(serde_json::json!({ "from": old, "to": role.as_str() })),
        )
        .await?;
    }
    let member: Member = sqlx::query_as(
        "SELECT m.user_id, u.display_name, m.role, m.created_at AS joined_at
           FROM memberships m JOIN users u ON u.id = m.user_id
          WHERE m.org_id = $1 AND m.user_id = $2",
    )
    .bind(org_id)
    .bind(member_id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(member))
}

/// Retire un membre (propriétaire), ou quitte l'équipe (soi-même, quel que
/// soit son rôle). L'accès cesse immédiatement : les droits sont relus à
/// chaque requête.
pub async fn remove(
    State(state): State<AppState>,
    user: AuthUser,
    Path((org_id, member_id)): Path<(Uuid, Uuid)>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let need = if member_id == user.user_id {
        Need::Read
    } else {
        Need::Admin
    };
    org_role(&mut tx, user.user_id, org_id, need).await?;
    // Écrite avant le retrait (il faut encore être membre) ; annulée avec la
    // transaction si le retrait échoue.
    let role: Option<String> =
        sqlx::query_scalar("SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2")
            .bind(org_id)
            .bind(member_id)
            .fetch_optional(&mut *tx)
            .await?;
    let Some(role) = role else {
        return Err(ApiError::not_found("membre introuvable"));
    };
    let action = if member_id == user.user_id {
        Action::MemberLeft
    } else {
        Action::MemberRemoved
    };
    audit::record(
        &mut tx,
        &user,
        Entry::new(action)
            .org(org_id)
            .target("user", member_id)
            .details(serde_json::json!({ "role": role })),
    )
    .await?;
    let done = sqlx::query("DELETE FROM memberships WHERE org_id = $1 AND user_id = $2")
        .bind(org_id)
        .bind(member_id)
        .execute(&mut *tx)
        .await?;
    if done.rows_affected() == 0 {
        return Err(ApiError::not_found("membre introuvable"));
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
