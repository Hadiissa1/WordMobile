//! La personne connectée.

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::audit::{self, Action, Entry};
use crate::auth::{AuthUser, Via};
use crate::db::begin_as;
use crate::error::ApiResult;
use crate::extract::{self, clean_name};
use crate::AppState;

#[derive(Serialize, sqlx::FromRow)]
pub struct Me {
    pub id: Uuid,
    pub display_name: String,
    /// Adresse vérifiée par le fournisseur d'identité, si connue.
    pub email: Option<String>,
    pub created_at: DateTime<Utc>,
    /// `api_token` ou `oidc` : comment cette requête est authentifiée.
    #[sqlx(skip)]
    pub auth: &'static str,
}

const SELECT_ME: &str = "SELECT id, display_name, email, created_at FROM users WHERE id = $1";

pub async fn me(State(state): State<AppState>, user: AuthUser) -> ApiResult<Json<Me>> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let mut me: Me = sqlx::query_as(SELECT_ME)
        .bind(user.user_id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    me.auth = match user.via {
        Via::ApiToken(_) => "api_token",
        Via::Oidc => "oidc",
    };
    Ok(Json(me))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateMe {
    pub display_name: String,
}

/// Change son nom affiché.
pub async fn update(
    State(state): State<AppState>,
    user: AuthUser,
    extract::Json(body): extract::Json<UpdateMe>,
) -> ApiResult<Json<Me>> {
    let name = clean_name(&body.display_name, "nom affiché")?;
    let mut tx = begin_as(&state.db, user.user_id).await?;
    sqlx::query("UPDATE users SET display_name = $2 WHERE id = $1")
        .bind(user.user_id)
        .bind(&name)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    me(State(state), user).await
}

/// « Déconnecter partout » : tous les jetons OIDC déjà émis pour cette
/// personne sont refusés à partir de maintenant. Les jetons d'API `wm_` ont
/// leur propre révocation (`DELETE /v1/tokens/{id}`).
pub async fn logout_all(State(state): State<AppState>, user: AuthUser) -> ApiResult<StatusCode> {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    sqlx::query("UPDATE users SET sessions_revoked_at = now() WHERE id = $1")
        .bind(user.user_id)
        .execute(&mut *tx)
        .await?;
    audit::record(
        &mut tx,
        &user,
        Entry::new(Action::SessionsRevoked).target("user", user.user_id),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
