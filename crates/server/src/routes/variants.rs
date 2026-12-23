//! Variantes d'un écran (étape 8) : d'autres propositions, rangées à côté du
//! design pour les comparer.
//!
//! - `GET /v1/projects/{id}/variants` : la liste, sans les documents ;
//! - `POST /v1/projects/{id}/variants` : garde un écran comme variante ;
//! - `GET /v1/projects/{id}/variants/{variante}` : avec le document ;
//! - `DELETE` de la même adresse : retirée par un éditeur.
//!
//! Le document est un design complet à **un seul écran** : il passe donc par
//! le même validateur que tout design, et garde les tokens du moment. Seule
//! différence : ses liens peuvent mener aux autres écrans du projet.

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json as AxumJson;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use super::access::{project_role, Need};
use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{clean_name, Json, Path};
use crate::project_profile::project_org;
use crate::validation;
use crate::AppState;

/// Variantes gardées au plus par projet.
pub const MAX_VARIANTS: i64 = 50;
/// Taille maximum d'une variante (même borne dans la base, migration 0008).
pub const MAX_VARIANT_BYTES: usize = 512 * 1024;

#[derive(Serialize, sqlx::FromRow)]
pub struct Info {
    pub id: Uuid,
    pub screen_id: String,
    pub name: String,
    pub size_bytes: i32,
    pub created_by: Option<Uuid>,
    /// Nom de l'auteur, s'il est encore visible (membre d'une même équipe).
    pub author: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct List {
    pub items: Vec<Info>,
}

fn none() -> ApiError {
    ApiError::not_found("variante introuvable")
}

pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<AxumJson<List>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let items: Vec<Info> = sqlx::query_as(
        "SELECT v.id, v.screen_id, v.name, v.size_bytes, v.created_by,
                u.display_name AS author, v.created_at
           FROM screen_variants v
           LEFT JOIN users u ON u.id = v.created_by
          WHERE v.project_id = $1
          ORDER BY v.created_at DESC, v.id DESC",
    )
    .bind(project_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(AxumJson(List { items }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Create {
    pub name: String,
    /// Tokens + l'écran à garder (un seul écran).
    pub document: Value,
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    Json(body): Json<Create>,
) -> ApiResult<Response> {
    // Droits vérifiés avant le travail de validation.
    {
        let mut tx = begin_as(&state.db, user.user_id).await?;
        project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
        tx.commit().await?;
    }
    let name = clean_name(&body.name, "name")?;
    let text = body.document.to_string();
    if text.len() > MAX_VARIANT_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "variant_too_large",
            format!(
                "écran trop gros pour une variante ({} Kio, {} Kio au plus)",
                text.len() / 1024,
                MAX_VARIANT_BYTES / 1024
            ),
        ));
    }
    let size = i32::try_from(text.len()).map_err(|_| crate::extract::payload_too_large())?;
    let document = validation::validate_excerpt(text)
        .await?
        .map_err(ApiError::invalid_design)?;
    let screen_id = match document["screens"].as_array().map(Vec::as_slice) {
        Some([screen]) => screen["id"].as_str().unwrap_or_default().to_owned(),
        _ => {
            return Err(ApiError::bad_request(
                "document : envoyez les tokens et un seul écran",
            ))
        }
    };

    let mut tx = begin_as(&state.db, user.user_id).await?;
    // Revérifié dans la transaction d'écriture.
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    // Le verrou de l'équipe fait tenir la borne avec des envois simultanés.
    let org = project_org(&mut tx, project_id).await?;
    sqlx::query("SELECT wm_lock_org($1)")
        .bind(org)
        .execute(&mut *tx)
        .await?;
    let kept: i64 =
        sqlx::query_scalar("SELECT count(*) FROM screen_variants WHERE project_id = $1")
            .bind(project_id)
            .fetch_one(&mut *tx)
            .await?;
    if kept >= MAX_VARIANTS {
        return Err(ApiError::conflict(
            "too_many_variants",
            format!("{MAX_VARIANTS} variantes au plus par projet : supprimez-en une d'abord"),
        ));
    }
    let info: Info = sqlx::query_as(
        "WITH v AS (
             INSERT INTO screen_variants (project_id, screen_id, name, document, size_bytes, created_by)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, screen_id, name, size_bytes, created_by, created_at
         )
         SELECT v.*, u.display_name AS author FROM v LEFT JOIN users u ON u.id = v.created_by",
    )
    .bind(project_id)
    .bind(&screen_id)
    .bind(&name)
    .bind(&document)
    .bind(size)
    .bind(user.user_id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, AxumJson(info)).into_response())
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Variant {
    pub id: Uuid,
    pub screen_id: String,
    pub name: String,
    pub created_at: DateTime<Utc>,
    pub document: Value,
}

pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, variant_id)): Path<(Uuid, Uuid)>,
) -> ApiResult<AxumJson<Variant>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let variant: Variant = sqlx::query_as(
        "SELECT id, screen_id, name, created_at, document
           FROM screen_variants WHERE project_id = $1 AND id = $2",
    )
    .bind(project_id)
    .bind(variant_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(none)?;
    tx.commit().await?;
    Ok(AxumJson(variant))
}

pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, variant_id)): Path<(Uuid, Uuid)>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let done = sqlx::query("DELETE FROM screen_variants WHERE project_id = $1 AND id = $2")
        .bind(project_id)
        .bind(variant_id)
        .execute(&mut *tx)
        .await?
        .rows_affected()
        > 0;
    if !done {
        return Err(none());
    }
    let org = project_org(&mut tx, project_id).await?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::ScreenVariantDeleted)
            .org(org)
            .target("project", project_id)
            .details(json!({ "variant_id": variant_id })),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
