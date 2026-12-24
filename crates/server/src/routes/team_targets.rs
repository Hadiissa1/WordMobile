//! Les profils de cible d'une équipe (étape 21), par l'API.
//!
//! - `GET` : lus par les membres ;
//! - `PUT` et `DELETE` : propriétaire, car un profil guide Claude Code dans
//!   tous les projets de l'équipe. Aucun outil MCP n'écrit ici.

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use serde::Serialize;
use uuid::Uuid;

use super::access::{org_role, Need};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{Path, RawJson};
use crate::team_targets::{self, Stored};
use crate::AppState;

#[derive(Serialize)]
pub struct Items {
    items: Vec<Stored>,
}

pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
) -> ApiResult<Json<Items>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Read).await?;
    let items = team_targets::list(&mut tx, org_id).await?;
    tx.commit().await?;
    Ok(Json(Items { items }))
}

pub async fn put(
    State(state): State<AppState>,
    user: AuthUser,
    Path((org_id, target)): Path<(Uuid, String)>,
    RawJson(text): RawJson,
) -> ApiResult<Json<Stored>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Admin).await?;
    // Le texte n'est lu que par le vérificateur du format (taille bornée,
    // champs inconnus refusés), jamais directement ici.
    let profile = team_targets::check_text(&text)?;
    if profile.id != target {
        return Err(ApiError::bad_request(
            "l'id du profil et celui de l'adresse diffèrent",
        ));
    }
    let stored = team_targets::save(&mut tx, &user, org_id, &profile).await?;
    tx.commit().await?;
    Ok(Json(stored))
}

pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path((org_id, target)): Path<(Uuid, String)>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Admin).await?;
    if !team_targets::delete(&mut tx, &user, org_id, &target).await? {
        return Err(ApiError::not_found("guide introuvable"));
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
