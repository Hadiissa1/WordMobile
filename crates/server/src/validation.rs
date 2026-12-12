//! Validation d'un design par la bibliothèque F1 (`crates/validator`).
//!
//! La validation d'un document de 2 Mio prend du temps de calcul : elle
//! tourne sur un fil dédié (`spawn_blocking`) pour ne jamais bloquer les
//! autres requêtes servies par le même fil.

use serde_json::Value;
use wordmobile_validator::{Issue, Limits};

use crate::error::ApiError;

pub async fn validate(text: String) -> Result<Result<Value, Vec<Issue>>, ApiError> {
    tokio::task::spawn_blocking(move || {
        wordmobile_validator::parse_valid_value_with(&text, &Limits::default())
    })
    .await
    .map_err(|e| {
        tracing::error!(error = %e, "la validation a échoué");
        ApiError::internal()
    })
}
