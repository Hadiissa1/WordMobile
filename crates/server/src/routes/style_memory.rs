//! Mémoire du style (étape 15), par l'API. Chacun ne voit et ne change que la
//! sienne. Chaque réponse est la mémoire à jour.
//!
//! - `GET /v1/me/style` : les préférences retenues ;
//! - `PUT /v1/me/style/decisions/{id}` : un clic « Accepter » ou « Refuser » ;
//! - `DELETE /v1/me/style/decisions/{id}` : ce clic a été annulé ;
//! - `DELETE /v1/me/style/preferences/{famille}/{trait}` : oublier un goût ;
//! - `DELETE /v1/me/style` : tout oublier.

use axum::extract::State;
use axum::Json as AxumJson;
use serde::Deserialize;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract::{Json, Path};
use crate::style_memory::{self, is_known, Lesson, StyleMemory, MAX_PER_DECISION};
use crate::AppState;

type Reply = ApiResult<AxumJson<StyleMemory>>;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Decision {
    /// La proposition relue.
    pub review_id: Uuid,
    pub lessons: Vec<Lesson>,
}

pub async fn get(State(state): State<AppState>, user: AuthUser) -> Reply {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    let memory = style_memory::load(&mut tx, user.user_id).await?;
    tx.commit().await?;
    Ok(AxumJson(memory))
}

pub async fn record(
    State(state): State<AppState>,
    user: AuthUser,
    Path(decision): Path<Uuid>,
    Json(body): Json<Decision>,
) -> Reply {
    if body.lessons.is_empty() || body.lessons.len() > MAX_PER_DECISION {
        return Err(ApiError::bad_request(format!(
            "lessons : entre 1 et {MAX_PER_DECISION} leçons"
        )));
    }
    if !body.lessons.iter().all(Lesson::is_known) {
        return Err(ApiError::bad_request("lessons : famille ou trait inconnu"));
    }
    let mut tx = begin_as(&state.db, user.user_id).await?;
    style_memory::record(
        &mut tx,
        user.user_id,
        decision,
        body.review_id,
        &body.lessons,
    )
    .await?;
    let memory = style_memory::load(&mut tx, user.user_id).await?;
    tx.commit().await?;
    Ok(AxumJson(memory))
}

pub async fn undo(
    State(state): State<AppState>,
    user: AuthUser,
    Path(decision): Path<Uuid>,
) -> Reply {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    style_memory::forget_decision(&mut tx, user.user_id, decision).await?;
    let memory = style_memory::load(&mut tx, user.user_id).await?;
    tx.commit().await?;
    Ok(AxumJson(memory))
}

pub async fn forget(
    State(state): State<AppState>,
    user: AuthUser,
    Path((family, trait_)): Path<(String, String)>,
) -> Reply {
    if !is_known(&family, &trait_) {
        return Err(ApiError::not_found("préférence inconnue"));
    }
    let mut tx = begin_as(&state.db, user.user_id).await?;
    style_memory::forget(&mut tx, user.user_id, Some((&family, &trait_))).await?;
    let memory = style_memory::load(&mut tx, user.user_id).await?;
    tx.commit().await?;
    Ok(AxumJson(memory))
}

pub async fn forget_all(State(state): State<AppState>, user: AuthUser) -> Reply {
    let mut tx = begin_as(&state.db, user.user_id).await?;
    style_memory::forget(&mut tx, user.user_id, None).await?;
    let memory = style_memory::load(&mut tx, user.user_id).await?;
    tx.commit().await?;
    Ok(AxumJson(memory))
}
