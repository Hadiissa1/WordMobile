//! Le profil du vrai projet (étape 6), par l'API.
//!
//! - `GET` : lu par les membres (l'éditeur l'affiche) ;
//! - `PUT` : envoyé par un éditeur (Claude Code passe d'habitude par l'outil
//!   MCP `push_project_profile`, qui fait la même chose) ;
//! - `DELETE` : retiré par un éditeur.

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::Value;
use uuid::Uuid;

use super::access::{project_role, Need};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{Path, RawJson};
use crate::project_profile;
use crate::AppState;

fn none() -> ApiError {
    ApiError::new(
        StatusCode::NOT_FOUND,
        "no_project_profile",
        "ce projet n'a pas encore de profil : demandez à Claude Code de l'envoyer",
    )
}

pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<Response> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let stored = project_profile::load(&mut tx, project_id)
        .await?
        .ok_or_else(none)?;
    tx.commit().await?;
    Ok(Json(stored).into_response())
}

pub async fn put(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    RawJson(text): RawJson,
) -> ApiResult<Response> {
    if text.len() > wordmobile_profiles::MAX_PROJECT_PROFILE_BYTES {
        return Err(crate::extract::payload_too_large());
    }
    let value: Value = serde_json::from_str(&text)
        .map_err(|e| ApiError::bad_request(format!("JSON invalide : {e}")))?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let profile = project_profile::check(value)?;
    let org = project_profile::project_org(&mut tx, project_id).await?;
    let stored = project_profile::save(&mut tx, &user, project_id, org, &profile, false).await?;
    tx.commit().await?;
    Ok(Json(stored).into_response())
}

pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let org = project_profile::project_org(&mut tx, project_id).await?;
    if !project_profile::delete(&mut tx, &user, project_id, org).await? {
        return Err(none());
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
