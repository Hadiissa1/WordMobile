//! Profil du vrai projet (étape 6) : lecture, enregistrement, retrait.
//!
//! Partagé par l'API (`/v1/projects/{id}/project-profile`) et par l'outil
//! MCP `push_project_profile`. Le profil est vérifié par
//! `wordmobile_profiles::parse_project_value` avant d'approcher la base ;
//! chaque envoi et chaque retrait sont inscrits au journal d'audit.

use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::{json, Value};
use sqlx::PgConnection;
use uuid::Uuid;
use wordmobile_profiles::ProjectProfile;

use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::team_targets;

/// Problèmes rendus au plus dans un refus.
const MAX_PROBLEMS: usize = 20;

/// Un profil enregistré.
#[derive(Debug, Serialize)]
pub struct Stored {
    pub project_id: Uuid,
    pub revision: i64,
    pub target: String,
    /// La techno a-t-elle un profil de cible, dans le catalogue ou dans l'équipe ?
    pub target_supported: bool,
    pub updated_by: Option<Uuid>,
    pub updated_at: DateTime<Utc>,
    pub profile: ProjectProfile,
}

/// Vérifie un profil reçu. Refus : 422 avec la liste des problèmes.
pub fn check(value: Value) -> Result<ProjectProfile, ApiError> {
    wordmobile_profiles::parse_project_value(value).map_err(refused)
}

/// Lit et vérifie un profil reçu en texte (API) : même règles que [`check`].
pub fn check_text(text: &str) -> Result<ProjectProfile, ApiError> {
    wordmobile_profiles::parse_project(text).map_err(refused)
}

fn refused(problems: Vec<String>) -> ApiError {
    let total = problems.len();
    let mut shown: Vec<String> = problems.into_iter().take(MAX_PROBLEMS).collect();
    if total > MAX_PROBLEMS {
        shown.push(format!("… et {} autres problèmes", total - MAX_PROBLEMS));
    }
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "invalid_project_profile",
        format!("profil de projet refusé : {}", shown.join(" ; ")),
    )
}

/// Le profil d'un projet, s'il y en a un. Les droits de lecture sont
/// vérifiés par l'appelant (et par la base, RLS).
#[derive(sqlx::FromRow)]
struct Row {
    revision: i64,
    target: String,
    updated_by: Option<Uuid>,
    updated_at: DateTime<Utc>,
    profile: Value,
}

pub async fn load(db: &mut PgConnection, project: Uuid) -> Result<Option<Stored>, ApiError> {
    let row: Option<Row> = sqlx::query_as(
        "SELECT revision, target, updated_by, updated_at, profile
           FROM project_profiles WHERE project_id = $1",
    )
    .bind(project)
    .fetch_optional(&mut *db)
    .await?;
    let Some(Row {
        revision,
        target,
        updated_by,
        updated_at,
        profile: value,
    }) = row
    else {
        return Ok(None);
    };
    // Vérifié à l'écriture ; s'il ne se lit plus (version plus ancienne du
    // format), on le dit plutôt que d'inventer.
    let profile: ProjectProfile = serde_json::from_value(value).map_err(|e| {
        tracing::warn!(project = %project, error = %e, "profil de projet illisible");
        ApiError::new(
            StatusCode::CONFLICT,
            "unreadable_project_profile",
            "le profil de ce projet n'est plus lisible : renvoyez-le depuis Claude Code",
        )
    })?;
    let org = project_org(db, project).await?;
    let supported = team_targets::resolve(db, org, &target).await?.is_some();
    Ok(Some(Stored {
        project_id: project,
        revision,
        target_supported: supported,
        target,
        updated_by,
        updated_at,
        profile,
    }))
}

/// Enregistre (ou remplace) le profil. L'appelant a vérifié le rôle
/// d'éditeur ; la base le revérifie (RLS).
pub async fn save(
    db: &mut PgConnection,
    user: &AuthUser,
    project: Uuid,
    org: Uuid,
    profile: &ProjectProfile,
    via_mcp: bool,
) -> Result<Stored, ApiError> {
    let value = serde_json::to_value(profile)
        .map_err(|_| ApiError::bad_request("profil de projet illisible"))?;
    let (revision, updated_at): (i64, DateTime<Utc>) = sqlx::query_as(
        "INSERT INTO project_profiles (project_id, target, profile, updated_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (project_id) DO UPDATE
            SET target = EXCLUDED.target,
                profile = EXCLUDED.profile,
                revision = project_profiles.revision + 1,
                updated_by = EXCLUDED.updated_by,
                updated_at = now()
         RETURNING revision, updated_at",
    )
    .bind(project)
    .bind(&profile.target)
    .bind(&value)
    .bind(user.user_id)
    .fetch_one(&mut *db)
    .await?;
    audit::record(
        db,
        user,
        Entry::new(Action::ProjectProfilePushed)
            .org(org)
            .target("project", project)
            .details(json!({
                "target": profile.target,
                "revision": revision,
                "components": profile.components.len(),
                "via": if via_mcp { "mcp" } else { "api" },
            })),
    )
    .await?;
    let supported = team_targets::resolve(db, org, &profile.target)
        .await?
        .is_some();
    Ok(Stored {
        project_id: project,
        revision,
        target_supported: supported,
        target: profile.target.clone(),
        updated_by: Some(user.user_id),
        updated_at,
        profile: profile.clone(),
    })
}

/// Retire le profil. Renvoie `false` s'il n'y en avait pas.
pub async fn delete(
    db: &mut PgConnection,
    user: &AuthUser,
    project: Uuid,
    org: Uuid,
) -> Result<bool, ApiError> {
    let done = sqlx::query("DELETE FROM project_profiles WHERE project_id = $1")
        .bind(project)
        .execute(&mut *db)
        .await?
        .rows_affected()
        > 0;
    if done {
        audit::record(
            db,
            user,
            Entry::new(Action::ProjectProfileDeleted)
                .org(org)
                .target("project", project),
        )
        .await?;
    }
    Ok(done)
}

/// L'équipe d'un projet (le projet est déjà vérifié comme visible).
pub async fn project_org(db: &mut PgConnection, project: Uuid) -> Result<Uuid, ApiError> {
    sqlx::query_scalar("SELECT org_id FROM projects WHERE id = $1")
        .bind(project)
        .fetch_optional(db)
        .await?
        .ok_or_else(|| ApiError::not_found("projet introuvable"))
}
