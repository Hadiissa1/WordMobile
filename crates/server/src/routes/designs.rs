//! Le design d'un projet, son historique, et la validation seule.
//!
//! Écriture avec **contrôle de concurrence optimiste** : chaque écriture
//! cite la révision qu'elle remplace (`If-Match: "3"`). Si quelqu'un a
//! enregistré entre-temps, la réponse est 412 avec la révision actuelle, et
//! rien n'est écrasé. Une requête envoyée deux fois ne crée donc jamais deux
//! révisions.

use axum::extract::State;
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json as AxumJson;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::PgConnection;
use uuid::Uuid;
use wordmobile_validator::Report;

use super::access::{project_role, Need};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{clean_name, Json, Path, Query, RawJson};
use crate::validation;
use crate::AppState;

#[derive(Serialize, sqlx::FromRow)]
pub struct DesignOut {
    pub project_id: Uuid,
    pub revision: i64,
    pub schema_version: String,
    pub size_bytes: i32,
    pub updated_by: Option<Uuid>,
    pub updated_at: DateTime<Utc>,
    /// Absent si l'appelant a déjà cette révision.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub document: Option<Value>,
}

#[derive(Deserialize)]
pub struct Known {
    /// Révision que l'éditeur montre déjà : rien à renvoyer si c'est la dernière.
    known: Option<i64>,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Saved {
    #[serde(skip)]
    pub id: Uuid,
    pub project_id: Uuid,
    pub revision: i64,
    pub schema_version: String,
    pub size_bytes: i32,
    pub updated_at: DateTime<Utc>,
}

fn etag(revision: i64) -> HeaderValue {
    HeaderValue::from_str(&format!("\"{revision}\"")).expect("un nombre est un en-tête valide")
}

pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    Query(q): Query<Known>,
) -> ApiResult<Response> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let design: DesignOut = sqlx::query_as(
        "SELECT project_id, revision, schema_version, size_bytes, updated_by, updated_at,
                CASE WHEN revision IS DISTINCT FROM $2 THEN document END AS document
           FROM designs WHERE project_id = $1",
    )
    .bind(project_id)
    .bind(q.known)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| {
        ApiError::new(
            StatusCode::NOT_FOUND,
            "no_design",
            "ce projet n'a pas encore de design",
        )
    })?;
    tx.commit().await?;
    let tag = etag(design.revision);
    Ok(([(header::ETAG, tag)], AxumJson(design)).into_response())
}

/// Lit `If-Match`. Accepte `"3"`, `W/"3"` ou `3`.
pub(super) fn if_match(headers: &HeaderMap) -> Result<Option<i64>, ApiError> {
    let Some(v) = headers.get(header::IF_MATCH) else {
        return Ok(None);
    };
    v.to_str()
        .ok()
        .map(|s| s.trim().trim_start_matches("W/").trim_matches('"'))
        .and_then(|s| s.parse::<i64>().ok())
        .filter(|n| *n >= 1)
        .map(Some)
        .ok_or_else(|| ApiError::bad_request("If-Match : révision attendue, par exemple \"3\""))
}

pub(super) fn stale(current: Option<i64>) -> ApiError {
    let mut e = ApiError::new(
        StatusCode::PRECONDITION_FAILED,
        "revision_conflict",
        "le design a changé depuis votre lecture : relisez-le puis réessayez",
    );
    e.current_revision = current;
    e
}

pub async fn put(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    headers: HeaderMap,
    RawJson(text): RawJson,
) -> ApiResult<Response> {
    // Droits vérifiés avant le travail de validation, dans une transaction
    // courte (la validation peut prendre du temps : on ne garde rien ouvert).
    {
        let mut tx = begin_as(&state.db, user.user_id).await?;
        project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
        tx.commit().await?;
    }
    let expected = if_match(&headers)?;
    let size = i32::try_from(text.len()).map_err(|_| crate::extract::payload_too_large())?;

    // Tout design passe par le validateur F1 avant d'approcher la base.
    let document = validation::validate(text)
        .await?
        .map_err(ApiError::invalid_design)?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let (created, saved) = store(
        &mut tx,
        &user,
        project_id,
        &document,
        size,
        expected,
        state.config.keep_versions,
    )
    .await?;
    tx.commit().await?;

    let status = if created {
        StatusCode::CREATED
    } else {
        StatusCode::OK
    };
    let tag = etag(saved.revision);
    Ok((status, [(header::ETAG, tag)], AxumJson(saved)).into_response())
}

/// Écrit un design **déjà validé** et sa version, si la révision attendue est
/// toujours la bonne. Partagé par l'API et par les outils MCP. Rend vrai pour
/// une première écriture.
pub(crate) async fn store(
    tx: &mut PgConnection,
    user: &AuthUser,
    project_id: Uuid,
    document: &Value,
    size: i32,
    expected: Option<i64>,
    keep_versions: i64,
) -> ApiResult<(bool, Saved)> {
    let schema_version = document
        .get("version")
        .and_then(Value::as_str)
        .unwrap_or_default();
    // Revérifié dans la transaction d'écriture : un rôle retiré entre-temps
    // ne laisse rien passer.
    project_role(&mut *tx, user.user_id, project_id, Need::Write).await?;
    let current: Option<(Uuid, i64)> =
        sqlx::query_as("SELECT id, revision FROM designs WHERE project_id = $1 FOR UPDATE")
            .bind(project_id)
            .fetch_optional(&mut *tx)
            .await?;

    let (created, saved) = match (current, expected) {
        (None, Some(_)) => return Err(stale(None)),
        (Some((_, rev)), None) => {
            let mut e = ApiError::new(
                StatusCode::PRECONDITION_REQUIRED,
                "revision_required",
                "ce projet a déjà un design : indiquez la révision remplacée dans If-Match",
            );
            e.current_revision = Some(rev);
            return Err(e);
        }
        (Some((_, rev)), Some(exp)) if rev != exp => return Err(stale(Some(rev))),
        (None, None) => {
            let row: Result<Saved, _> = sqlx::query_as(
                "INSERT INTO designs (project_id, document, schema_version, revision, size_bytes, updated_by)
                 VALUES ($1, $2, $3, 1, $4, $5)
                 RETURNING id, project_id, revision, schema_version, size_bytes, updated_at",
            )
            .bind(project_id)
            .bind(document)
            .bind(schema_version)
            .bind(size)
            .bind(user.user_id)
            .fetch_one(&mut *tx)
            .await;
            match row {
                Ok(saved) => (true, saved),
                // Deux premières écritures simultanées : la seconde perd.
                Err(sqlx::Error::Database(db)) if db.is_unique_violation() => {
                    return Err(stale(None))
                }
                Err(e) => return Err(e.into()),
            }
        }
        (Some((id, _)), Some(exp)) => {
            let saved: Saved = sqlx::query_as(
                "UPDATE designs
                    SET document = $2, schema_version = $3, revision = revision + 1,
                        size_bytes = $4, updated_by = $5, updated_at = now()
                  WHERE id = $1 AND revision = $6
                  RETURNING id, project_id, revision, schema_version, size_bytes, updated_at",
            )
            .bind(id)
            .bind(document)
            .bind(schema_version)
            .bind(size)
            .bind(user.user_id)
            .bind(exp)
            .fetch_one(&mut *tx)
            .await?;
            (false, saved)
        }
    };

    sqlx::query(
        "INSERT INTO design_versions (design_id, revision, document, schema_version, size_bytes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(saved.id)
    .bind(saved.revision)
    .bind(document)
    .bind(schema_version)
    .bind(size)
    .bind(user.user_id)
    .execute(&mut *tx)
    .await?;
    // On ne garde que les N dernières révisions, et celles qui ont un nom.
    sqlx::query(
        "DELETE FROM design_versions
          WHERE design_id = $1 AND revision <= $2 AND label IS NULL",
    )
    .bind(saved.id)
    .bind(saved.revision - keep_versions)
    .execute(&mut *tx)
    .await?;
    sqlx::query("UPDATE projects SET updated_at = now() WHERE id = $1")
        .bind(project_id)
        .execute(&mut *tx)
        .await?;
    Ok((created, saved))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct VersionParams {
    /// Entre 1 et 100 (20 par défaut).
    pub limit: Option<i64>,
    /// Ne renvoyer que les révisions plus anciennes que celle-ci.
    pub before: Option<i64>,
    /// `true` : seulement les versions nommées.
    pub named: Option<bool>,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct VersionMeta {
    pub revision: i64,
    pub schema_version: String,
    pub size_bytes: i32,
    pub created_by: Option<Uuid>,
    /// Nom de l'auteur, s'il est encore visible (membre d'une même équipe).
    pub author: Option<String>,
    pub created_at: DateTime<Utc>,
    /// Nom donné à cette version (étape 8) ; elle n'est alors jamais élaguée.
    pub label: Option<String>,
}

pub async fn list_versions(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    Query(params): Query<VersionParams>,
) -> ApiResult<AxumJson<Vec<VersionMeta>>> {
    let limit = params.limit.unwrap_or(20);
    if !(1..=100).contains(&limit) {
        return Err(ApiError::bad_request("limit : entre 1 et 100"));
    }
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let versions: Vec<VersionMeta> = sqlx::query_as(
        "SELECT v.revision, v.schema_version, v.size_bytes, v.created_by,
                u.display_name AS author, v.created_at, v.label
           FROM design_versions v
           JOIN designs d ON d.id = v.design_id
           LEFT JOIN users u ON u.id = v.created_by
          WHERE d.project_id = $1
            AND ($2::bigint IS NULL OR v.revision < $2)
            AND (NOT $4 OR v.label IS NOT NULL)
          ORDER BY v.revision DESC
          LIMIT $3",
    )
    .bind(project_id)
    .bind(params.before)
    .bind(limit)
    .bind(params.named.unwrap_or(false))
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(AxumJson(versions))
}

#[derive(Serialize, sqlx::FromRow)]
pub struct VersionOut {
    pub revision: i64,
    pub schema_version: String,
    pub size_bytes: i32,
    pub created_by: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub label: Option<String>,
    pub document: Value,
}

pub async fn get_version(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, revision)): Path<(Uuid, i64)>,
) -> ApiResult<AxumJson<VersionOut>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let version: VersionOut = sqlx::query_as(
        "SELECT v.revision, v.schema_version, v.size_bytes, v.created_by, v.created_at,
                v.label, v.document
           FROM design_versions v
           JOIN designs d ON d.id = v.design_id
          WHERE d.project_id = $1 AND v.revision = $2",
    )
    .bind(project_id)
    .bind(revision)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::not_found("révision introuvable"))?;
    tx.commit().await?;
    Ok(AxumJson(version))
}

/// Versions nommées gardées au plus par projet.
pub const MAX_NAMED_VERSIONS: i64 = 50;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Label {
    /// `null` (ou absent) retire le nom : la version redevient ordinaire.
    pub label: Option<String>,
}

/// Nomme une version (ou retire son nom). Une version nommée échappe à
/// l'élagage des anciennes révisions.
pub async fn label_version(
    State(state): State<AppState>,
    user: AuthUser,
    Path((project_id, revision)): Path<(Uuid, i64)>,
    Json(body): Json<Label>,
) -> ApiResult<StatusCode> {
    let label = body
        .label
        .as_deref()
        .map(|l| clean_name(l, "label"))
        .transpose()?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    // Même verrou que l'enregistrement : la borne tient, et la version ne
    // peut pas être élaguée pendant qu'on la nomme.
    let design: Uuid =
        sqlx::query_scalar("SELECT id FROM designs WHERE project_id = $1 FOR UPDATE")
            .bind(project_id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| ApiError::not_found("révision introuvable"))?;
    if label.is_some() {
        let named: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM design_versions
              WHERE design_id = $1 AND label IS NOT NULL AND revision <> $2",
        )
        .bind(design)
        .bind(revision)
        .fetch_one(&mut *tx)
        .await?;
        if named >= MAX_NAMED_VERSIONS {
            return Err(ApiError::conflict(
                "too_many_named_versions",
                format!(
                    "{MAX_NAMED_VERSIONS} versions nommées au plus : retirez d'abord un ancien nom"
                ),
            ));
        }
    }
    let done =
        sqlx::query("UPDATE design_versions SET label = $3 WHERE design_id = $1 AND revision = $2")
            .bind(design)
            .bind(revision)
            .bind(&label)
            .execute(&mut *tx)
            .await?
            .rows_affected()
            > 0;
    if !done {
        return Err(ApiError::not_found("révision introuvable"));
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Valide un design sans l'enregistrer. Répond toujours 200 avec le
/// rapport du validateur (`ok` et `issues`).
pub async fn validate(_user: AuthUser, RawJson(text): RawJson) -> ApiResult<AxumJson<Report>> {
    let issues = match validation::validate(text).await? {
        Ok(_) => Vec::new(),
        Err(issues) => issues,
    };
    Ok(AxumJson(Report {
        ok: issues.is_empty(),
        issues,
    }))
}
