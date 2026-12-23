//! Aperçu du design sur un vrai téléphone (étape 11).
//!
//! - `POST /v1/projects/{id}/phone-preview` : ouvre un aperçu et donne son
//!   secret `wmp_...`, une seule fois (l'éditeur en fait un QR code) ;
//! - `PUT /v1/projects/{id}/phone-preview/{aperçu}` : le design en cours ;
//! - `GET` de la même adresse : un téléphone regarde-t-il ?
//! - `DELETE` de la même adresse : le lien s'arrête ;
//! - `GET /v1/phone-preview` : ce que lit le téléphone, avec le secret dans
//!   `Authorization`. Sans compte, en lecture seule.
//!
//! L'aperçu est à part du design du projet : il montre les changements avant
//! l'enregistrement, et ne crée aucune révision.

use axum::extract::State;
use axum::http::{header, request::Parts, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json as AxumJson;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use super::access::{project_role, Need};
use crate::audit::{self, Action, Entry};
use crate::auth::{generate_secret, hash_token, AuthUser, Via};
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{Json, Path, Query};
use crate::project_profile::project_org;
use crate::screen_capture::parse_theme;
use crate::validation;
use crate::AppState;

const SECRET_PREFIX: &str = "wmp_";
/// `wmp_` + 43 caractères base64url.
const SECRET_LEN: usize = 4 + 43;
/// Durée d'un lien.
pub const PREVIEW_MINUTES: i32 = 120;

/// Ce que l'éditeur affiche en ce moment.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Shown {
    pub document: Value,
    /// Écran ouvert.
    pub screen_id: String,
    pub theme: String,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Status {
    pub id: Uuid,
    pub revision: i64,
    pub expires_at: DateTime<Utc>,
    /// Dernière lecture par un téléphone (à 5 secondes près).
    pub seen_at: Option<DateTime<Utc>>,
    /// Un téléphone regarde en ce moment.
    pub watching: bool,
}

/// `watching` : une page ouverte lit toutes les secondes environ, et la date
/// de lecture est notée toutes les 5 secondes.
const STATUS: &str = "id, revision, expires_at, seen_at,
    coalesce(seen_at > now() - interval '12 seconds', false) AS watching";

fn ended() -> ApiError {
    ApiError::not_found("cet aperçu est terminé : ouvrez-en un nouveau").with_code("preview_ended")
}

/// Le lien se donne hors de l'équipe : les notes de travail n'y vont pas.
fn strip_notes(el: &mut Value) {
    let Some(el) = el.as_object_mut() else {
        return;
    };
    el.remove("notes");
    if let Some(children) = el.get_mut("children").and_then(Value::as_array_mut) {
        children.iter_mut().for_each(strip_notes);
    }
}

async fn check_role(state: &AppState, user: &AuthUser, project_id: Uuid) -> ApiResult<()> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    tx.commit().await?;
    Ok(())
}

async fn check_shown(shown: Shown) -> ApiResult<(Value, String, &'static str)> {
    let theme = parse_theme(&shown.theme)
        .ok_or_else(|| ApiError::bad_request("theme : \"light\" ou \"dark\""))?;
    let mut document = validation::validate(shown.document.to_string())
        .await?
        .map_err(ApiError::invalid_design)?;
    let screens = document["screens"]
        .as_array_mut()
        .map(Vec::as_mut_slice)
        .unwrap_or_default();
    if !screens.iter().any(|s| s["id"] == shown.screen_id.as_str()) {
        return Err(ApiError::bad_request(
            "screen_id : cet écran n'est pas dans le document",
        ));
    }
    for screen in screens {
        strip_notes(&mut screen["root"]);
    }
    Ok((document, shown.screen_id, theme))
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    Json(body): Json<Shown>,
) -> ApiResult<Response> {
    // Droits vérifiés avant le travail de validation.
    check_role(&state, &user, project_id).await?;
    let (document, screen_id, theme) = check_shown(body).await?;
    let secret = generate_secret(SECRET_PREFIX);
    let api_token = match user.via {
        Via::ApiToken(id) => Some(id),
        Via::Oidc => None,
    };

    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    sqlx::query("SELECT wm_purge_phone_previews()")
        .execute(&mut *tx)
        .await?;
    let status: Status = sqlx::query_as(&format!(
        "INSERT INTO phone_previews (token_hash, user_id, api_token_id, project_id, document,
                                     screen_id, theme, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(mins => $8))
         ON CONFLICT (user_id, project_id) DO UPDATE
            SET id = EXCLUDED.id, token_hash = EXCLUDED.token_hash,
                api_token_id = EXCLUDED.api_token_id, document = EXCLUDED.document,
                screen_id = EXCLUDED.screen_id, theme = EXCLUDED.theme, revision = 1,
                seen_at = NULL, created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at
         RETURNING {STATUS}"
    ))
    .bind(&secret.hash)
    .bind(user.user_id)
    .bind(api_token)
    .bind(project_id)
    .bind(&document)
    .bind(&screen_id)
    .bind(theme)
    .bind(PREVIEW_MINUTES)
    .fetch_one(&mut *tx)
    .await?;
    let org = project_org(&mut tx, project_id).await?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::PhonePreviewOpened)
            .org(org)
            .target("project", project_id)
            .details(json!({ "expires_at": status.expires_at })),
    )
    .await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        AxumJson(json!({ "secret": secret.plaintext, "preview": status })),
    )
        .into_response())
}

pub async fn update(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, preview_id)): Path<(Uuid, Uuid)>,
    Json(body): Json<Shown>,
) -> ApiResult<AxumJson<Status>> {
    check_role(&state, &user, project_id).await?;
    let (document, screen_id, theme) = check_shown(body).await?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let status: Status = sqlx::query_as(&format!(
        "UPDATE phone_previews
            SET document = $3, screen_id = $4, theme = $5, revision = revision + 1
          WHERE id = $1 AND project_id = $2 AND expires_at > now()
         RETURNING {STATUS}"
    ))
    .bind(preview_id)
    .bind(project_id)
    .bind(&document)
    .bind(&screen_id)
    .bind(theme)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(ended)?;
    tx.commit().await?;
    Ok(AxumJson(status))
}

pub async fn status(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, preview_id)): Path<(Uuid, Uuid)>,
) -> ApiResult<AxumJson<Status>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let status: Status = sqlx::query_as(&format!(
        "SELECT {STATUS} FROM phone_previews
          WHERE id = $1 AND project_id = $2 AND expires_at > now()"
    ))
    .bind(preview_id)
    .bind(project_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(ended)?;
    tx.commit().await?;
    Ok(AxumJson(status))
}

pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, preview_id)): Path<(Uuid, Uuid)>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    // Lecture suffit : qui a perdu le droit d'écrire peut encore couper son lien.
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let done = sqlx::query("DELETE FROM phone_previews WHERE id = $1 AND project_id = $2")
        .bind(preview_id)
        .bind(project_id)
        .execute(&mut *tx)
        .await?
        .rows_affected()
        > 0;
    if !done {
        return Err(ended());
    }
    let org = project_org(&mut tx, project_id).await?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::PhonePreviewStopped)
            .org(org)
            .target("project", project_id),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct Known {
    /// Révision que le téléphone affiche déjà.
    known: Option<i64>,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Watched {
    pub revision: i64,
    /// Absent si le téléphone a déjà cette révision.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub document: Option<Value>,
    pub screen_id: String,
    pub theme: String,
    pub expires_at: DateTime<Utc>,
}

/// Ce que lit le téléphone. Un lien inconnu, expiré ou arrêté donne la même
/// réponse 401 : on ne révèle pas s'il a existé.
pub async fn watch(
    State(state): State<AppState>,
    Query(q): Query<Known>,
    parts: Parts,
) -> ApiResult<AxumJson<Watched>> {
    let refused = || {
        let mut e = ApiError::unauthorized().with_code("preview_ended");
        e.message = "ce lien d'aperçu est inconnu, expiré ou arrêté".into();
        e
    };
    let secret = parts
        .headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .filter(|s| s.len() == SECRET_LEN && s.starts_with(SECRET_PREFIX))
        .ok_or_else(refused)?;
    let watched: Watched = sqlx::query_as("SELECT * FROM wm_phone_preview($1, $2)")
        .bind(hash_token(secret))
        .bind(q.known)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(refused)?;
    Ok(AxumJson(watched))
}
