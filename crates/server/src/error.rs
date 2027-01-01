//! Erreurs de l'API. Toutes les réponses d'erreur ont la même forme :
//!
//! ```json
//! { "error": { "code": "not_found", "message": "projet introuvable" } }
//! ```
//!
//! `code` est stable et destiné aux machines ; `message` est en français.
//! Les détails internes (SQL, pile d'appels) ne sortent jamais du serveur :
//! ils vont dans les journaux.

use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use serde::Serialize;
use wordmobile_validator::Issue;

#[derive(Debug)]
pub struct ApiError {
    pub status: StatusCode,
    pub code: &'static str,
    pub message: String,
    /// Problèmes trouvés par le validateur (design refusé).
    pub issues: Option<Vec<Issue>>,
    /// Révision actuelle, en cas de conflit d'écriture.
    pub current_revision: Option<i64>,
    /// Secondes à attendre (limite de débit).
    pub retry_after: Option<u64>,
}

#[derive(Serialize)]
struct Body<'a> {
    error: Inner<'a>,
}

#[derive(Serialize)]
struct Inner<'a> {
    code: &'a str,
    message: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    issues: Option<&'a [Issue]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    current_revision: Option<i64>,
}

impl ApiError {
    pub fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        ApiError {
            status,
            code,
            message: message.into(),
            issues: None,
            current_revision: None,
            retry_after: None,
        }
    }
    /// Remplace le code stable (même statut).
    pub fn with_code(mut self, code: &'static str) -> Self {
        self.code = code;
        self
    }
    pub fn bad_request(message: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, "bad_request", message)
    }
    pub fn unauthorized() -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            "unauthorized",
            "jeton d'accès absent, invalide, expiré ou révoqué",
        )
    }
    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::new(StatusCode::FORBIDDEN, "forbidden", message)
    }
    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(StatusCode::NOT_FOUND, "not_found", message)
    }
    pub fn conflict(code: &'static str, message: impl Into<String>) -> Self {
        Self::new(StatusCode::CONFLICT, code, message)
    }
    pub fn invalid_design(issues: Vec<Issue>) -> Self {
        let mut e = Self::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_design",
            format!("design refusé : {} problème(s)", issues.len()),
        );
        e.issues = Some(issues);
        e
    }
    pub fn rate_limited(retry_after: u64) -> Self {
        let mut e = Self::new(
            StatusCode::TOO_MANY_REQUESTS,
            "rate_limited",
            "trop de requêtes, réessayez plus tard",
        );
        e.retry_after = Some(retry_after.max(1));
        e
    }
    pub fn internal() -> Self {
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "internal",
            "erreur interne du serveur",
        )
    }
    pub fn unavailable() -> Self {
        Self::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "unavailable",
            "service momentanément indisponible, réessayez",
        )
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let body = Body {
            error: Inner {
                code: self.code,
                message: &self.message,
                issues: self.issues.as_deref(),
                current_revision: self.current_revision,
            },
        };
        let mut res = (self.status, axum::Json(body)).into_response();
        if let Some(s) = self.retry_after {
            res.headers_mut()
                .insert(header::RETRY_AFTER, HeaderValue::from(s));
        }
        if self.status == StatusCode::UNAUTHORIZED {
            res.headers_mut().insert(
                header::WWW_AUTHENTICATE,
                HeaderValue::from_static("Bearer realm=\"wordmobile\""),
            );
        }
        res
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(e: sqlx::Error) -> Self {
        match e {
            sqlx::Error::PoolTimedOut | sqlx::Error::PoolClosed => {
                tracing::warn!(error = %e, "base de données saturée ou fermée");
                ApiError::unavailable()
            }
            other => {
                // Délai SQL dépassé (57014) ou ligne prise trop longtemps (55P03) : on répond 503, pas 500.
                if let sqlx::Error::Database(db) = &other {
                    match db.code().as_deref() {
                        Some("57014" | "55P03") => {
                            tracing::warn!("requête SQL interrompue (délai dépassé)");
                            return ApiError::unavailable();
                        }
                        // Refus de la sécurité au niveau des lignes ou des
                        // droits SQL : le code a laissé passer une action que
                        // la base bloque. C'est un bug, mais la donnée est sûre.
                        Some("42501") => {
                            tracing::error!(error = %other, "action bloquée par la base (RLS)");
                            return ApiError::forbidden("action refusée");
                        }
                        _ => {}
                    }
                    let hint = db
                        .try_downcast_ref::<sqlx::postgres::PgDatabaseError>()
                        .and_then(|e| e.hint());
                    if hint == Some("wm_last_owner") {
                        return ApiError::conflict(
                            "last_owner",
                            "une équipe doit garder au moins un propriétaire",
                        );
                    }
                }
                tracing::error!(error = %other, "erreur de base de données");
                ApiError::internal()
            }
        }
    }
}

pub type ApiResult<T> = Result<T, ApiError>;
