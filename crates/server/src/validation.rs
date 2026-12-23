//! Validation d'un design par la bibliothèque F1 (`crates/validator`).
//!
//! La validation d'un document de 2 Mio prend du temps de calcul : elle
//! tourne sur un fil dédié (`spawn_blocking`) pour ne jamais bloquer les
//! autres requêtes servies par le même fil.

use serde_json::Value;
use wordmobile_validator::{Issue, Limits};

use crate::error::ApiError;

type Outcome = Result<Value, Vec<Issue>>;

pub async fn validate(text: String) -> Result<Outcome, ApiError> {
    run(text, wordmobile_validator::parse_valid_value_with).await
}

/// Pour un écran gardé hors de son design (variante) : ses liens peuvent
/// mener à des écrans absents du document.
pub async fn validate_excerpt(text: String) -> Result<Outcome, ApiError> {
    run(text, wordmobile_validator::parse_valid_excerpt_with).await
}

async fn run(text: String, check: fn(&str, &Limits) -> Outcome) -> Result<Outcome, ApiError> {
    tokio::task::spawn_blocking(move || check(&text, &Limits::default()))
        .await
        .map_err(|e| {
            tracing::error!(error = %e, "la validation a échoué");
            ApiError::internal()
        })
}
