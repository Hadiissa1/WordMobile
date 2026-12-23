//! Demandes à l'IA (étape 4) : créer, suivre, quota du jour.
//!
//! - `POST /v1/projects/{id}/ai/jobs` : nouvelle demande (rôle éditeur au
//!   moins). Réponse `202` immédiate ; le travail se fait en fond.
//! - `GET /v1/ai/jobs/{id}` : état et résultat. Seul l'auteur de la demande
//!   la voit.
//! - `GET /v1/ai/usage` : IA active ou non, demandes du jour et quota.

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json as AxumJson;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::ai::task::{
    clean_import, find_element, Kind, Place, Request, MAX_CONTEXT_BYTES, MAX_IMPORT_CHARS,
    MAX_PROMPT_CHARS,
};
use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{Json, Path};
use crate::{png, style_memory, AppState};

/// Poids maximum de la capture à recréer (aussi dans la migration 0012).
pub const MAX_IMAGE_BYTES: usize = 3 * 1024 * 1024;
/// La même, une fois écrite en base64 dans la demande.
pub const MAX_IMAGE_BASE64: usize = MAX_IMAGE_BYTES.div_ceil(3) * 4;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateJob {
    pub kind: String,
    /// Peut manquer quand une capture ou un prompt importé dit déjà tout
    /// (`recreate`, `import`).
    #[serde(default)]
    pub prompt: String,
    /// Tokens + l'écran ouvert dans l'éditeur (un seul écran).
    pub design: Value,
    #[serde(default)]
    pub element_id: Option<String>,
    /// Où ajouter (`insert` seulement).
    #[serde(default)]
    pub place: Option<Place>,
    /// Capture à recréer : un PNG en base64 (`recreate` seulement).
    #[serde(default)]
    pub image: Option<String>,
    /// Prompt trouvé ailleurs (`import` seulement).
    #[serde(default)]
    pub imported: Option<String>,
    #[serde(default)]
    pub other_screen_ids: Vec<String>,
    /// Tenir compte de la mémoire du style (étape 15) ; oui par défaut.
    #[serde(default = "yes")]
    pub style_memory: bool,
}

fn yes() -> bool {
    true
}

fn disabled() -> ApiError {
    ApiError::new(
        StatusCode::SERVICE_UNAVAILABLE,
        "ai_disabled",
        "l'IA n'est pas activée sur ce serveur",
    )
}

/// Secondes jusqu'à minuit UTC (remise à zéro des quotas).
fn until_midnight() -> u64 {
    let now = Utc::now();
    let tomorrow = (now + chrono::Duration::days(1))
        .date_naive()
        .and_hms_opt(0, 0, 0)
        .map(|d| d.and_utc());
    tomorrow
        .map(|t| (t - now).num_seconds().max(1) as u64)
        .unwrap_or(3_600)
}

fn quota(code: &'static str, message: &str, retry_after: u64) -> ApiError {
    let mut e = ApiError::new(StatusCode::TOO_MANY_REQUESTS, code, message);
    e.retry_after = Some(retry_after.max(1));
    e
}

/// Une demande est du texte : ni caractère nul, ni séquence de terminal.
pub(super) fn check_characters(prompt: &str) -> Result<(), ApiError> {
    if prompt
        .chars()
        .any(|c| c.is_control() && c != '\n' && c != '\t')
    {
        return Err(ApiError::bad_request(
            "prompt : caractères de contrôle interdits",
        ));
    }
    Ok(())
}

/// Vérifie la capture et la réécrit sans ses métadonnées.
fn check_image(kind: Kind, image: Option<&str>) -> Result<Option<Vec<u8>>, ApiError> {
    let data = match (kind, image) {
        (Kind::Recreate, Some(data)) => data,
        (Kind::Recreate, None) => {
            return Err(ApiError::bad_request(
                "image : la capture à recréer (PNG en base64)",
            ))
        }
        (_, Some(_)) => {
            return Err(ApiError::bad_request(
                "image : seulement pour recréer un écran",
            ))
        }
        _ => return Ok(None),
    };
    if data.len() > MAX_IMAGE_BASE64 {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "image_too_large",
            "capture trop lourde (3 Mio au plus)",
        ));
    }
    let bytes = BASE64
        .decode(data)
        .map_err(|_| ApiError::bad_request("image : base64 illisible"))?;
    let clean = png::clean(&bytes).map_err(|why| {
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_png",
            format!("capture refusée : {why}"),
        )
    })?;
    Ok(Some(clean.bytes))
}

/// Vérifie et nettoie le prompt importé.
fn check_imported(kind: Kind, imported: Option<&str>) -> Result<Option<String>, ApiError> {
    let text = match (kind, imported) {
        (Kind::Import, text) => clean_import(text.unwrap_or_default()),
        (_, Some(_)) => {
            return Err(ApiError::bad_request(
                "imported : seulement pour créer un écran depuis un prompt importé",
            ))
        }
        _ => return Ok(None),
    };
    if text.is_empty() || text.chars().count() > MAX_IMPORT_CHARS {
        return Err(ApiError::bad_request(format!(
            "imported : le prompt importé, entre 1 et {MAX_IMPORT_CHARS} caractères"
        )));
    }
    Ok(Some(text))
}

/// Une demande vérifiée : ce qui sera enregistré dans la tâche, et la capture.
type Checked = (Kind, Request, Option<Vec<u8>>);

fn check_request(body: CreateJob) -> Result<Checked, ApiError> {
    let kind = Kind::parse(&body.kind).ok_or_else(|| {
        ApiError::bad_request(
            "kind : « generate », « restyle », « edit », « insert », « recreate » ou « import »",
        )
    })?;
    let prompt = body.prompt.trim().to_owned();
    let n = prompt.chars().count();
    let optional = matches!(kind, Kind::Recreate | Kind::Import);
    if (n == 0 && !optional) || n > MAX_PROMPT_CHARS {
        return Err(ApiError::bad_request(format!(
            "prompt : entre 1 et {MAX_PROMPT_CHARS} caractères"
        )));
    }
    check_characters(&prompt)?;
    let image = check_image(kind, body.image.as_deref())?;
    let imported = check_imported(kind, body.imported.as_deref())?;
    // Un seul écran : ses liens peuvent mener aux autres écrans du design.
    let report = wordmobile_validator::validate_excerpt(&body.design);
    if !report.ok {
        return Err(ApiError::invalid_design(report.issues));
    }
    let screens = body.design["screens"].as_array().map_or(0, Vec::len);
    if screens != 1 {
        return Err(ApiError::bad_request(
            "design : envoyez les tokens et un seul écran (celui ouvert)",
        ));
    }
    let size = body.design.to_string().len();
    if size > MAX_CONTEXT_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "payload_too_large",
            format!(
                "écran trop gros pour l'IA ({} Kio, {} Kio au plus)",
                size / 1024,
                MAX_CONTEXT_BYTES / 1024
            ),
        ));
    }
    if body.other_screen_ids.len() > 500
        || body
            .other_screen_ids
            .iter()
            .any(|s| s.is_empty() || s.len() > 100 || s.chars().any(char::is_control))
    {
        return Err(ApiError::bad_request(
            "other_screen_ids : 500 identifiants courts au plus",
        ));
    }
    let root = &body.design["screens"][0]["root"];
    match (kind, &body.element_id) {
        (Kind::Generate | Kind::Insert | Kind::Recreate | Kind::Import, Some(_)) => {
            return Err(ApiError::bad_request(
                "element_id : seulement pour un restyle ou une modification",
            ))
        }
        (Kind::Edit, None) => return Err(ApiError::bad_request("element_id : la zone à modifier")),
        (_, Some(id)) if find_element(root, id).is_none() => {
            return Err(ApiError::bad_request(
                "element_id : cet élément n'est pas dans l'écran envoyé",
            ));
        }
        _ => {}
    }
    match (kind, &body.place) {
        (Kind::Insert, Some(p)) if p.index_in(root).is_some() => {}
        (Kind::Insert, _) => {
            return Err(ApiError::bad_request(
                "place : un conteneur de l'écran envoyé (parent_id), et un de ses enfants (after_id) ou rien pour ajouter en premier",
            ))
        }
        (_, Some(_)) => return Err(ApiError::bad_request("place : seulement pour un ajout")),
        _ => {}
    }
    Ok((
        kind,
        Request {
            prompt,
            design: body.design,
            element_id: body.element_id,
            place: body.place,
            other_screen_ids: body.other_screen_ids,
            imported,
            taste: Vec::new(),
        },
        image,
    ))
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    Json(body): Json<CreateJob>,
) -> ApiResult<Response> {
    let ai = state.ai.clone().ok_or_else(disabled)?;
    // Vérification (validateur compris) hors transaction, sur un fil dédié.
    let with_taste = body.style_memory;
    let (kind, mut request, image) = tokio::task::spawn_blocking(move || check_request(body))
        .await
        .map_err(|_| ApiError::internal())??;

    let mut tx = begin_as(&state.db, user.user_id).await?;
    if with_taste {
        request.taste =
            style_memory::prompt_lines(&style_memory::load(&mut tx, user.user_id).await?);
    }
    let request_json = serde_json::to_value(&request).map_err(|_| ApiError::internal())?;
    let (status, job_id, used): (String, Option<Uuid>, Option<i32>) =
        sqlx::query_as("SELECT * FROM wm_ai_enqueue($1, $2, $3, $4, $5, $6)")
            .bind(project_id)
            .bind(kind.as_str())
            .bind(&request_json)
            .bind(ai.cfg.daily_per_user)
            .bind(ai.cfg.daily_per_org)
            .bind(ai.cfg.max_pending)
            .fetch_one(&mut *tx)
            .await?;
    let job_id = match (status.as_str(), job_id) {
        ("ok", Some(id)) => id,
        ("not_found", _) => return Err(ApiError::not_found("projet introuvable")),
        ("forbidden", _) => {
            return Err(ApiError::forbidden(
                "il faut le rôle éditeur pour demander à l'IA",
            ))
        }
        ("too_many_pending", _) => {
            return Err(quota(
                "ai_busy",
                "vous avez déjà des demandes en cours : attendez qu'elles se terminent",
                10,
            ))
        }
        ("user_quota", _) => {
            return Err(quota(
                "ai_quota",
                &format!(
                    "quota du jour atteint ({} demandes) : réessayez demain",
                    ai.cfg.daily_per_user
                ),
                until_midnight(),
            ))
        }
        ("org_quota", _) => {
            return Err(quota(
                "ai_team_quota",
                "quota du jour de l'équipe atteint : réessayez demain",
                until_midnight(),
            ))
        }
        _ => return Err(ApiError::internal()),
    };
    if let Some(png) = image {
        let attached: bool = sqlx::query_scalar("SELECT wm_ai_attach_image($1, $2)")
            .bind(job_id)
            .bind(png)
            .fetch_one(&mut *tx)
            .await?;
        if !attached {
            return Err(ApiError::internal());
        }
    }
    let org: Uuid = sqlx::query_scalar("SELECT org_id FROM projects WHERE id = $1")
        .bind(project_id)
        .fetch_one(&mut *tx)
        .await?;
    // Pas le texte de la demande dans le journal : seulement sa nature.
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::AiRequested)
            .org(org)
            .target("project", project_id)
            .details(json!({ "kind": kind.as_str(), "job": job_id, "zone": request.element_id.is_some() || request.place.is_some() })),
    )
    .await?;
    tx.commit().await?;
    ai.wake();
    Ok((
        StatusCode::ACCEPTED,
        AxumJson(json!({
            "id": job_id,
            "status": "queued",
            "used_today": used.unwrap_or(0),
            "daily_limit": ai.cfg.daily_per_user,
        })),
    )
        .into_response())
}

#[derive(sqlx::FromRow)]
struct JobRow {
    id: Uuid,
    project_id: Uuid,
    kind: String,
    status: String,
    result: Option<Value>,
    error_code: Option<String>,
    error_issues: Option<Value>,
    model: Option<String>,
    input_tokens: Option<i32>,
    output_tokens: Option<i32>,
    created_at: DateTime<Utc>,
    finished_at: Option<DateTime<Utc>>,
}

/// Message français d'un code d'échec.
pub fn error_message(code: &str) -> &'static str {
    match code {
        "ai_refused" => "L'IA a refusé cette demande. Reformulez-la.",
        "ai_invalid_output" => {
            "L'IA n'a pas réussi à produire un design valide. Réessayez ou précisez la demande."
        }
        "ai_not_a_screen" => {
            "Cette image ne montre pas d'écran d'application. Choisissez une capture plus lisible."
        }
        "ai_not_a_design" => {
            "Ce texte ne décrit pas d'écran ni de style. Collez un prompt de design, ou utilisez « Créer un nouvel écran »."
        }
        "ai_too_long" => {
            "La réponse de l'IA était trop longue. Demandez quelque chose de plus simple."
        }
        "ai_unavailable" => {
            "Le service d'IA ne répond pas pour le moment. Réessayez dans quelques minutes."
        }
        "ai_expired" => "La demande a attendu trop longtemps. Relancez-la.",
        "ai_interrupted" => "La demande a été interrompue (redémarrage du serveur). Relancez-la.",
        "ai_misconfigured" => {
            "L'IA est mal réglée sur ce serveur (clé ou modèle). Prévenez l'administrateur."
        }
        _ => "Le service d'IA a refusé la requête. Réessayez plus tard.",
    }
}

pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path(job_id): Path<Uuid>,
) -> ApiResult<AxumJson<Value>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let row: JobRow = sqlx::query_as(
        "SELECT id, project_id, kind, status, result, error_code, error_issues, model,
                input_tokens, output_tokens, created_at, finished_at
           FROM ai_jobs WHERE id = $1",
    )
    .bind(job_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::not_found("demande introuvable"))?;
    tx.commit().await?;
    let mut out = json!({
        "id": row.id,
        "project_id": row.project_id,
        "kind": row.kind,
        "status": row.status,
        "created_at": row.created_at,
        "finished_at": row.finished_at,
    });
    if let Some(r) = row.result {
        out["result"] = r;
    }
    if let Some(code) = row.error_code {
        out["error"] = json!({
            "code": code,
            "message": error_message(&code),
            "issues": row.error_issues.unwrap_or_else(|| json!([])),
        });
    }
    if row.model.is_some() {
        out["usage"] = json!({
            "model": row.model,
            "input_tokens": row.input_tokens,
            "output_tokens": row.output_tokens,
        });
    }
    Ok(AxumJson(out))
}

pub async fn usage(State(state): State<AppState>, user: AuthUser) -> ApiResult<AxumJson<Value>> {
    let Some(ai) = state.ai.clone() else {
        return Ok(AxumJson(json!({ "enabled": false })));
    };
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let used: i32 = sqlx::query_scalar("SELECT wm_ai_used_today()")
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(AxumJson(json!({
        "enabled": true,
        "model": ai.cfg.model,
        "used_today": used,
        "daily_limit": ai.cfg.daily_per_user,
        "available": !ai.breaker_open(),
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_failure_code_has_a_french_message() {
        for code in [
            "ai_refused",
            "ai_invalid_output",
            "ai_not_a_screen",
            "ai_not_a_design",
            "ai_too_long",
            "ai_unavailable",
            "ai_expired",
            "ai_interrupted",
            "ai_misconfigured",
            "ai_rejected",
        ] {
            assert!(!error_message(code).is_empty());
        }
        assert!(until_midnight() <= 86_400);
    }
}
