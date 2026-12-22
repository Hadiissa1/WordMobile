//! Authentification (`Authorization: Bearer ...`).
//!
//! Un jeton est fait de 32 octets aléatoires (256 bits) tirés d'un générateur
//! cryptographique initialisé par le système (`rand::rng`). La base ne garde que son empreinte SHA-256 : la recherche se
//! fait par empreinte, donc sans comparaison de texte sensible au temps, et
//! une fuite de la base ne donne aucun jeton utilisable. Le jeton en clair
//! n'est montré qu'une fois, à sa création.
//!
//! Deux sortes de jetons sont acceptées dans `Authorization: Bearer` :
//!
//! - les jetons d'API `wm_...`, pour les scripts et Claude Code ;
//! - les jetons du fournisseur d'identité (OIDC, voir [`crate::oidc`]), pour
//!   les personnes connectées depuis l'éditeur.
//!
//! Un jeton OIDC donné **à une application tierce** par OAuth (il porte un
//! `client_id`, par exemple Claude Code connecté par `/mcp`) n'ouvre que le
//! serveur MCP, en lecture : [`AuthUser`] le refuse sur `/v1` (403
//! `mcp_only`), seul [`authenticate`] l'accepte. Une application ne peut donc
//! ni modifier ni supprimer quoi que ce soit avec ce jeton.

use std::net::IpAddr;

use axum::extract::FromRequestParts;
use axum::http::header;
use axum::http::request::Parts;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use chrono::{DateTime, Utc};

use crate::error::ApiError;
use crate::oidc::OidcError;
use crate::AppState;

pub const TOKEN_PREFIX: &str = "wm_";
/// `wm_` + 43 caractères base64url.
const TOKEN_LEN: usize = 3 + 43;

/// Un nouveau jeton : le texte à donner une seule fois, et ce qu'on stocke.
pub struct NewToken {
    pub plaintext: String,
    pub hash: Vec<u8>,
    pub prefix: String,
}

pub fn generate_token() -> NewToken {
    generate_secret(TOKEN_PREFIX)
}

/// Secret de 256 bits avec un préfixe lisible (`wm_` pour les jetons,
/// `wmi_` pour les invitations). Seule l'empreinte est stockée.
pub fn generate_secret(prefix: &str) -> NewToken {
    let mut bytes = [0u8; 32];
    rand::rng().fill_bytes(&mut bytes);
    let plaintext = format!("{prefix}{}", URL_SAFE_NO_PAD.encode(bytes));
    NewToken {
        hash: hash_token(&plaintext),
        prefix: plaintext[..prefix.len() + 7].to_owned(),
        plaintext,
    }
}

pub fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// Comment la personne s'est authentifiée.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Via {
    /// Jeton d'API `wm_...` (scripts, Claude Code).
    ApiToken(Uuid),
    /// Jeton du fournisseur d'identité (OIDC).
    Oidc,
}

/// La personne qui fait la requête.
#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: Uuid,
    pub via: Via,
    /// Adresse du client et identifiant de la requête, pour le journal
    /// d'audit.
    pub ip: Option<IpAddr>,
    pub request_id: Option<String>,
    /// Application tierce (OAuth) à qui ce jeton a été donné, s'il y en a une.
    pub oauth_client: Option<String>,
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, ApiError> {
        let user = authenticate(parts, state).await?;
        if user.oauth_client.is_some() {
            return Err(ApiError::new(
                axum::http::StatusCode::FORBIDDEN,
                "mcp_only",
                "ce jeton a été donné à une application par OAuth : il ne sert qu'au serveur MCP",
            ));
        }
        Ok(user)
    }
}

/// Vérifie le jeton de la requête, quelle que soit sa sorte, et applique la
/// limite de débit par compte. Accepte aussi les jetons d'application
/// (OAuth) : à n'utiliser directement que pour le serveur MCP.
pub async fn authenticate(parts: &Parts, state: &AppState) -> Result<AuthUser, ApiError> {
    {
        let token = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .map(str::trim)
            .ok_or_else(ApiError::unauthorized)?;
        let mut user = if token.starts_with(TOKEN_PREFIX) {
            api_token(state, token).await?
        } else {
            oidc_token(state, token).await?
        };
        // Limite de débit par compte, en plus de celle par adresse IP.
        state.limits.check_user(user.user_id).await?;
        user.ip = state.limits.client_ip(&parts.headers, &parts.extensions);
        user.request_id = request_id(parts);
        Ok(user)
    }
}

/// Identifiant de la requête, pour le journal d'audit.
pub(crate) fn request_id(parts: &Parts) -> Option<String> {
    parts
        .headers
        .get("x-request-id")
        .and_then(|v| v.to_str().ok())
        .filter(|v| {
            // Peut venir du client : seulement des caractères sûrs.
            !v.is_empty()
                && v.len() <= 64
                && v.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
        .map(str::to_owned)
}

async fn api_token(state: &AppState, token: &str) -> Result<AuthUser, ApiError> {
    // Forme vérifiée avant tout accès à la base.
    if token.len() != TOKEN_LEN {
        return Err(ApiError::unauthorized());
    }
    let hash = hash_token(token);
    // Fonction SECURITY DEFINER : on ne sait pas encore qui appelle, donc
    // les règles par ligne ne peuvent pas encore s'appliquer.
    let row: Option<(Uuid, Uuid)> =
        sqlx::query_as("SELECT token_id, user_id FROM wm_auth_api_token($1)")
            .bind(&hash)
            .fetch_optional(&state.db)
            .await?;
    let (token_id, user_id) = row.ok_or_else(ApiError::unauthorized)?;
    Ok(AuthUser {
        user_id,
        via: Via::ApiToken(token_id),
        ip: None,
        request_id: None,
        oauth_client: None,
    })
}

async fn oidc_token(state: &AppState, token: &str) -> Result<AuthUser, ApiError> {
    let Some(verifier) = &state.oidc else {
        return Err(ApiError::unauthorized());
    };
    // Un JWT a trois parties ; tout le reste est refusé sans calcul.
    if token.split('.').count() != 3 || token.len() > crate::oidc::MAX_JWT_BYTES {
        return Err(ApiError::unauthorized());
    }
    let id = match verifier.verify(token).await {
        Ok(id) => id,
        Err(OidcError::KeysUnavailable) => return Err(ApiError::unavailable()),
        Err(e) => {
            tracing::debug!(error = %e, "jeton OIDC refusé");
            return Err(ApiError::unauthorized());
        }
    };
    // Retrouve la personne, ou crée son compte et son équipe personnelle à
    // la première connexion.
    let (user_id, disabled, revoked_at): (Uuid, bool, Option<DateTime<Utc>>) = sqlx::query_as(
        "SELECT user_id, disabled, sessions_revoked_at FROM wm_login_oidc($1, $2, $3, $4)",
    )
    .bind(&id.issuer)
    .bind(&id.subject)
    .bind(&id.name)
    .bind(&id.email)
    .fetch_one(&state.db)
    .await?;
    if disabled {
        return Err(ApiError::unauthorized());
    }
    // « Déconnecter partout » : les jetons émis avant sont refusés.
    if let Some(revoked) = revoked_at {
        match id.issued_at {
            Some(iat) if iat > revoked.timestamp() => {}
            _ => return Err(ApiError::unauthorized()),
        }
    }
    Ok(AuthUser {
        user_id,
        via: Via::Oidc,
        ip: None,
        request_id: None,
        oauth_client: id.client_id,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_are_unique_and_well_formed() {
        let a = generate_token();
        let b = generate_token();
        assert_ne!(a.plaintext, b.plaintext);
        assert_eq!(a.plaintext.len(), TOKEN_LEN);
        assert!(a.plaintext.starts_with(TOKEN_PREFIX));
        assert_eq!(a.hash.len(), 32);
        assert_eq!(a.hash, hash_token(&a.plaintext));
        assert!(a.plaintext.starts_with(&a.prefix));
    }
}
