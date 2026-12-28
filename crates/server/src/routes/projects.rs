//! Projets : un projet appartient à une équipe et porte un design.

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::PgConnection;
use uuid::Uuid;

use super::access::{org_role, project_role, Need};
use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{self, clean_name, Path, Query};
use crate::AppState;

#[derive(Serialize, sqlx::FromRow)]
pub struct Project {
    pub id: Uuid,
    pub org_id: Uuid,
    pub name: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    /// Révision du design courant, absente si le projet n'a pas encore de design.
    pub design_revision: Option<i64>,
    /// Rôle de la personne qui demande, dans l'équipe du projet.
    pub role: String,
}

const SELECT_PROJECT: &str = "SELECT p.id, p.org_id, p.name, p.created_at, p.updated_at,
        d.revision AS design_revision, wm_org_role(p.org_id) AS role
   FROM projects p
   LEFT JOIN designs d ON d.project_id = p.id";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListParams {
    /// Entre 1 et 100 (50 par défaut).
    pub limit: Option<i64>,
    /// Id du dernier projet de la page précédente.
    pub after: Option<Uuid>,
}

#[derive(Serialize)]
pub struct Page<T> {
    pub items: Vec<T>,
    /// À passer dans `after` pour la page suivante ; absent à la fin.
    pub next: Option<Uuid>,
}

pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
    Query(params): Query<ListParams>,
) -> ApiResult<Json<Page<Project>>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Read).await?;
    let limit = params.limit.unwrap_or(50);
    if !(1..=100).contains(&limit) {
        return Err(ApiError::bad_request("limit : entre 1 et 100"));
    }
    // Pagination par clé (et non par décalage) : rapide même loin dans la
    // liste, et stable quand des projets sont ajoutés pendant la lecture.
    let items: Vec<Project> = sqlx::query_as(&format!(
        "{SELECT_PROJECT}
          WHERE p.org_id = $1
            AND ($2::uuid IS NULL OR (p.created_at, p.id) <
                 (SELECT created_at, id FROM projects WHERE id = $2 AND org_id = $1))
          ORDER BY p.created_at DESC, p.id DESC
          LIMIT $3"
    ))
    .bind(org_id)
    .bind(params.after)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    let next = (items.len() as i64 == limit)
        .then(|| items.last().map(|p| p.id))
        .flatten();
    Ok(Json(Page { items, next }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateProject {
    pub name: String,
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
    extract::Json(body): extract::Json<CreateProject>,
) -> ApiResult<(StatusCode, Json<Project>)> {
    let name = clean_name(&body.name, "nom du projet")?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let project = insert(&mut tx, &state, &user, org_id, &name).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(project)))
}

/// Crée un projet dans la transaction donnée. `name` est déjà nettoyé.
/// Partagé par l'API et par l'outil MCP `create_project`.
pub(crate) async fn insert(
    tx: &mut PgConnection,
    state: &AppState,
    user: &AuthUser,
    org_id: Uuid,
    name: &str,
) -> ApiResult<Project> {
    org_role(tx, user.user_id, org_id, Need::Write).await?;
    // Verrou sur l'équipe : le quota tient même avec des créations simultanées.
    sqlx::query("SELECT wm_lock_org($1)")
        .bind(org_id)
        .execute(&mut *tx)
        .await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM projects WHERE org_id = $1")
        .bind(org_id)
        .fetch_one(&mut *tx)
        .await?;
    if count >= state.config.max_projects_per_org {
        return Err(ApiError::conflict(
            "quota_exceeded",
            format!(
                "au plus {} projets par équipe",
                state.config.max_projects_per_org
            ),
        ));
    }
    let project: Project = sqlx::query_as(
        "INSERT INTO projects (org_id, name, created_by) VALUES ($1, $2, $3)
         RETURNING id, org_id, name, created_at, updated_at, NULL::bigint AS design_revision,
                   wm_org_role(org_id) AS role",
    )
    .bind(org_id)
    .bind(name)
    .bind(user.user_id)
    .fetch_one(&mut *tx)
    .await?;
    audit::record(
        tx,
        user,
        Entry::new(Action::ProjectCreated)
            .org(org_id)
            .target("project", project.id)
            .details(serde_json::json!({ "name": name })),
    )
    .await?;
    Ok(project)
}

pub async fn get(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<Json<Project>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Read).await?;
    let project: Project = sqlx::query_as(&format!("{SELECT_PROJECT} WHERE p.id = $1"))
        .bind(project_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| ApiError::not_found("projet introuvable"))?;
    tx.commit().await?;
    Ok(Json(project))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RenameProject {
    pub name: String,
}

pub async fn rename(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    extract::Json(body): extract::Json<RenameProject>,
) -> ApiResult<Json<Project>> {
    let name = clean_name(&body.name, "nom du projet")?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Write).await?;
    let (org_id, old): (Uuid, String) = sqlx::query_as(
        "UPDATE projects p SET name = $2, updated_at = now()
           FROM projects old
          WHERE p.id = $1 AND old.id = p.id
         RETURNING p.org_id, old.name",
    )
    .bind(project_id)
    .bind(&name)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::not_found("projet introuvable"))?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::ProjectRenamed)
            .org(org_id)
            .target("project", project_id)
            .details(serde_json::json!({ "from": old, "to": name })),
    )
    .await?;
    tx.commit().await?;
    get(State(state), user, Path(project_id)).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MoveProject {
    /// L'équipe d'arrivée ; absente : une nouvelle équipe, au nom du projet.
    pub org_id: Option<Uuid>,
}

/// Déplace le projet dans une autre équipe : c'est ainsi qu'on partage un
/// seul projet. Il faut être propriétaire des deux équipes.
pub async fn move_to(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
    extract::Json(body): extract::Json<MoveProject>,
) -> ApiResult<Json<Project>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Admin).await?;
    let org_id = match body.org_id {
        Some(id) => {
            org_role(&mut tx, user.user_id, id, Need::Admin).await?;
            id
        }
        None => {
            let name: String = sqlx::query_scalar("SELECT name FROM projects WHERE id = $1")
                .bind(project_id)
                .fetch_one(&mut *tx)
                .await?;
            super::orgs::insert(&mut tx, &user, &name).await?
        }
    };
    let (status, from, name): (String, Option<Uuid>, Option<String>) =
        sqlx::query_as("SELECT status, from_org, name FROM wm_move_project($1, $2, $3)")
            .bind(project_id)
            .bind(org_id)
            .bind(state.config.max_projects_per_org)
            .fetch_one(&mut *tx)
            .await?;
    match (status.as_str(), from) {
        ("moved", Some(from)) => {
            // Une ligne dans chaque journal ; aucun ne nomme l'autre équipe.
            for (org, way) in [(from, "out"), (org_id, "in")] {
                audit::record(
                    &mut tx,
                    &user,
                    Entry::new(Action::ProjectMoved)
                        .org(org)
                        .target("project", project_id)
                        .details(serde_json::json!({ "name": name, "way": way })),
                )
                .await?;
            }
        }
        ("same", _) => {}
        ("full", _) => {
            return Err(ApiError::conflict(
                "quota_exceeded",
                format!(
                    "au plus {} projets par équipe",
                    state.config.max_projects_per_org
                ),
            ))
        }
        // Droits retirés entre la vérification et le déplacement.
        ("forbidden", _) => return Err(ApiError::forbidden("réservé aux propriétaires")),
        _ => return Err(ApiError::not_found("projet introuvable")),
    }
    tx.commit().await?;
    get(State(state), user, Path(project_id)).await
}

/// Supprime le projet, son design et tout son historique. Réservé au
/// propriétaire de l'équipe.
pub async fn delete(
    State(state): State<AppState>,
    user: AuthUser,
    Path(project_id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    project_role(&mut tx, user.user_id, project_id, Need::Admin).await?;
    let (org_id, name): (Uuid, String) =
        sqlx::query_as("DELETE FROM projects WHERE id = $1 RETURNING org_id, name")
            .bind(project_id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| ApiError::not_found("projet introuvable"))?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::ProjectDeleted)
            .org(org_id)
            .target("project", project_id)
            .details(serde_json::json!({ "name": name })),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
