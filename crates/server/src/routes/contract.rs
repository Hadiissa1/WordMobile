//! Contrat de design (étape 20), par l'API.
//!
//! - `GET /v1/projects/{id}/contract` : les écrans validés, sans les images ;
//! - `.../contract/{écran}/{thème}` : `GET` l'image de référence, `PUT` valide
//!   la dernière capture reçue, `PATCH` change les zones ignorées, `DELETE`
//!   retire la validation ;
//! - `GET /v1/contract/{fichier}` : un fichier du contrat pour le vrai projet,
//!   avec le lien donné par l'outil MCP `get_design_contract`.

use axum::extract::{Request, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json as JsonBody;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::access::{project_role, Need};
use crate::auth::AuthUser;
use crate::contract::{self, Info, Zone};
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{Json, Path};
use crate::AppState;

#[derive(Serialize)]
pub struct List {
    pub items: Vec<Info>,
}

pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<JsonBody<List>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let design = contract::design(&mut tx, project_id).await?;
    let items = contract::list(&mut tx, project_id, design.as_ref()).await?;
    tx.commit().await?;
    Ok(JsonBody(List { items }))
}

pub async fn image(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, screen_id, theme)): Path<(Uuid, String, String)>,
) -> ApiResult<Response> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let png = contract::image(&mut tx, project_id, &screen_id, &theme).await?;
    tx.commit().await?;
    Ok(file("image/png", png))
}

/// Un fichier à télécharger, jamais à afficher dans un onglet.
fn file(kind: &'static str, bytes: impl Into<axum::body::Body>) -> Response {
    (
        [
            (header::CONTENT_TYPE, HeaderValue::from_static(kind)),
            (
                header::CONTENT_DISPOSITION,
                HeaderValue::from_static("attachment"),
            ),
        ],
        bytes.into(),
    )
        .into_response()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Validate {
    /// `uploaded_at` de la capture que la personne regarde.
    capture_at: DateTime<Utc>,
}

pub async fn validate(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, screen_id, theme)): Path<(Uuid, String, String)>,
    Json(body): Json<Validate>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    contract::validate(
        &mut tx,
        &user,
        project_id,
        &screen_id,
        &theme,
        body.capture_at,
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Update {
    ignore: Vec<Zone>,
}

pub async fn update(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, screen_id, theme)): Path<(Uuid, String, String)>,
    Json(body): Json<Update>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    contract::set_ignored(&mut tx, &user, project_id, &screen_id, &theme, &body.ignore).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, screen_id, theme)): Path<(Uuid, String, String)>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    contract::delete(&mut tx, &user, project_id, &screen_id, &theme).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

fn bad_link() -> ApiError {
    let mut e = ApiError::unauthorized();
    e.message =
        "lien inconnu ou expiré : rappelez get_design_contract pour en obtenir un nouveau".into();
    e
}

pub async fn download(
    State(state): State<AppState>,
    Path(name): Path<String>,
    req: Request,
) -> ApiResult<Response> {
    let secret = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(str::trim)
        .ok_or_else(bad_link)?;
    let (user, project) = contract::claim(&state.db, secret)
        .await?
        .ok_or_else(bad_link)?;
    state.limits.check_user(user.user_id).await?;
    if let Some((_, script)) = contract::SCRIPTS.iter().find(|(n, _)| *n == name) {
        return Ok(file("text/javascript; charset=utf-8", *script));
    }
    let mut tx = begin_as(&state.db, user.user_id).await?;
    // Revérifié ici : une personne retirée de l'équipe ne lit plus rien.
    project_role(&mut tx, user.user_id, project, Need::Read).await?;
    let design = contract::design(&mut tx, project).await?;
    let items = contract::list(&mut tx, project, design.as_ref()).await?;
    if name == "contract.json" {
        let manifest = contract::manifest(project, design.as_ref(), &items);
        let text = serde_json::to_string_pretty(&manifest)
            .map_err(|_| ApiError::bad_request("contrat illisible"))?;
        return Ok(file("application/json", text + "\n"));
    }
    let item = items
        .iter()
        .find(|i| i.file == name)
        .ok_or_else(contract::none)?;
    let png = contract::image(&mut tx, project, &item.screen_id, &item.theme).await?;
    tx.commit().await?;
    Ok(file("image/png", png))
}
