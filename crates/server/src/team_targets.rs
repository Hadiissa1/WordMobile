//! Profils de cible d'une équipe (étape 21) : une techno absente du
//! catalogue, décrite par l'équipe elle-même.
//!
//! Le profil est vérifié par `wordmobile_profiles::parse` (mêmes règles que
//! ceux du catalogue) avant d'approcher la base. Celui de l'équipe passe
//! avant celui du catalogue : une équipe ne peut pas reprendre un id du
//! catalogue, mais le catalogue peut recevoir plus tard un id qu'elle a déjà
//! choisi, et son guide ne doit pas changer sous ses pieds.

use std::borrow::Cow;

use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::{json, Value};
use sqlx::PgConnection;
use uuid::Uuid;
use wordmobile_profiles::TargetProfile;

use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::error::ApiError;

/// Profils au plus par équipe.
pub const MAX_PER_TEAM: i64 = 20;
/// Problèmes rendus au plus dans un refus.
const MAX_PROBLEMS: usize = 20;

/// Un profil enregistré, tel que l'API le rend.
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Stored {
    pub org_id: Uuid,
    pub target: String,
    pub revision: i64,
    pub updated_by: Option<Uuid>,
    pub updated_at: DateTime<Utc>,
    pub profile: Value,
}

/// Le profil à suivre pour une techno.
pub struct Guide {
    pub profile: Cow<'static, TargetProfile>,
    /// Écrit par l'équipe, pas fourni par WordMobile.
    pub team: bool,
}

/// Lit et vérifie un profil reçu en texte. Refus : 422 avec les problèmes.
pub fn check_text(text: &str) -> Result<TargetProfile, ApiError> {
    wordmobile_profiles::parse(text).map_err(|problems| {
        let total = problems.len();
        let mut shown: Vec<String> = problems.into_iter().take(MAX_PROBLEMS).collect();
        if total > MAX_PROBLEMS {
            shown.push(format!("… et {} autres problèmes", total - MAX_PROBLEMS));
        }
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_target_profile",
            format!("profil de cible refusé : {}", shown.join(" ; ")),
        )
    })
}

const COLUMNS: &str = "org_id, target, revision, updated_by, updated_at, profile";

/// Les profils d'une équipe. L'appelant a vérifié le droit de lecture.
pub async fn list(db: &mut PgConnection, org: Uuid) -> Result<Vec<Stored>, ApiError> {
    Ok(sqlx::query_as(&format!(
        "SELECT {COLUMNS} FROM team_targets WHERE org_id = $1 ORDER BY target"
    ))
    .bind(org)
    .fetch_all(db)
    .await?)
}

/// Un profil enregistré, relu. Il a été vérifié à l'écriture ; s'il ne passe
/// plus (format plus récent), il est ignoré plutôt que servi à moitié.
fn readable(target: &str, value: Value) -> Option<TargetProfile> {
    let profile: Option<TargetProfile> = serde_json::from_value(value).ok();
    let profile = profile.filter(|p| wordmobile_profiles::check(p).is_empty());
    if profile.is_none() {
        tracing::warn!(target_id = %target, "profil de cible d'équipe illisible, ignoré");
    }
    profile
}

/// Les profils lisibles de toutes les équipes de la personne, avec le nom de
/// l'équipe (la base ne rend que les siennes).
pub async fn visible(
    db: &mut PgConnection,
) -> Result<Vec<(Uuid, String, TargetProfile)>, ApiError> {
    let rows: Vec<(Uuid, String, String, Value)> = sqlx::query_as(
        "SELECT t.org_id, o.name, t.target, t.profile
           FROM team_targets t JOIN organizations o ON o.id = t.org_id
          ORDER BY o.name, o.id, t.target LIMIT 200",
    )
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|(org, name, id, value)| Some((org, name, readable(&id, value)?)))
        .collect())
}

/// Le profil à suivre pour une techno, dans une équipe : le sien, sinon celui
/// du catalogue.
pub async fn resolve(
    db: &mut PgConnection,
    org: Uuid,
    target: &str,
) -> Result<Option<Guide>, ApiError> {
    let own: Option<Value> =
        sqlx::query_scalar("SELECT profile FROM team_targets WHERE org_id = $1 AND target = $2")
            .bind(org)
            .bind(target)
            .fetch_optional(db)
            .await?;
    if let Some(profile) = own.and_then(|v| readable(target, v)) {
        return Ok(Some(Guide {
            profile: Cow::Owned(profile),
            team: true,
        }));
    }
    Ok(wordmobile_profiles::find(target).map(|p| Guide {
        profile: Cow::Borrowed(p),
        team: false,
    }))
}

/// Les ids des technos qui ont un profil dans cette équipe : le catalogue,
/// puis les siennes.
pub async fn ids(db: &mut PgConnection, org: Uuid) -> Result<Vec<String>, ApiError> {
    let own: Vec<String> =
        sqlx::query_scalar("SELECT target FROM team_targets WHERE org_id = $1 ORDER BY target")
            .bind(org)
            .fetch_all(db)
            .await?;
    let mut ids: Vec<String> = wordmobile_profiles::builtin()
        .iter()
        .map(|p| p.id.clone())
        .collect();
    ids.extend(
        own.into_iter()
            .filter(|t| wordmobile_profiles::find(t).is_none()),
    );
    Ok(ids)
}

/// Ajoute ou remplace un profil. L'appelant a vérifié le rôle de
/// propriétaire ; la base le revérifie (RLS).
pub async fn save(
    db: &mut PgConnection,
    user: &AuthUser,
    org: Uuid,
    profile: &TargetProfile,
) -> Result<Stored, ApiError> {
    if wordmobile_profiles::find(&profile.id).is_some() {
        return Err(ApiError::conflict(
            "target_in_catalog",
            format!(
                "« {} » est déjà dans le catalogue de WordMobile : choisissez un autre id, par exemple « {}-equipe »",
                profile.id, profile.id
            ),
        ));
    }
    // Verrou sur l'équipe : deux ajouts simultanés ne dépassent pas la limite.
    sqlx::query("SELECT 1 FROM organizations WHERE id = $1 FOR UPDATE")
        .bind(org)
        .execute(&mut *db)
        .await?;
    let others: i64 =
        sqlx::query_scalar("SELECT count(*) FROM team_targets WHERE org_id = $1 AND target <> $2")
            .bind(org)
            .bind(&profile.id)
            .fetch_one(&mut *db)
            .await?;
    if others >= MAX_PER_TEAM {
        return Err(ApiError::conflict(
            "quota_exceeded",
            format!("au plus {MAX_PER_TEAM} guides par équipe"),
        ));
    }
    let value = serde_json::to_value(profile)
        .map_err(|_| ApiError::bad_request("profil de cible illisible"))?;
    let stored: Stored = sqlx::query_as(&format!(
        "INSERT INTO team_targets (org_id, target, profile, updated_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (org_id, target) DO UPDATE
            SET profile = EXCLUDED.profile,
                revision = team_targets.revision + 1,
                updated_by = EXCLUDED.updated_by,
                updated_at = now()
         RETURNING {COLUMNS}"
    ))
    .bind(org)
    .bind(&profile.id)
    .bind(&value)
    .bind(user.user_id)
    .fetch_one(&mut *db)
    .await?;
    audit::record(
        db,
        user,
        Entry::new(Action::TeamTargetSaved)
            .org(org)
            .target("org", org)
            .details(json!({
                "target": profile.id,
                "version": profile.version,
                "revision": stored.revision,
            })),
    )
    .await?;
    Ok(stored)
}

/// Retire un profil. Renvoie `false` s'il n'y en avait pas.
pub async fn delete(
    db: &mut PgConnection,
    user: &AuthUser,
    org: Uuid,
    target: &str,
) -> Result<bool, ApiError> {
    let done = sqlx::query("DELETE FROM team_targets WHERE org_id = $1 AND target = $2")
        .bind(org)
        .bind(target)
        .execute(&mut *db)
        .await?
        .rows_affected()
        > 0;
    if done {
        audit::record(
            db,
            user,
            Entry::new(Action::TeamTargetDeleted)
                .org(org)
                .target("org", org)
                .details(json!({ "target": target })),
        )
        .await?;
    }
    Ok(done)
}
