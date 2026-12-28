//! Équipes : lister les siennes, en créer, renommer, supprimer.
//! Les membres et les invitations sont dans `members.rs` et `invitations.rs`.

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::PgConnection;
use uuid::Uuid;

use super::access::{org_role, Need};
use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{self, clean_name, Path};
use crate::AppState;

/// Nombre maximum d'équipes qu'une personne peut posséder.
const MAX_OWNED_ORGS: i64 = 20;

#[derive(Serialize, sqlx::FromRow)]
pub struct Org {
    pub id: Uuid,
    pub name: String,
    pub role: String,
    /// Nombre de membres, soi compris.
    pub members: i64,
    pub created_at: DateTime<Utc>,
}

const SELECT_ORG: &str = "SELECT o.id, o.name, m.role, o.created_at,
        (SELECT count(*) FROM memberships x WHERE x.org_id = o.id) AS members
   FROM memberships m
   JOIN organizations o ON o.id = m.org_id";

/// Ses équipes, dans l'ordre où on les a rejointes : son équipe personnelle
/// (créée à la première connexion) vient donc avant celles où l'on est invité.
pub async fn list(State(state): State<AppState>, user: AuthUser) -> ApiResult<Json<Vec<Org>>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let orgs: Vec<Org> = sqlx::query_as(&format!(
        "{SELECT_ORG} WHERE m.user_id = $1 ORDER BY m.created_at, o.id LIMIT 200"
    ))
    .bind(user.user_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(orgs))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OrgName {
    pub name: String,
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    extract::Json(body): extract::Json<OrgName>,
) -> ApiResult<(StatusCode, Json<Org>)> {
    let name = clean_name(&body.name, "nom de l'équipe")?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let id = insert(&mut tx, &user, &name).await?;
    let org: Org = sqlx::query_as(&format!(
        "{SELECT_ORG} WHERE m.org_id = $1 AND m.user_id = $2"
    ))
    .bind(id)
    .bind(user.user_id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(org)))
}

/// Crée une équipe dans la transaction donnée, avec la personne comme
/// propriétaire. `name` est déjà nettoyé.
pub(crate) async fn insert(tx: &mut PgConnection, user: &AuthUser, name: &str) -> ApiResult<Uuid> {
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
    // L'équipe et l'adhésion de propriétaire sont créées ensemble par la base.
    let id: Uuid = sqlx::query_scalar("SELECT wm_create_org($1)")
        .bind(name)
        .fetch_one(&mut *tx)
        .await?;
    audit::record(
        tx,
        user,
        Entry::new(Action::OrgCreated)
            .org(id)
            .target("org", id)
            .details(serde_json::json!({ "name": name })),
    )
    .await?;
    Ok(id)
}

pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
) -> ApiResult<Json<Org>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let org: Org = sqlx::query_as(&format!(
        "{SELECT_ORG} WHERE m.org_id = $1 AND m.user_id = $2"
    ))
    .bind(org_id)
    .bind(user.user_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::not_found("équipe introuvable"))?;
    tx.commit().await?;
    Ok(Json(org))
}

/// Renomme l'équipe (propriétaire).
pub async fn rename(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
    extract::Json(body): extract::Json<OrgName>,
) -> ApiResult<Json<Org>> {
    let name = clean_name(&body.name, "nom de l'équipe")?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Admin).await?;
    let old: String = sqlx::query_scalar(
        "UPDATE organizations o SET name = $2
           FROM organizations old
          WHERE o.id = $1 AND old.id = o.id
         RETURNING old.name",
    )
    .bind(org_id)
    .bind(&name)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::not_found("équipe introuvable"))?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::OrgRenamed)
            .org(org_id)
            .target("org", org_id)
            .details(serde_json::json!({ "from": old, "to": name })),
    )
    .await?;
    tx.commit().await?;
    get(State(state), user, Path(org_id)).await
}

/// Supprime l'équipe, ses projets, ses designs et ses invitations
/// (propriétaire).
pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Admin).await?;
    // Écrite avant la suppression (il faut encore être membre) ; la
    // transaction garantit qu'elle n'existe que si la suppression réussit.
    // Le journal de l'équipe survit à l'équipe.
    let name: String = sqlx::query_scalar("SELECT name FROM organizations WHERE id = $1")
        .bind(org_id)
        .fetch_one(&mut *tx)
        .await?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::OrgDeleted)
            .org(org_id)
            .target("org", org_id)
            .details(serde_json::json!({ "name": name })),
    )
    .await?;
    sqlx::query("DELETE FROM organizations WHERE id = $1")
        .bind(org_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
