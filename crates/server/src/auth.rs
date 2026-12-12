//! Authentification par jeton d'accès (`Authorization: Bearer wm_...`).
//!
//! Un jeton est fait de 32 octets aléatoires (256 bits) tirés d'un générateur
//! cryptographique initialisé par le système (`rand::rng`). La base ne garde que son empreinte SHA-256 : la recherche se
//! fait par empreinte, donc sans comparaison de texte sensible au temps, et
//! une fuite de la base ne donne aucun jeton utilisable. Le jeton en clair
//! n'est montré qu'une fois, à sa création.
//!
//! La connexion des personnes par fournisseur d'identité (OIDC, passkeys)
//! arrive en F3 ; ces jetons resteront pour les scripts et Claude Code.

use axum::extract::FromRequestParts;
use axum::http::header;
use axum::http::request::Parts;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::error::ApiError;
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
    let mut bytes = [0u8; 32];
    rand::rng().fill_bytes(&mut bytes);
    let plaintext = format!("{TOKEN_PREFIX}{}", URL_SAFE_NO_PAD.encode(bytes));
    NewToken {
        hash: hash_token(&plaintext),
        prefix: plaintext[..10].to_owned(),
        plaintext,
    }
}

pub fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// La personne qui fait la requête, et le jeton utilisé.
#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: Uuid,
    pub token_id: Uuid,
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, ApiError> {
        let token = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .map(str::trim)
            .ok_or_else(ApiError::unauthorized)?;
        // Forme vérifiée avant tout accès à la base.
        if token.len() != TOKEN_LEN || !token.starts_with(TOKEN_PREFIX) {
            return Err(ApiError::unauthorized());
        }
        let hash = hash_token(token);
        let row: Option<(Uuid, Uuid)> = sqlx::query_as(
            "SELECT t.id, t.user_id
               FROM api_tokens t
               JOIN users u ON u.id = t.user_id
              WHERE t.token_hash = $1
                AND t.revoked_at IS NULL
                AND t.expires_at > now()
                AND u.disabled_at IS NULL",
        )
        .bind(&hash)
        .fetch_optional(&state.db)
        .await?;
        let (token_id, user_id) = row.ok_or_else(ApiError::unauthorized)?;

        // Limite de débit par compte, en plus de celle par adresse IP.
        state.limits.check_user(user_id)?;

        // Date de dernière utilisation, écrite au plus toutes les 5 minutes
        // pour ne pas transformer chaque lecture en écriture.
        sqlx::query(
            "UPDATE api_tokens SET last_used_at = now()
              WHERE id = $1
                AND (last_used_at IS NULL OR last_used_at < now() - interval '5 minutes')",
        )
        .bind(token_id)
        .execute(&state.db)
        .await?;

        Ok(AuthUser { user_id, token_id })
    }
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
