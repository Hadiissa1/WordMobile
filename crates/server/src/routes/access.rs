//! Droits d'accès. Règle unique : on ne voit et on ne modifie que ce qui
//! appartient à une équipe dont on est membre, selon son rôle.
//!
//! Une ressource d'une autre équipe répond **404**, jamais 403 : on ne
//! révèle pas qu'elle existe. En F3, la sécurité au niveau des lignes de
//! PostgreSQL ajoutera une seconde barrière sous ce code.

use serde::Serialize;
use sqlx::PgPool;
use uuid::Uuid;

use crate::error::ApiError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Viewer,
    Editor,
    Owner,
}

impl Role {
    pub fn parse(s: &str) -> Option<Role> {
        match s {
            "owner" => Some(Role::Owner),
            "editor" => Some(Role::Editor),
            "viewer" => Some(Role::Viewer),
            _ => None,
        }
    }
}

/// Ce qu'une action demande au minimum.
#[derive(Debug, Clone, Copy)]
pub enum Need {
    Read,
    Write,
    Admin,
}

impl Need {
    fn min_role(self) -> Role {
        match self {
            Need::Read => Role::Viewer,
            Need::Write => Role::Editor,
            Need::Admin => Role::Owner,
        }
    }
}

fn check(role: Option<String>, need: Need, what: &str) -> Result<Role, ApiError> {
    let role = role
        .as_deref()
        .and_then(Role::parse)
        .ok_or_else(|| ApiError::not_found(format!("{what} introuvable")))?;
    if role < need.min_role() {
        return Err(ApiError::forbidden(format!(
            "votre rôle ({}) ne permet pas cette action",
            serde_json::to_value(role)
                .ok()
                .and_then(|v| v.as_str().map(str::to_owned))
                .unwrap_or_default()
        )));
    }
    Ok(role)
}

/// Rôle de la personne dans une équipe, vérifié contre le besoin.
pub async fn org_role(db: &PgPool, user: Uuid, org: Uuid, need: Need) -> Result<Role, ApiError> {
    let role: Option<String> =
        sqlx::query_scalar("SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2")
            .bind(org)
            .bind(user)
            .fetch_optional(db)
            .await?;
    check(role, need, "équipe")
}

/// Rôle de la personne sur un projet (via l'équipe qui le possède).
pub async fn project_role(
    db: &PgPool,
    user: Uuid,
    project: Uuid,
    need: Need,
) -> Result<Role, ApiError> {
    let role: Option<String> = sqlx::query_scalar(
        "SELECT m.role
           FROM projects p
           JOIN memberships m ON m.org_id = p.org_id AND m.user_id = $2
          WHERE p.id = $1",
    )
    .bind(project)
    .bind(user)
    .fetch_optional(db)
    .await?;
    check(role, need, "projet")
}
