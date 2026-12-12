//! Santé du service, pour l'hébergeur et la surveillance.

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use serde_json::{json, Value};

use crate::AppState;

/// Le processus répond (ne touche pas la base).
pub async fn live() -> Json<Value> {
    Json(json!({ "status": "ok" }))
}

/// Le service peut travailler : la base répond.
pub async fn ready(State(state): State<AppState>) -> (StatusCode, Json<Value>) {
    match sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.db)
        .await
    {
        // Redis en panne n'empêche pas de servir : les limites passent en
        // mémoire. On le signale seulement.
        Ok(_) => (
            StatusCode::OK,
            Json(json!({
                "status": "ready",
                "rate_limits": state.limits.backend().as_str(),
            })),
        ),
        Err(e) => {
            tracing::warn!(error = %e, "base indisponible");
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({ "status": "unavailable" })),
            )
        }
    }
}
