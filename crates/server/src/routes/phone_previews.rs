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
//! Demandes dictées sur le téléphone (étape 18), si l'éditeur les autorise :
//!
//! - `PUT .../phone-preview/{aperçu}/requests` : les autoriser ou non ;
//! - `POST /v1/phone-preview/requests` : le téléphone dépose un texte ;
//! - `PUT .../requests/{demande}` : l'éditeur la prend, puis dit comment elle
//!   a fini. C'est lui qui parle à l'IA, avec le compte de la personne.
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
use super::ai::check_characters;
use crate::ai::task::MAX_PROMPT_CHARS;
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
/// Message d'échec montré sur le téléphone.
const MAX_MESSAGE_CHARS: usize = 500;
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
    /// Le téléphone peut envoyer des demandes à l'IA.
    pub accepts_requests: bool,
    /// Demande du téléphone que l'éditeur n'a pas encore prise.
    pub request: Option<Value>,
}

/// `watching` : une page ouverte lit toutes les secondes environ, et la date
/// de lecture est notée toutes les 5 secondes.
const STATUS: &str = "id, revision, expires_at, seen_at,
    coalesce(seen_at > now() - interval '12 seconds', false) AS watching,
    accepts_requests,
    CASE WHEN accepts_requests AND request_status = 'sent' THEN jsonb_build_object(
        'id', request_id, 'kind', request_kind, 'prompt', request_prompt,
        'screen_id', request_screen) END AS request";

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
                accepts_requests = false, request_id = NULL, request_kind = NULL,
                request_prompt = NULL, request_screen = NULL, request_status = NULL,
                request_message = NULL, request_at = NULL,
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
#[serde(deny_unknown_fields)]
pub struct Allow {
    pub allowed: bool,
}

/// Le lien peut circuler : il ne sert à demander que si la personne le veut.
pub async fn allow_requests(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, preview_id)): Path<(Uuid, Uuid)>,
    Json(body): Json<Allow>,
) -> ApiResult<AxumJson<Status>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    // Une demande pas encore prise ne survit pas à un changement d'avis.
    let status: Status = sqlx::query_as(&format!(
        "UPDATE phone_previews
            SET accepts_requests = $3,
                request_status = CASE WHEN request_status = 'sent' THEN 'failed'
                                      ELSE request_status END
          WHERE id = $1 AND project_id = $2 AND expires_at > now()
         RETURNING {STATUS}"
    ))
    .bind(preview_id)
    .bind(project_id)
    .bind(body.allowed)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(ended)?;
    let org = project_org(&mut tx, project_id).await?;
    let action = if body.allowed {
        Action::PhoneRequestsAllowed
    } else {
        Action::PhoneRequestsRefused
    };
    audit::record(
        &mut tx,
        &user,
        Entry::new(action).org(org).target("project", project_id),
    )
    .await?;
    tx.commit().await?;
    Ok(AxumJson(status))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Answer {
    /// `working` prend la demande ; `done` ou `failed` la termine.
    pub status: String,
    /// Pourquoi elle a échoué, montré sur le téléphone.
    #[serde(default)]
    pub message: Option<String>,
}

/// Une demande se prend une seule fois (deux onglets ouverts), et se termine
/// seulement si elle a été prise : sinon 409 `request_gone`.
pub async fn answer_request(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, preview_id, request_id)): Path<(Uuid, Uuid, Uuid)>,
    Json(body): Json<Answer>,
) -> ApiResult<StatusCode> {
    let before = match body.status.as_str() {
        "working" => "sent",
        "done" | "failed" => "working",
        _ => {
            return Err(ApiError::bad_request(
                "status : « working », « done » ou « failed »",
            ))
        }
    };
    let message = body.message.map(|m| {
        m.chars()
            .filter(|c| !c.is_control())
            .take(MAX_MESSAGE_CHARS)
            .collect::<String>()
    });
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let done = sqlx::query(
        "UPDATE phone_previews SET request_status = $4, request_message = $5
          WHERE id = $1 AND project_id = $2 AND request_id = $3 AND request_status = $6
            AND expires_at > now() AND ($4 <> 'working' OR accepts_requests)",
    )
    .bind(preview_id)
    .bind(project_id)
    .bind(request_id)
    .bind(&body.status)
    .bind(message)
    .bind(before)
    .execute(&mut *tx)
    .await?
    .rows_affected()
        > 0;
    if !done {
        return Err(ApiError::conflict(
            "request_gone",
            "cette demande a déjà été prise, remplacée ou terminée",
        ));
    }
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
    pub accepts_requests: bool,
    /// Dernière demande envoyée par ce lien, sans son texte.
    pub request_id: Option<Uuid>,
    pub request_kind: Option<String>,
    pub request_status: Option<String>,
    pub request_message: Option<String>,
}

/// Un lien inconnu, expiré ou arrêté donne la même réponse 401 : on ne révèle
/// pas s'il a existé.
pub(super) fn refused() -> ApiError {
    let mut e = ApiError::unauthorized().with_code("preview_ended");
    e.message = "ce lien d'aperçu est inconnu, expiré ou arrêté".into();
    e
}

/// Empreinte du secret du téléphone.
pub(super) fn secret_hash(parts: &Parts) -> ApiResult<Vec<u8>> {
    parts
        .headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .filter(|s| s.len() == SECRET_LEN && s.starts_with(SECRET_PREFIX))
        .map(hash_token)
        .ok_or_else(refused)
}

/// Ce que lit le téléphone.
pub async fn watch(
    State(state): State<AppState>,
    Query(q): Query<Known>,
    parts: Parts,
) -> ApiResult<AxumJson<Watched>> {
    let hash = secret_hash(&parts)?;
    let watched: Watched = sqlx::query_as("SELECT * FROM wm_phone_preview($1, $2)")
        .bind(hash)
        .bind(q.known)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(refused)?;
    Ok(AxumJson(watched))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PhoneRequest {
    /// `edit` : modifier l'écran affiché ; `generate` : en créer un autre ;
    /// `undo` : retirer ce que la demande d'avant a changé.
    pub kind: String,
    #[serde(default)]
    pub prompt: String,
    /// Écran affiché sur le téléphone.
    pub screen_id: String,
}

/// Le téléphone dépose une demande ; l'éditeur ouvert la prendra.
pub async fn send_request(
    State(state): State<AppState>,
    parts: Parts,
    Json(body): Json<PhoneRequest>,
) -> ApiResult<Response> {
    let hash = secret_hash(&parts)?;
    let prompt = body.prompt.trim();
    let n = prompt.chars().count();
    let good = match body.kind.as_str() {
        "edit" | "generate" => (1..=MAX_PROMPT_CHARS).contains(&n),
        "undo" => n == 0,
        _ => {
            return Err(ApiError::bad_request(
                "kind : « edit », « generate » ou « undo »",
            ))
        }
    };
    if !good {
        return Err(ApiError::bad_request(format!(
            "prompt : entre 1 et {MAX_PROMPT_CHARS} caractères (vide pour « undo »)"
        )));
    }
    check_characters(prompt)?;
    // PostgreSQL ne range pas le caractère nul ; aucun écran n'en a.
    if body.screen_id.contains('\0') {
        return Err(ApiError::bad_request("screen_id : écran inconnu"));
    }
    let (status, id): (String, Option<Uuid>) =
        sqlx::query_as("SELECT * FROM wm_phone_request($1, $2, $3, $4)")
            .bind(hash)
            .bind(&body.kind)
            .bind(prompt)
            .bind(&body.screen_id)
            .fetch_one(&state.db)
            .await?;
    match status.as_str() {
        "ok" => Ok((StatusCode::CREATED, AxumJson(json!({ "id": id }))).into_response()),
        "ended" => Err(refused()),
        "not_allowed" => Err(ApiError::forbidden(
            "les demandes depuis le téléphone ne sont pas autorisées dans l'éditeur",
        )
        .with_code("requests_not_allowed")),
        "unknown_screen" => Err(ApiError::bad_request("screen_id : écran inconnu")),
        "busy" => Err(ApiError::conflict(
            "request_pending",
            "une demande est déjà en cours : attendez qu'elle se termine",
        )),
        _ => Err(ApiError::internal()),
    }
}
