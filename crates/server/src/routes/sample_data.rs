//! Exemples de données réelles du projet (étape 19), par l'API.
//!
//! - `GET` : lus par les membres (l'éditeur en remplit les écrans) ;
//! - `PUT` : envoyés par un éditeur, depuis un fichier ouvert dans WordMobile
//!   (Claude Code passe par l'outil MCP `push_sample_data`) ;
//! - `DELETE` : effacés par un éditeur.

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use uuid::Uuid;

use super::access::{project_role, Need};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{Path, RawJson};
use crate::project_profile::project_org;
use crate::sample_data;
use crate::AppState;

fn none() -> ApiError {
    ApiError::new(
        StatusCode::NOT_FOUND,
        "no_sample_data",
        "ce projet n'a pas encore de données d'exemple",
    )
}

pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<Response> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let stored = sample_data::load(&mut tx, project_id)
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
    if text.len() > wordmobile_profiles::MAX_SAMPLE_BYTES {
        return Err(crate::extract::payload_too_large());
    }
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let data = sample_data::check_text(&text)?;
    let org = project_org(&mut tx, project_id).await?;
    let stored = sample_data::save(&mut tx, &user, project_id, org, data, false).await?;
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
    let org = project_org(&mut tx, project_id).await?;
    if !sample_data::delete(&mut tx, &user, project_id, org).await? {
        return Err(none());
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
