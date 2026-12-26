//! Les photos du projet (docs/56).
//!
//! - `GET /v1/projects/{id}/photos` : la liste, sans les images ;
//! - `GET /v1/projects/{id}/photos/{nom}` : l'image ;
//! - `PUT` de la même adresse : la photo elle-même dans le corps ;
//! - `DELETE` : retirée par un éditeur ;
//! - `GET /v1/phone-preview/photos/{nom}` : pour le téléphone, avec le secret
//!   du QR code, et seulement une photo du design montré.
//!
//! Le format se lit dans l'image, jamais dans ce que dit l'envoi. Elle est
//! réécrite sans ses métadonnées avant d'être rangée.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::State;
use axum::http::request::Parts;
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::access::{project_role, Need};
use super::phone_previews;
use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::Path;
use crate::project_profile::project_org;
use crate::{jpeg, png, AppState};

pub const MAX_BYTES: usize = 1024 * 1024;
pub const MAX_PHOTOS: i64 = 40;
const MAX_NAME: usize = 48;

#[derive(Serialize, sqlx::FromRow)]
pub struct Info {
    name: String,
    width: i32,
    height: i32,
    size_bytes: i32,
    /// Empreinte de la photo telle qu'elle a été envoyée.
    sha256: String,
    uploaded_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct List {
    items: Vec<Info>,
}

fn none() -> ApiError {
    ApiError::not_found("photo introuvable")
}

fn refused(why: &str) -> ApiError {
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "invalid_photo",
        format!("photo refusée : {why}"),
    )
}

fn too_large() -> ApiError {
    ApiError::new(
        StatusCode::PAYLOAD_TOO_LARGE,
        "payload_too_large",
        "photo trop lourde (1 Mio au plus)",
    )
}

/// Le nom sert de nom de fichier dans l'application créée : minuscules,
/// chiffres et tirets, puis `.jpg` ou `.png`.
fn valid_name(name: &str) -> bool {
    let Some(base) = name
        .strip_suffix(".jpg")
        .or_else(|| name.strip_suffix(".png"))
    else {
        return false;
    };
    !base.is_empty()
        && base.len() <= MAX_NAME
        && !base.starts_with('-')
        && base
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}

/// Le vrai format d'une photo rangée : PNG ou JPEG.
pub(crate) fn media_type(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(b"\x89PNG") {
        "image/png"
    } else {
        "image/jpeg"
    }
}

fn image(bytes: Vec<u8>) -> Response {
    let kind = media_type(&bytes);
    (
        [
            (header::CONTENT_TYPE, HeaderValue::from_static(kind)),
            // Ouverte directement dans un onglet, la photo se télécharge.
            (
                header::CONTENT_DISPOSITION,
                HeaderValue::from_static("attachment"),
            ),
        ],
        bytes,
    )
        .into_response()
}

pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<Json<List>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let items = sqlx::query_as(
        "SELECT name, width, height, octet_length(image) AS size_bytes,
                encode(sha256, 'hex') AS sha256, uploaded_at
           FROM project_photos WHERE project_id = $1 ORDER BY uploaded_at, name",
    )
    .bind(project_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(List { items }))
}

pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, name)): Path<(Uuid, String)>,
) -> ApiResult<Response> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let bytes: Vec<u8> =
        sqlx::query_scalar("SELECT image FROM project_photos WHERE project_id = $1 AND name = $2")
            .bind(project_id)
            .bind(&name)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(none)?;
    tx.commit().await?;
    Ok(image(bytes))
}

pub async fn put(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, name)): Path<(Uuid, String)>,
    body: Result<Bytes, BytesRejection>,
) -> ApiResult<StatusCode> {
    let body = body.map_err(|_| too_large())?;
    if body.len() > MAX_BYTES {
        return Err(too_large());
    }
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    if !valid_name(&name) {
        return Err(refused(
            "nom attendu : minuscules, chiffres et tirets, puis .jpg ou .png",
        ));
    }
    let (width, height, bytes) = if name.ends_with(".png") {
        let p = png::clean(&body).map_err(refused)?;
        (p.width, p.height, p.bytes)
    } else {
        let j = jpeg::clean(&body).map_err(refused)?;
        (j.width, j.height, j.bytes)
    };

    let org = project_org(&mut tx, project_id).await?;
    // Deux envois en même temps ne dépassent pas la limite.
    sqlx::query("SELECT wm_lock_org($1)")
        .bind(org)
        .execute(&mut *tx)
        .await?;
    let others: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM project_photos WHERE project_id = $1 AND name <> $2",
    )
    .bind(project_id)
    .bind(&name)
    .fetch_one(&mut *tx)
    .await?;
    if others >= MAX_PHOTOS {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "limit_reached",
            format!("au plus {MAX_PHOTOS} photos par projet : retirez-en une"),
        ));
    }
    sqlx::query(
        "INSERT INTO project_photos (project_id, name, image, width, height, sha256, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (project_id, name) DO UPDATE
            SET image = EXCLUDED.image, width = EXCLUDED.width, height = EXCLUDED.height,
                sha256 = EXCLUDED.sha256, uploaded_by = EXCLUDED.uploaded_by,
                uploaded_at = now()",
    )
    .bind(project_id)
    .bind(&name)
    .bind(&bytes)
    // Au plus png::MAX_SIDE.
    .bind(width as i32)
    .bind(height as i32)
    .bind(Sha256::digest(&body).as_slice())
    .bind(user.user_id)
    .execute(&mut *tx)
    .await?;
    let entry = Entry::new(Action::ProjectPhotoSaved)
        .org(org)
        .target("project", project_id)
        .details(json!({ "name": name, "bytes": bytes.len() }));
    audit::record(&mut tx, &user, entry).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, name)): Path<(Uuid, String)>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let done = sqlx::query("DELETE FROM project_photos WHERE project_id = $1 AND name = $2")
        .bind(project_id)
        .bind(&name)
        .execute(&mut *tx)
        .await?;
    if done.rows_affected() == 0 {
        return Err(none());
    }
    let org = project_org(&mut tx, project_id).await?;
    let entry = Entry::new(Action::ProjectPhotoDeleted)
        .org(org)
        .target("project", project_id)
        .details(json!({ "name": name }));
    audit::record(&mut tx, &user, entry).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Une photo du design que montre le téléphone.
pub async fn watch(
    State(state): State<AppState>,
    Path(name): Path<String>,
    parts: Parts,
) -> ApiResult<Response> {
    let hash = phone_previews::secret_hash(&parts)?;
    if !valid_name(&name) {
        return Err(none());
    }
    let (ended, bytes): (bool, Option<Vec<u8>>) =
        sqlx::query_as("SELECT ended, image FROM wm_phone_photo($1, $2)")
            .bind(hash)
            .bind(&name)
            .fetch_one(&state.db)
            .await?;
    if ended {
        return Err(phone_previews::refused());
    }
    bytes.map(image).ok_or_else(none)
}
