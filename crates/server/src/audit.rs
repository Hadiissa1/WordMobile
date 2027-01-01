//! Journal d'audit des actions sensibles (F4).
//!
//! Chaque action sensible (jetons, équipes, membres, invitations, projets,
//! « déconnecter partout ») écrit une entrée **dans la même transaction** que
//! l'action elle-même : pas d'action sans trace, pas de trace sans action.
//!
//! L'écriture passe par la fonction SQL `wm_audit` (migration `0003`), qui
//! prend l'auteur dans la transaction : le code Rust ne peut pas écrire au nom
//! d'un autre. Le journal est en ajout seul : la base refuse toute
//! modification ou suppression.
//!
//! On n'y met jamais de jeton, de secret ni d'adresse e-mail.

use serde_json::Value;
use sqlx::PgConnection;
use uuid::Uuid;

use crate::auth::{AuthUser, Via};

/// Les actions tracées. Le nom est stable : il sert aux filtres et aux
/// alertes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    TokenCreated,
    TokenRevoked,
    SessionsRevoked,
    OrgCreated,
    OrgRenamed,
    OrgDeleted,
    MemberRoleChanged,
    MemberRemoved,
    MemberLeft,
    InvitationCreated,
    InvitationRevoked,
    InvitationAccepted,
    ProjectCreated,
    ProjectRenamed,
    ProjectDeleted,
    ProjectMoved,
    AiRequested,
    DesignEditedByApp,
    ProjectProfilePushed,
    ProjectProfileDeleted,
    TeamTargetSaved,
    TeamTargetDeleted,
    ProjectCodeSaved,
    ProjectPhotoSaved,
    ProjectPhotoDeleted,
    SampleDataPushed,
    SampleDataDeleted,
    ScreenCapturePushed,
    ScreenCaptureDeleted,
    ScreenValidated,
    ScreenContractChanged,
    ScreenContractDeleted,
    ScreenVariantDeleted,
    PhonePreviewOpened,
    PhonePreviewStopped,
    PhoneRequestsAllowed,
    PhoneRequestsRefused,
    GithubLinked,
    GithubUnlinked,
}

impl Action {
    pub fn as_str(self) -> &'static str {
        match self {
            Action::TokenCreated => "token.created",
            Action::TokenRevoked => "token.revoked",
            Action::SessionsRevoked => "session.revoked_all",
            Action::OrgCreated => "org.created",
            Action::OrgRenamed => "org.renamed",
            Action::OrgDeleted => "org.deleted",
            Action::MemberRoleChanged => "member.role_changed",
            Action::MemberRemoved => "member.removed",
            Action::MemberLeft => "member.left",
            Action::InvitationCreated => "invitation.created",
            Action::InvitationRevoked => "invitation.revoked",
            Action::InvitationAccepted => "invitation.accepted",
            Action::ProjectCreated => "project.created",
            Action::ProjectRenamed => "project.renamed",
            Action::ProjectDeleted => "project.deleted",
            Action::ProjectMoved => "project.moved",
            Action::AiRequested => "ai.requested",
            Action::DesignEditedByApp => "design.edited_by_app",
            Action::ProjectProfilePushed => "project_profile.pushed",
            Action::ProjectProfileDeleted => "project_profile.deleted",
            Action::TeamTargetSaved => "team_target.saved",
            Action::TeamTargetDeleted => "team_target.deleted",
            Action::ProjectCodeSaved => "project_code.saved",
            Action::ProjectPhotoSaved => "project_photo.saved",
            Action::ProjectPhotoDeleted => "project_photo.deleted",
            Action::SampleDataPushed => "sample_data.pushed",
            Action::SampleDataDeleted => "sample_data.deleted",
            Action::ScreenCapturePushed => "screen_capture.pushed",
            Action::ScreenCaptureDeleted => "screen_capture.deleted",
            Action::ScreenValidated => "screen_contract.validated",
            Action::ScreenContractChanged => "screen_contract.changed",
            Action::ScreenContractDeleted => "screen_contract.deleted",
            Action::ScreenVariantDeleted => "screen_variant.deleted",
            Action::PhonePreviewOpened => "phone_preview.opened",
            Action::PhonePreviewStopped => "phone_preview.stopped",
            Action::PhoneRequestsAllowed => "phone_preview.requests_allowed",
            Action::PhoneRequestsRefused => "phone_preview.requests_refused",
            Action::GithubLinked => "github.linked",
            Action::GithubUnlinked => "github.unlinked",
        }
    }
}

/// Une entrée à écrire.
pub struct Entry {
    pub action: Action,
    /// Équipe concernée (`None` : action personnelle).
    pub org: Option<Uuid>,
    /// Ce sur quoi porte l'action : (`"project"`, id), (`"user"`, id)...
    pub target: Option<(&'static str, Uuid)>,
    /// Quelques détails utiles (nouveau rôle, ancien nom...). Jamais de secret.
    pub details: Value,
}

impl Entry {
    pub fn new(action: Action) -> Self {
        Entry {
            action,
            org: None,
            target: None,
            details: Value::Object(Default::default()),
        }
    }
    pub fn org(mut self, org: Uuid) -> Self {
        self.org = Some(org);
        self
    }
    pub fn target(mut self, kind: &'static str, id: Uuid) -> Self {
        self.target = Some((kind, id));
        self
    }
    pub fn details(mut self, details: Value) -> Self {
        self.details = details;
        self
    }
}

/// Écrit l'entrée dans la transaction en cours (ouverte par `db::begin_as`).
/// Si l'écriture échoue, l'action échoue aussi.
pub async fn record(db: &mut PgConnection, user: &AuthUser, entry: Entry) -> sqlx::Result<()> {
    let (via, token) = match user.via {
        Via::ApiToken(id) => ("api_token", Some(id)),
        Via::Oidc => ("oidc", None),
    };
    let (target_type, target_id) = match entry.target {
        Some((k, id)) => (Some(k), Some(id)),
        None => (None, None),
    };
    sqlx::query("SELECT wm_audit($1, $2, $3, $4, $5, $6, $7::inet, $8, $9)")
        .bind(entry.action.as_str())
        .bind(entry.org)
        .bind(target_type)
        .bind(target_id)
        .bind(via)
        .bind(token)
        .bind(user.ip.map(|ip| ip.to_string()))
        .bind(user.request_id.as_deref())
        .bind(&entry.details)
        .execute(db)
        .await?;
    crate::telemetry::audit_event(entry.action.as_str());
    Ok(())
}
