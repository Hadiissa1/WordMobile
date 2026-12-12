//! Extracteurs qui transforment toute entrée mal formée en erreur JSON
//! propre (au lieu du texte brut par défaut d'Axum).

use axum::extract::rejection::{JsonRejection, PathRejection, QueryRejection};
use axum::extract::{FromRequest, FromRequestParts};
use axum::http::StatusCode;

use crate::error::ApiError;

#[derive(FromRequest)]
#[from_request(via(axum::Json), rejection(ApiError))]
pub struct Json<T>(pub T);

#[derive(FromRequestParts)]
#[from_request(via(axum::extract::Path), rejection(ApiError))]
pub struct Path<T>(pub T);

#[derive(FromRequestParts)]
#[from_request(via(axum::extract::Query), rejection(ApiError))]
pub struct Query<T>(pub T);

impl From<JsonRejection> for ApiError {
    fn from(r: JsonRejection) -> Self {
        match r {
            JsonRejection::MissingJsonContentType(_) => ApiError::new(
                StatusCode::UNSUPPORTED_MEDIA_TYPE,
                "unsupported_media_type",
                "le corps doit être du JSON (Content-Type: application/json)",
            ),
            JsonRejection::BytesRejection(_) => payload_too_large(),
            other => ApiError::bad_request(format!("JSON invalide : {}", other.body_text())),
        }
    }
}

impl From<PathRejection> for ApiError {
    fn from(_: PathRejection) -> Self {
        ApiError::not_found("ressource introuvable")
    }
}

impl From<QueryRejection> for ApiError {
    fn from(r: QueryRejection) -> Self {
        ApiError::bad_request(format!("paramètres invalides : {}", r.body_text()))
    }
}

pub fn payload_too_large() -> ApiError {
    ApiError::new(
        StatusCode::PAYLOAD_TOO_LARGE,
        "payload_too_large",
        "corps de requête trop volumineux",
    )
}

/// Vérifie un nom (projet, équipe, jeton) : espaces retirés aux bords,
/// 1 à 100 caractères, aucun caractère de contrôle.
pub fn clean_name(raw: &str, what: &str) -> Result<String, ApiError> {
    let name = raw.trim();
    let n = name.chars().count();
    if n == 0 || n > 100 {
        return Err(ApiError::bad_request(format!(
            "{what} : entre 1 et 100 caractères"
        )));
    }
    if name.chars().any(char::is_control) {
        return Err(ApiError::bad_request(format!(
            "{what} : caractères de contrôle interdits"
        )));
    }
    Ok(name.to_owned())
}

/// Corps JSON brut (texte UTF-8), pour le valider tel quel avant de le lire.
/// Vérifie l'en-tête `Content-Type` et la taille maximum.
pub struct RawJson(pub String);

impl<S: Send + Sync> FromRequest<S> for RawJson {
    type Rejection = ApiError;

    async fn from_request(req: axum::extract::Request, state: &S) -> Result<Self, ApiError> {
        let is_json = req
            .headers()
            .get(axum::http::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(';').next())
            .map(|v| v.trim().eq_ignore_ascii_case("application/json"))
            .unwrap_or(false);
        if !is_json {
            return Err(ApiError::new(
                StatusCode::UNSUPPORTED_MEDIA_TYPE,
                "unsupported_media_type",
                "le corps doit être du JSON (Content-Type: application/json)",
            ));
        }
        let bytes = axum::body::Bytes::from_request(req, state)
            .await
            .map_err(|_| payload_too_large())?;
        let text = String::from_utf8(bytes.to_vec())
            .map_err(|_| ApiError::bad_request("le corps n'est pas du texte UTF-8"))?;
        Ok(RawJson(text))
    }
}
