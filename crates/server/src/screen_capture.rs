//! Captures de l'écran réel (étape 7) : billets d'envoi et images.
//!
//! Le parcours :
//!
//! 1. Claude Code appelle l'outil MCP `push_implementation_screenshot`, qui
//!    crée un **billet** ([`create_ticket`]) : un secret `wmu_...` valable
//!    [`TICKET_MINUTES`] minutes, pour un seul écran et un seul envoi ;
//! 2. il envoie le fichier PNG avec ce billet (`POST /v1/captures`,
//!    [`crate::routes::captures::upload`]), sans que l'image passe par le
//!    modèle ;
//! 3. l'éditeur lit la capture et la compare au design, dans le navigateur.

use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::json;
use sqlx::PgConnection;
use uuid::Uuid;

use crate::audit::{self, Action, Entry};
use crate::auth::{generate_secret, hash_token, AuthUser, Via};
use crate::error::ApiError;
use crate::png::Png;
use crate::project_profile::project_org;

pub const TICKET_PREFIX: &str = "wmu_";
/// `wmu_` + 43 caractères base64url.
const TICKET_LEN: usize = 4 + 43;
pub const TICKET_MINUTES: i32 = 15;
/// Billets en attente au plus, par personne.
const MAX_TICKETS: i64 = 20;
/// Taille maximum d'une image (même borne dans la base, migration 0007).
pub const MAX_PNG_BYTES: usize = 4 * 1024 * 1024;
/// Captures gardées au plus par projet.
pub const MAX_CAPTURES: i64 = 40;

/// Thème d'une capture.
pub fn parse_theme(s: &str) -> Option<&'static str> {
    match s {
        "light" => Some("light"),
        "dark" => Some("dark"),
        _ => None,
    }
}

pub struct Ticket {
    pub secret: String,
    pub expires_at: DateTime<Utc>,
}

/// Crée un billet d'envoi. L'appelant a vérifié le rôle d'éditeur et que
/// l'écran existe dans le design ; la base revérifie le rôle (RLS).
pub async fn create_ticket(
    db: &mut PgConnection,
    user: &AuthUser,
    project: Uuid,
    screen_id: &str,
    theme: &'static str,
    design_revision: i64,
) -> Result<Ticket, ApiError> {
    sqlx::query("DELETE FROM capture_tickets WHERE user_id = $1 AND expires_at <= now()")
        .bind(user.user_id)
        .execute(&mut *db)
        .await?;
    let waiting: i64 =
        sqlx::query_scalar("SELECT count(*) FROM capture_tickets WHERE user_id = $1")
            .bind(user.user_id)
            .fetch_one(&mut *db)
            .await?;
    if waiting >= MAX_TICKETS {
        return Err(ApiError::conflict(
            "quota_exceeded",
            format!(
                "déjà {MAX_TICKETS} envois de capture en attente : terminez-les, ou attendez {TICKET_MINUTES} minutes"
            ),
        ));
    }
    let new = generate_secret(TICKET_PREFIX);
    let api_token = match user.via {
        Via::ApiToken(id) => Some(id),
        Via::Oidc => None,
    };
    let expires_at: DateTime<Utc> = sqlx::query_scalar(
        "INSERT INTO capture_tickets (token_hash, user_id, api_token_id, project_id, screen_id,
                                      theme, design_revision, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(mins => $8))
         RETURNING expires_at",
    )
    .bind(&new.hash)
    .bind(user.user_id)
    .bind(api_token)
    .bind(project)
    .bind(screen_id)
    .bind(theme)
    .bind(design_revision)
    .bind(TICKET_MINUTES)
    .fetch_one(&mut *db)
    .await?;
    Ok(Ticket {
        secret: new.plaintext,
        expires_at,
    })
}

/// Ce qu'un billet permet.
#[derive(Debug, sqlx::FromRow)]
pub struct Claim {
    pub user_id: Uuid,
    pub api_token_id: Option<Uuid>,
    pub project_id: Uuid,
    pub screen_id: String,
    pub theme: String,
    pub design_revision: i64,
}

impl Claim {
    /// La personne qui a demandé le billet.
    pub fn user(&self) -> AuthUser {
        AuthUser {
            user_id: self.user_id,
            via: self.api_token_id.map_or(Via::Oidc, Via::ApiToken),
            ip: None,
            request_id: None,
            oauth_client: None,
        }
    }
}

/// Lit un billet ; `consume` le supprime (usage unique). `None` : inconnu,
/// expiré, déjà utilisé, ou accès retiré depuis.
pub async fn claim<'e>(
    db: impl sqlx::PgExecutor<'e>,
    secret: &str,
    consume: bool,
) -> Result<Option<Claim>, sqlx::Error> {
    if secret.len() != TICKET_LEN || !secret.starts_with(TICKET_PREFIX) {
        return Ok(None);
    }
    sqlx::query_as("SELECT * FROM wm_capture_ticket($1, $2)")
        .bind(hash_token(secret))
        .bind(consume)
        .fetch_optional(db)
        .await
}

/// Une capture, sans son image.
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Info {
    pub screen_id: String,
    pub theme: String,
    pub width: i32,
    pub height: i32,
    pub size_bytes: i32,
    /// Révision du design quand l'envoi a été demandé.
    pub design_revision: i64,
    pub uploaded_by: Option<Uuid>,
    pub uploaded_at: DateTime<Utc>,
}

/// Enregistre (ou remplace) la capture d'un écran, dans la transaction qui a
/// consommé le billet.
pub async fn save(
    db: &mut PgConnection,
    user: &AuthUser,
    claim: &Claim,
    png: &Png,
) -> Result<Info, ApiError> {
    let org = project_org(db, claim.project_id).await?;
    // Un envoi à la fois par équipe : la limite tient avec des envois simultanés.
    sqlx::query("SELECT wm_lock_org($1)")
        .bind(org)
        .execute(&mut *db)
        .await?;
    let others: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM screen_captures
          WHERE project_id = $1 AND NOT (screen_id = $2 AND theme = $3)",
    )
    .bind(claim.project_id)
    .bind(&claim.screen_id)
    .bind(&claim.theme)
    .fetch_one(&mut *db)
    .await?;
    if others >= MAX_CAPTURES {
        return Err(ApiError::conflict(
            "quota_exceeded",
            format!("au plus {MAX_CAPTURES} captures par projet : retirez-en une dans l'éditeur"),
        ));
    }
    let info: Info = sqlx::query_as(
        "INSERT INTO screen_captures (project_id, screen_id, theme, png, width, height,
                                      design_revision, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (project_id, screen_id, theme) DO UPDATE
            SET png = EXCLUDED.png,
                width = EXCLUDED.width,
                height = EXCLUDED.height,
                design_revision = EXCLUDED.design_revision,
                uploaded_by = EXCLUDED.uploaded_by,
                uploaded_at = now()
         RETURNING screen_id, theme, width, height, octet_length(png) AS size_bytes,
                   design_revision, uploaded_by, uploaded_at",
    )
    .bind(claim.project_id)
    .bind(&claim.screen_id)
    .bind(&claim.theme)
    .bind(&png.bytes)
    // Au plus png::MAX_SIDE.
    .bind(png.width as i32)
    .bind(png.height as i32)
    .bind(claim.design_revision)
    .bind(user.user_id)
    .fetch_one(&mut *db)
    .await?;
    audit::record(
        db,
        user,
        Entry::new(Action::ScreenCapturePushed)
            .org(org)
            .target("project", claim.project_id)
            .details(json!({
                "screen_id": info.screen_id,
                "theme": info.theme,
                "size_bytes": info.size_bytes,
            })),
    )
    .await?;
    Ok(info)
}

pub async fn list(db: &mut PgConnection, project: Uuid) -> Result<Vec<Info>, sqlx::Error> {
    sqlx::query_as(
        "SELECT screen_id, theme, width, height, octet_length(png) AS size_bytes,
                design_revision, uploaded_by, uploaded_at
           FROM screen_captures WHERE project_id = $1
          ORDER BY screen_id, theme",
    )
    .bind(project)
    .fetch_all(db)
    .await
}

pub fn none() -> ApiError {
    ApiError::new(
        StatusCode::NOT_FOUND,
        "no_capture",
        "pas de capture pour cet écran : demandez à Claude Code de l'envoyer",
    )
}
