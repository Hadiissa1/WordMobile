//! Captures de l'écran réel (étape 7), par l'API.
//!
//! - `POST /v1/captures` : envoi d'un PNG avec un billet à usage unique
//!   (`Authorization: Bearer wmu_...`), créé par l'outil MCP
//!   `push_implementation_screenshot`. Le billet dit déjà quel écran ;
//! - `GET /v1/projects/{id}/captures` : la liste, sans les images ;
//! - `GET /v1/projects/{id}/captures/{écran}/{thème}` : l'image ;
//! - `DELETE` de la même adresse : retirée par un éditeur.

use axum::extract::{Request, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Serialize;
use serde_json::json;
use uuid::Uuid;

use super::access::{project_role, Need};
use crate::audit::{self, Action, Entry};
use crate::auth::{request_id, AuthUser};
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::Path;
use crate::project_profile::project_org;
use crate::screen_capture::{self, Info, MAX_PNG_BYTES};
use crate::{png, AppState};

#[derive(Serialize)]
pub struct List {
    pub items: Vec<Info>,
}

pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<Json<List>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let items = screen_capture::list(&mut tx, project_id).await?;
    tx.commit().await?;
    Ok(Json(List { items }))
}

pub async fn image(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, screen_id, theme)): Path<(Uuid, String, String)>,
) -> ApiResult<Response> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let png: Vec<u8> = sqlx::query_scalar(
        "SELECT png FROM screen_captures
          WHERE project_id = $1 AND screen_id = $2 AND theme = $3",
    )
    .bind(project_id)
    .bind(&screen_id)
    .bind(&theme)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(screen_capture::none)?;
    tx.commit().await?;
    Ok((
        [
            (header::CONTENT_TYPE, HeaderValue::from_static("image/png")),
            // Ouverte directement dans un onglet, l'image se télécharge.
            (
                header::CONTENT_DISPOSITION,
                HeaderValue::from_static("attachment; filename=\"capture.png\""),
            ),
        ],
        png,
    )
        .into_response())
}

pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, screen_id, theme)): Path<(Uuid, String, String)>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let done = sqlx::query(
        "DELETE FROM screen_captures
          WHERE project_id = $1 AND screen_id = $2 AND theme = $3",
    )
    .bind(project_id)
    .bind(&screen_id)
    .bind(&theme)
    .execute(&mut *tx)
    .await?
    .rows_affected()
        > 0;
    if !done {
        return Err(screen_capture::none());
    }
    let org = project_org(&mut tx, project_id).await?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::ScreenCaptureDeleted)
            .org(org)
            .target("project", project_id)
            .details(json!({ "screen_id": screen_id, "theme": theme })),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

fn bad_ticket() -> ApiError {
    let mut e = ApiError::unauthorized();
    e.message = "lien d'envoi inconnu, expiré ou déjà utilisé : rappelez push_implementation_screenshot pour en obtenir un nouveau".into();
    e
}

/// Envoi d'une capture. Le billet est vérifié **avant** de lire l'image, et
/// consommé seulement si elle est enregistrée : une image refusée peut être
/// corrigée et renvoyée avec le même billet.
pub async fn upload(State(state): State<AppState>, req: Request) -> ApiResult<Response> {
    let (parts, body) = req.into_parts();
    let secret = parts
        .headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(str::trim)
        .ok_or_else(bad_ticket)?;
    let claim = screen_capture::claim(&state.db, secret, false)
        .await?
        .ok_or_else(bad_ticket)?;
    let mut user = claim.user();
    state.limits.check_user(user.user_id).await?;
    user.ip = state.limits.client_ip(&parts.headers, &parts.extensions);
    user.request_id = request_id(&parts);

    let bytes = axum::body::to_bytes(body, MAX_PNG_BYTES)
        .await
        .map_err(|_| {
            ApiError::new(
                StatusCode::PAYLOAD_TOO_LARGE,
                "payload_too_large",
                "capture trop lourde (4 Mio au plus) : réduisez-la à 2 pixels par point",
            )
        })?;
    let png = png::clean(&bytes).map_err(|why| {
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_png",
            format!("capture refusée : {why}"),
        )
    })?;

    let mut tx = begin_as(&state.db, user.user_id).await?;
    let claim = screen_capture::claim(&mut *tx, secret, true)
        .await?
        .ok_or_else(bad_ticket)?;
    // Revérifié ici : un rôle retiré depuis la demande ne laisse rien passer.
    project_role(&mut tx, user.user_id, claim.project_id, Need::Write).await?;
    let info = screen_capture::save(&mut tx, &user, &claim, &png).await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        Json(json!({
            "capture": info,
            "notes": "Capture enregistrée. Elle se compare au design dans l'éditeur WordMobile, onglet Comparer.",
        })),
    )
        .into_response())
}
