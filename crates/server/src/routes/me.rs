//! La personne connectée.

use axum::extract::State;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::Serialize;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiResult;
use crate::AppState;

#[derive(Serialize, sqlx::FromRow)]
pub struct Me {
    pub id: Uuid,
    pub display_name: String,
    pub created_at: DateTime<Utc>,
}

pub async fn me(State(state): State<AppState>, user: AuthUser) -> ApiResult<Json<Me>> {
    let me: Me = sqlx::query_as("SELECT id, display_name, created_at FROM users WHERE id = $1")
        .bind(user.user_id)
        .fetch_one(&state.db)
        .await?;
    Ok(Json(me))
}
