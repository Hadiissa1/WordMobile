//! Exemples de données réelles du projet (étape 19) : lecture,
//! enregistrement, retrait. Partagé par l'API et par l'outil MCP
//! `push_sample_data`.
//!
//! Les valeurs peuvent être privées : ni les journaux ni l'audit n'en citent,
//! seulement les noms des jeux et leur nombre d'exemples.

use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::{json, Value};
use sqlx::PgConnection;
use uuid::Uuid;
use wordmobile_profiles::SampleData;

use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::error::ApiError;

/// Problèmes rendus au plus dans un refus.
const MAX_PROBLEMS: usize = 20;

#[derive(Debug, Serialize)]
pub struct Stored {
    pub project_id: Uuid,
    pub revision: i64,
    pub updated_at: DateTime<Utc>,
    pub data: SampleData,
}

/// Vérifie des données reçues. Refus : 422 avec la liste des problèmes.
pub fn check(value: Value) -> Result<SampleData, ApiError> {
    wordmobile_profiles::parse_sample_value(value).map_err(refused)
}

/// Comme [`check`], depuis le texte reçu par l'API.
pub fn check_text(text: &str) -> Result<SampleData, ApiError> {
    wordmobile_profiles::parse_sample(text).map_err(refused)
}

fn refused(problems: Vec<String>) -> ApiError {
    let total = problems.len();
    let mut shown: Vec<String> = problems.into_iter().take(MAX_PROBLEMS).collect();
    if total > MAX_PROBLEMS {
        shown.push(format!("… et {} autres problèmes", total - MAX_PROBLEMS));
    }
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "invalid_sample_data",
        format!("données refusées : {}", shown.join(" ; ")),
    )
}

/// Les données d'un projet, s'il y en a. Les droits de lecture sont vérifiés
/// par l'appelant (et par la base, RLS).
pub async fn load(db: &mut PgConnection, project: Uuid) -> Result<Option<Stored>, ApiError> {
    let row: Option<(i64, DateTime<Utc>, Value)> =
        sqlx::query_as("SELECT revision, updated_at, data FROM sample_data WHERE project_id = $1")
            .bind(project)
            .fetch_optional(db)
            .await?;
    let Some((revision, updated_at, value)) = row else {
        return Ok(None);
    };
    let data = serde_json::from_value(value).map_err(|_| {
        tracing::warn!(project = %project, "données d'exemple illisibles");
        ApiError::new(
            StatusCode::CONFLICT,
            "unreadable_sample_data",
            "les données de ce projet ne sont plus lisibles : renvoyez-les",
        )
    })?;
    Ok(Some(Stored {
        project_id: project,
        revision,
        updated_at,
        data,
    }))
}

/// Enregistre (ou remplace) les données. L'appelant a vérifié le rôle
/// d'éditeur ; la base le revérifie (RLS).
pub async fn save(
    db: &mut PgConnection,
    user: &AuthUser,
    project: Uuid,
    org: Uuid,
    data: SampleData,
    via_mcp: bool,
) -> Result<Stored, ApiError> {
    let value =
        serde_json::to_value(&data).map_err(|_| ApiError::bad_request("données illisibles"))?;
    let (revision, updated_at): (i64, DateTime<Utc>) = sqlx::query_as(
        "INSERT INTO sample_data (project_id, data, updated_by)
         VALUES ($1, $2, $3)
         ON CONFLICT (project_id) DO UPDATE
            SET data = EXCLUDED.data,
                revision = sample_data.revision + 1,
                updated_by = EXCLUDED.updated_by,
                updated_at = now()
         RETURNING revision, updated_at",
    )
    .bind(project)
    .bind(&value)
    .bind(user.user_id)
    .fetch_one(&mut *db)
    .await?;
    audit::record(
        db,
        user,
        Entry::new(Action::SampleDataPushed)
            .org(org)
            .target("project", project)
            .details(json!({
                "revision": revision,
                "collections": counts(&data),
                "via": if via_mcp { "mcp" } else { "api" },
            })),
    )
    .await?;
    Ok(Stored {
        project_id: project,
        revision,
        updated_at,
        data,
    })
}

/// Nom de chaque jeu et nombre d'exemples.
pub fn counts(data: &SampleData) -> Value {
    data.collections
        .iter()
        .map(|c| (c.name.clone(), json!(c.items.len())))
        .collect::<serde_json::Map<_, _>>()
        .into()
}

/// Efface les données. Renvoie `false` s'il n'y en avait pas.
pub async fn delete(
    db: &mut PgConnection,
    user: &AuthUser,
    project: Uuid,
    org: Uuid,
) -> Result<bool, ApiError> {
    let done = sqlx::query("DELETE FROM sample_data WHERE project_id = $1")
        .bind(project)
        .execute(&mut *db)
        .await?
        .rows_affected()
        > 0;
    if done {
        let entry = Entry::new(Action::SampleDataDeleted)
            .org(org)
            .target("project", project);
        audit::record(db, user, entry).await?;
    }
    Ok(done)
}
