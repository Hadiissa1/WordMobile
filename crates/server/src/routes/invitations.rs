//! Invitations : un propriétaire crée un lien secret, à usage unique et à
//! durée limitée, et le transmet à la personne invitée (le serveur n'envoie
//! pas d'e-mail). Celle-ci se connecte, puis accepte avec ce lien.
//!
//! - Le secret (`wmi_...`, 256 bits) n'est montré qu'une fois ; la base ne
//!   garde que son empreinte SHA-256.
//! - Une invitation peut être liée à une adresse e-mail : seule une personne
//!   dont le fournisseur d'identité a **vérifié** cette adresse peut l'accepter.
//! - Inconnue, expirée, révoquée ou déjà utilisée : même réponse 404, pour ne
//!   rien apprendre à qui essaie des liens au hasard.

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::access::{org_role, Need, Role};
use crate::audit::{self, Action, Entry};
use crate::auth::{generate_secret, hash_token, AuthUser};
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{self, Path};
use crate::AppState;

pub const INVITATION_PREFIX: &str = "wmi_";
const INVITATION_LEN: usize = 4 + 43;
/// Durée de validité par défaut et maximum, en jours.
pub const DEFAULT_TTL_DAYS: i64 = 7;
pub const MAX_TTL_DAYS: i64 = 30;

#[derive(Serialize, sqlx::FromRow)]
pub struct Invitation {
    pub id: Uuid,
    pub org_id: Uuid,
    pub role: String,
    pub email: Option<String>,
    /// Début du lien, pour le reconnaître (jamais le lien entier).
    pub prefix: String,
    pub created_by: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

const INVITATION_COLUMNS: &str =
    "id, org_id, role, email, prefix, created_by, created_at, expires_at";

/// Invitations en attente de l'équipe (propriétaire).
pub async fn list(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
) -> ApiResult<Json<Vec<Invitation>>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Admin).await?;
    let items: Vec<Invitation> = sqlx::query_as(&format!(
        "SELECT {INVITATION_COLUMNS} FROM invitations
          WHERE org_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL
            AND expires_at > now()
          ORDER BY created_at DESC"
    ))
    .bind(org_id)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(items))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateInvitation {
    pub role: String,
    /// Facultatif : réserve l'invitation à cette adresse.
    pub email: Option<String>,
    /// Entre 1 et 30 jours (7 par défaut).
    pub expires_in_days: Option<i64>,
}

#[derive(Serialize)]
pub struct CreatedInvitation {
    #[serde(flatten)]
    pub invitation: Invitation,
    /// Le lien secret en clair. Montré une seule fois.
    pub token: String,
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    Path(org_id): Path<Uuid>,
    extract::Json(body): extract::Json<CreateInvitation>,
) -> ApiResult<(StatusCode, Json<CreatedInvitation>)> {
    let role = Role::parse(&body.role)
        .ok_or_else(|| ApiError::bad_request("role : owner, editor ou viewer"))?;
    let days = body.expires_in_days.unwrap_or(DEFAULT_TTL_DAYS);
    if !(1..=MAX_TTL_DAYS).contains(&days) {
        return Err(ApiError::bad_request(format!(
            "expires_in_days : entre 1 et {MAX_TTL_DAYS}"
        )));
    }
    let email = match body.email.as_deref().map(str::trim) {
        None | Some("") => None,
        Some(e) => Some(clean_email(e)?),
    };

    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Admin).await?;
    // Le quota tient même avec des créations simultanées.
    sqlx::query("SELECT wm_lock_org($1)")
        .bind(org_id)
        .execute(&mut *tx)
        .await?;
    let pending: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM invitations
          WHERE org_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL
            AND expires_at > now()",
    )
    .bind(org_id)
    .fetch_one(&mut *tx)
    .await?;
    if pending >= state.config.max_pending_invitations {
        return Err(ApiError::conflict(
            "quota_exceeded",
            format!(
                "au plus {} invitations en attente : révoquez-en d'abord",
                state.config.max_pending_invitations
            ),
        ));
    }
    let secret = generate_secret(INVITATION_PREFIX);
    let invitation: Invitation = sqlx::query_as(&format!(
        "INSERT INTO invitations (org_id, role, email, token_hash, prefix, created_by, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(days => $7::int))
         RETURNING {INVITATION_COLUMNS}"
    ))
    .bind(org_id)
    .bind(role.as_str())
    .bind(&email)
    .bind(&secret.hash)
    .bind(&secret.prefix)
    .bind(user.user_id)
    .bind(days as i32)
    .fetch_one(&mut *tx)
    .await?;
    // Pas d'adresse e-mail dans le journal : seulement s'il y en a une.
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::InvitationCreated)
            .org(org_id)
            .target("invitation", invitation.id)
            .details(serde_json::json!({
                "role": role.as_str(),
                "email_restricted": email.is_some(),
                "expires_at": invitation.expires_at,
            })),
    )
    .await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        Json(CreatedInvitation {
            invitation,
            token: secret.plaintext,
        }),
    ))
}

/// Révoque une invitation en attente (propriétaire).
pub async fn revoke(
    State(state): State<AppState>,
    user: AuthUser,
    Path((org_id, invitation_id)): Path<(Uuid, Uuid)>,
) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    org_role(&mut tx, user.user_id, org_id, Need::Admin).await?;
    let done = sqlx::query(
        "UPDATE invitations SET revoked_at = now()
          WHERE id = $1 AND org_id = $2 AND revoked_at IS NULL AND accepted_at IS NULL",
    )
    .bind(invitation_id)
    .bind(org_id)
    .execute(&mut *tx)
    .await?;
    if done.rows_affected() == 0 {
        return Err(ApiError::not_found("invitation introuvable"));
    }
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::InvitationRevoked)
            .org(org_id)
            .target("invitation", invitation_id),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Accept {
    pub token: String,
}

#[derive(Serialize)]
pub struct Joined {
    pub org_id: Uuid,
    pub role: String,
}

fn invalid() -> ApiError {
    ApiError::new(
        StatusCode::NOT_FOUND,
        "invalid_invitation",
        "invitation inconnue, expirée, révoquée ou déjà utilisée",
    )
}

/// Ce que l'invitation propose.
#[derive(Serialize)]
pub struct Look {
    pub org_id: Uuid,
    pub team: String,
    pub role: String,
    /// Absent si le compte de cette personne n'existe plus.
    pub invited_by: Option<String>,
    /// Les cinq derniers projets modifiés de l'équipe.
    pub projects: Vec<String>,
    pub project_count: i64,
    pub already_member: bool,
}

#[derive(sqlx::FromRow)]
struct LookRow {
    status: String,
    org_id: Option<Uuid>,
    team: Option<String>,
    role: Option<String>,
    invited_by: Option<String>,
    projects: Option<Vec<String>>,
    project_count: Option<i64>,
}

fn token_hash(token: &str) -> Result<Vec<u8>, ApiError> {
    let token = token.trim();
    if token.len() != INVITATION_LEN || !token.starts_with(INVITATION_PREFIX) {
        return Err(invalid());
    }
    Ok(hash_token(token))
}

fn email_mismatch() -> ApiError {
    ApiError::forbidden("cette invitation est réservée à une autre adresse e-mail (vérifiée)")
        .with_code("email_mismatch")
}

/// Montre une invitation avant de l'accepter. Le lien est dans le corps de
/// la demande, pas dans l'adresse : il n'entre dans aucun journal.
pub async fn look(
    State(state): State<AppState>,
    user: AuthUser,
    extract::Json(body): extract::Json<Accept>,
) -> ApiResult<Json<Look>> {
    let hash = token_hash(&body.token)?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let row: LookRow = sqlx::query_as("SELECT * FROM wm_look_invitation($1)")
        .bind(hash)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    match (row.status.as_str(), row.org_id, row.team, row.role) {
        ("open" | "already_member", Some(org_id), Some(team), Some(role)) => Ok(Json(Look {
            org_id,
            team,
            role,
            invited_by: row.invited_by,
            projects: row.projects.unwrap_or_default(),
            project_count: row.project_count.unwrap_or(0),
            already_member: row.status == "already_member",
        })),
        ("email_mismatch", ..) => Err(email_mismatch()),
        _ => Err(invalid()),
    }
}

/// Accepte une invitation : la personne connectée rejoint l'équipe.
pub async fn accept(
    State(state): State<AppState>,
    user: AuthUser,
    extract::Json(body): extract::Json<Accept>,
) -> ApiResult<Json<Joined>> {
    let hash = token_hash(&body.token)?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let (status, org_id, role, invitation_id): (
        String,
        Option<Uuid>,
        Option<String>,
        Option<Uuid>,
    ) = sqlx::query_as(
        "SELECT status, org_id, role, invitation_id FROM wm_accept_invitation($1, $2)",
    )
    .bind(hash)
    .bind(state.config.max_members_per_org as i32)
    .fetch_one(&mut *tx)
    .await?;
    match (status.as_str(), org_id, role) {
        ("joined", Some(org_id), Some(role)) => {
            let mut entry = Entry::new(Action::InvitationAccepted)
                .org(org_id)
                .details(serde_json::json!({ "role": role }));
            if let Some(id) = invitation_id {
                entry = entry.target("invitation", id);
            }
            audit::record(&mut tx, &user, entry).await?;
            tx.commit().await?;
            Ok(Json(Joined { org_id, role }))
        }
        ("email_mismatch", ..) => Err(email_mismatch()),
        ("already_member", ..) => Err(ApiError::conflict(
            "already_member",
            "vous êtes déjà membre de cette équipe",
        )),
        ("org_full", ..) => Err(ApiError::conflict(
            "quota_exceeded",
            format!(
                "l'équipe a atteint {} membres",
                state.config.max_members_per_org
            ),
        )),
        _ => Err(invalid()),
    }
}

fn clean_email(raw: &str) -> Result<String, ApiError> {
    let e = raw.trim().to_lowercase();
    let n = e.chars().count();
    let ok = (3..=320).contains(&n)
        && e.matches('@').count() == 1
        && !e.starts_with('@')
        && !e.ends_with('@')
        && !e.chars().any(|c| c.is_control() || c.is_whitespace());
    if ok {
        Ok(e)
    } else {
        Err(ApiError::bad_request("email : adresse invalide"))
    }
}
