//! Code écrit à la main dans l'éditeur, que l'écran ne sait pas montrer
//! (docs/43-modifier-le-code.md).
//!
//! - `GET` : lu par les membres ; un projet sans code répond un objet vide ;
//! - `PUT` : enregistré par un éditeur, juste après le design. `If-Match`
//!   porte la révision du design avec laquelle ce code va : si quelqu'un a
//!   enregistré entre-temps, rien n'est écrasé.
//!
//! Le serveur range ce code, il ne l'exécute jamais. Ni les journaux ni
//! l'audit n'en citent.

use std::collections::BTreeMap;

use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use super::access::{project_role, Need};
use super::designs::{if_match, stale};
use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{payload_too_large, Path, RawJson};
use crate::project_profile::project_org;
use crate::AppState;

pub const MAX_BYTES: usize = 1024 * 1024;
const MAX_TARGETS: usize = 10;
const MAX_FILES: usize = 300;
const MAX_NAME: usize = 200;

/// Un fichier : le code généré d'alors, et celui que la personne a voulu.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Edited {
    base: String,
    mine: String,
    #[serde(rename = "screenId", skip_serializing_if = "Option::is_none")]
    screen_id: Option<String>,
}
/// Par techno, puis par fichier.
type Code = BTreeMap<String, BTreeMap<String, Edited>>;

#[derive(Serialize)]
struct Stored {
    project_id: Uuid,
    code: Value,
    /// Révision du design avec laquelle ce code a été enregistré.
    design_revision: Option<i64>,
    updated_at: Option<DateTime<Utc>>,
}

fn refused(why: &str) -> ApiError {
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "invalid_code",
        format!("code refusé : {why}"),
    )
}

fn plain(s: &str, extra: &str) -> bool {
    !s.is_empty()
        && s.len() <= MAX_NAME
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || extra.contains(c))
}

/// Un chemin dans le projet, jamais en dehors.
fn inside(path: &str) -> bool {
    plain(path, "._-/")
        && path
            .split('/')
            .all(|part| !part.is_empty() && part != "." && part != "..")
}

fn check(text: &str) -> Result<Code, ApiError> {
    let code: Code = serde_json::from_str(text).map_err(|_| refused("forme inattendue"))?;
    if code.len() > MAX_TARGETS {
        return Err(refused("trop de technos"));
    }
    if code.values().map(BTreeMap::len).sum::<usize>() > MAX_FILES {
        return Err(refused("trop de fichiers"));
    }
    for (target, files) in &code {
        if !plain(target, "-") {
            return Err(refused("nom de techno inattendu"));
        }
        for (path, file) in files {
            if !inside(path) {
                return Err(refused("chemin de fichier inattendu"));
            }
            if file.screen_id.as_deref().is_some_and(|id| !plain(id, "_-")) {
                return Err(refused("id d'écran inattendu"));
            }
            // La base ne sait pas ranger ce caractère.
            if file.base.contains('\0') || file.mine.contains('\0') {
                return Err(refused("caractère nul"));
            }
        }
    }
    Ok(code)
}

pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<Response> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let row: Option<(Value, i64, DateTime<Utc>)> = sqlx::query_as(
        "SELECT code, design_revision, updated_at FROM project_code WHERE project_id = $1",
    )
    .bind(project_id)
    .fetch_optional(&mut *tx)
    .await?;
    tx.commit().await?;
    let (code, design_revision, updated_at) = match row {
        Some((code, revision, at)) => (code, Some(revision), Some(at)),
        None => (json!({}), None, None),
    };
    Ok(Json(Stored {
        project_id,
        code,
        design_revision,
        updated_at,
    })
    .into_response())
}

pub async fn put(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    headers: HeaderMap,
    RawJson(text): RawJson,
) -> ApiResult<StatusCode> {
    if text.len() > MAX_BYTES {
        return Err(payload_too_large());
    }
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let expected = if_match(&headers)?.ok_or_else(|| {
        ApiError::new(
            StatusCode::PRECONDITION_REQUIRED,
            "revision_required",
            "indiquez dans If-Match la révision du design avec laquelle ce code va",
        )
    })?;
    let mut code = check(&text)?;
    code.retain(|_, files| !files.is_empty());

    // Le design ne bouge pas pendant qu'on range le code qui va avec.
    let current: Option<i64> =
        sqlx::query_scalar("SELECT revision FROM designs WHERE project_id = $1 FOR UPDATE")
            .bind(project_id)
            .fetch_optional(&mut *tx)
            .await?;
    if current != Some(expected) {
        return Err(stale(current));
    }
    let files: usize = code.values().map(BTreeMap::len).sum();
    if code.is_empty() {
        sqlx::query("DELETE FROM project_code WHERE project_id = $1")
            .bind(project_id)
            .execute(&mut *tx)
            .await?;
    } else {
        let value =
            serde_json::to_value(&code).map_err(|_| ApiError::bad_request("code illisible"))?;
        sqlx::query(
            "INSERT INTO project_code (project_id, code, design_revision, updated_by)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (project_id) DO UPDATE
                SET code = EXCLUDED.code,
                    design_revision = EXCLUDED.design_revision,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = now()",
        )
        .bind(project_id)
        .bind(&value)
        .bind(expected)
        .bind(user.user_id)
        .execute(&mut *tx)
        .await?;
    }
    let org = project_org(&mut tx, project_id).await?;
    let entry = Entry::new(Action::ProjectCodeSaved)
        .org(org)
        .target("project", project_id)
        .details(json!({ "design_revision": expected, "files": files }));
    audit::record(&mut tx, &user, entry).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
