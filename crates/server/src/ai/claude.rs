//! Appel à l'API Claude (Messages), en HTTP direct : il n'existe pas de
//! SDK officiel en Rust.
//!
//! - La clé reste sur le serveur (`ANTHROPIC_API_KEY`) : jamais dans
//!   l'éditeur, jamais dans les journaux.
//! - Modèle par défaut : `claude-opus-5-5`, réglable (`AI_MODEL`).
//! - Réflexion adaptative (toujours active sur ce modèle) ; l'effort est
//!   fixé explicitement (`AI_EFFORT`, `medium` par défaut).
//! - Repli automatique côté Anthropic si le modèle refuse une demande
//!   (`fallbacks: "default"`), désactivable par `AI_FALLBACKS=0`.
//! - Erreurs passagères (429, 5xx, 529, réseau) : nouvel essai espacé, en
//!   respectant `retry-after`. Les autres erreurs ne sont pas réessayées.

use std::time::Duration;

use serde_json::{json, Value};

use super::AiConfig;

/// Version de l'API Anthropic utilisée.
pub const API_VERSION: &str = "2026-10-21";
/// Fonction bêta du repli côté serveur.
pub const FALLBACK_BETA: &str = "server-side-fallback-2026-07-01";

/// Réponse utile de Claude.
#[derive(Debug, Clone)]
pub struct Reply {
    /// Texte de la réponse (blocs `text` mis bout à bout).
    pub text: String,
    /// Modèle qui a réellement répondu (le repli peut en changer).
    pub model: String,
    pub input_tokens: u64,
    pub output_tokens: u64,
}

/// Pourquoi l'appel n'a pas donné de réponse utilisable.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CallError {
    /// Le modèle (et son repli) a refusé la demande.
    Refused,
    /// Réponse coupée par la limite `max_tokens`.
    TooLong,
    /// Service saturé, en panne ou injoignable, même après nouveaux essais.
    Unavailable,
    /// Clé refusée, modèle inconnu, droits manquants : réglage à corriger.
    Misconfigured,
    /// Requête refusée pour une autre raison (taille, format).
    Rejected,
}

impl CallError {
    /// Code stable enregistré sur la tâche.
    pub fn code(&self) -> &'static str {
        match self {
            CallError::Refused => "ai_refused",
            CallError::TooLong => "ai_too_long",
            CallError::Unavailable => "ai_unavailable",
            CallError::Misconfigured => "ai_misconfigured",
            CallError::Rejected => "ai_rejected",
        }
    }
}

pub struct Claude {
    http: reqwest::Client,
}

impl Claude {
    pub fn new(cfg: &AiConfig) -> Self {
        let http = reqwest::Client::builder()
            .timeout(cfg.call_timeout)
            .connect_timeout(Duration::from_secs(10))
            // La clé ne doit jamais suivre une redirection vers un autre hôte.
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(concat!("wordmobile-server/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("client HTTP");
        Claude { http }
    }

    /// Corps de la requête Messages. `image` : un PNG en base64.
    pub fn body(cfg: &AiConfig, system: &str, user: &str, image: Option<&str>) -> Value {
        let content = match image {
            // L'image avant le texte : l'ordre conseillé par Anthropic.
            Some(data) => json!([
                { "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": data } },
                { "type": "text", "text": user },
            ]),
            None => json!(user),
        };
        let mut body = json!({
            "model": cfg.model,
            "max_tokens": cfg.max_tokens,
            // Consignes stables : mises en cache côté Anthropic (moins cher et
            // plus rapide à partir du deuxième appel).
            "system": [{ "type": "text", "text": system, "cache_control": { "type": "ephemeral" } }],
            "messages": [{ "role": "user", "content": content }],
            "output_config": { "effort": cfg.effort },
        });
        if cfg.fallbacks {
            body["fallbacks"] = json!("default");
        }
        body
    }

    /// Envoie une demande (un seul tour : consignes + message).
    pub async fn ask(
        &self,
        cfg: &AiConfig,
        system: &str,
        user: &str,
        image: Option<&str>,
    ) -> Result<Reply, CallError> {
        let body = Self::body(cfg, system, user, image);
        let url = format!("{}/v1/messages", cfg.base_url);
        let mut attempt = 0u32;
        loop {
            attempt += 1;
            let mut req = self
                .http
                .post(&url)
                .header("x-api-key", &cfg.api_key)
                .header("anthropic-version", API_VERSION)
                .json(&body);
            if cfg.fallbacks {
                req = req.header("anthropic-beta", FALLBACK_BETA);
            }
            let (retry, wait) = match req.send().await {
                Ok(res) => {
                    let status = res.status().as_u16();
                    let retry_after = res
                        .headers()
                        .get("retry-after")
                        .and_then(|v| v.to_str().ok())
                        .and_then(|v| v.trim().parse::<u64>().ok());
                    let request_id = res
                        .headers()
                        .get("request-id")
                        .and_then(|v| v.to_str().ok())
                        .map(str::to_owned);
                    if (200..300).contains(&status) {
                        match res.json::<Value>().await {
                            Ok(v) => return read_reply(&v),
                            Err(e) => {
                                tracing::warn!(error = %e.without_url(), "réponse de Claude illisible");
                                (true, None)
                            }
                        }
                    } else {
                        // Message d'erreur d'Anthropic (jamais la clé) pour le journal.
                        let detail = res.json::<Value>().await.ok().and_then(|v| {
                            v["error"]["message"]
                                .as_str()
                                .map(|s| s.chars().take(300).collect::<String>())
                        });
                        match status {
                            401 | 403 | 404 => {
                                tracing::error!(
                                    status,
                                    ?detail,
                                    ?request_id,
                                    "API Claude : réglage refusé (clé ou modèle)"
                                );
                                return Err(CallError::Misconfigured);
                            }
                            408 | 409 | 429 | 500..=599 => {
                                tracing::warn!(
                                    status,
                                    ?detail,
                                    ?request_id,
                                    attempt,
                                    "API Claude indisponible"
                                );
                                (true, retry_after)
                            }
                            _ => {
                                tracing::error!(
                                    status,
                                    ?detail,
                                    ?request_id,
                                    "API Claude : requête refusée"
                                );
                                return Err(CallError::Rejected);
                            }
                        }
                    }
                }
                Err(e) => {
                    // Sans l'URL : rien de secret, mais inutile dans le journal.
                    tracing::warn!(error = %e.without_url(), attempt, "API Claude injoignable");
                    (true, None)
                }
            };
            if !retry || attempt >= cfg.max_tries {
                return Err(CallError::Unavailable);
            }
            let backoff = wait
                .map(|s| Duration::from_secs(s.min(30)))
                .unwrap_or_else(|| cfg.backoff * 2u32.pow(attempt - 1));
            tokio::time::sleep(backoff).await;
        }
    }
}

/// Lit une réponse 200 : vérifie `stop_reason` avant le contenu.
pub fn read_reply(json: &Value) -> Result<Reply, CallError> {
    match json["stop_reason"].as_str() {
        Some("end_turn") | Some("stop_sequence") => {}
        Some("refusal") => {
            tracing::info!(category = ?json["stop_details"]["category"].as_str(), "Claude a refusé la demande");
            return Err(CallError::Refused);
        }
        Some("max_tokens") | Some("model_context_window_exceeded") => {
            return Err(CallError::TooLong)
        }
        other => {
            tracing::warn!(stop_reason = ?other, "fin de réponse inattendue");
            return Err(CallError::Rejected);
        }
    }
    let text: String = json["content"]
        .as_array()
        .map(|blocks| {
            blocks
                .iter()
                .filter(|b| b["type"] == "text")
                .filter_map(|b| b["text"].as_str())
                .collect::<Vec<_>>()
                .join("")
        })
        .unwrap_or_default();
    let usage = &json["usage"];
    let n = |k: &str| usage[k].as_u64().unwrap_or(0);
    Ok(Reply {
        text,
        model: json["model"]
            .as_str()
            .unwrap_or_default()
            .chars()
            .take(100)
            .collect(),
        input_tokens: n("input_tokens")
            + n("cache_creation_input_tokens")
            + n("cache_read_input_tokens"),
        output_tokens: n("output_tokens"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stop_reason_is_checked_before_content() {
        let ok = json!({
            "model": "claude-opus-5-5",
            "stop_reason": "end_turn",
            "content": [
                { "type": "thinking", "thinking": "" },
                { "type": "text", "text": "{\"a\":" },
                { "type": "text", "text": "1}" }
            ],
            "usage": { "input_tokens": 10, "cache_read_input_tokens": 90, "output_tokens": 5 }
        });
        let r = read_reply(&ok).unwrap();
        assert_eq!(r.text, "{\"a\":1}");
        assert_eq!(r.input_tokens, 100);
        assert_eq!(r.output_tokens, 5);

        let refused = json!({ "stop_reason": "refusal", "stop_details": { "category": "cyber" }, "content": [] });
        assert_eq!(read_reply(&refused).unwrap_err(), CallError::Refused);
        let cut =
            json!({ "stop_reason": "max_tokens", "content": [{ "type": "text", "text": "{" }] });
        assert_eq!(read_reply(&cut).unwrap_err(), CallError::TooLong);
    }

    #[test]
    fn an_image_comes_before_the_text() {
        let cfg = AiConfig::for_tests("http://127.0.0.1:1");
        let b = Claude::body(&cfg, "c", "d", Some("iVBO"));
        let content = &b["messages"][0]["content"];
        assert_eq!(content[0]["type"], "image");
        assert_eq!(content[0]["source"]["media_type"], "image/png");
        assert_eq!(content[0]["source"]["data"], "iVBO");
        assert_eq!(content[1], json!({ "type": "text", "text": "d" }));
    }

    #[test]
    fn body_uses_effort_cache_and_fallbacks() {
        let mut cfg = AiConfig::for_tests("http://127.0.0.1:1");
        let b = Claude::body(&cfg, "consignes", "demande", None);
        assert_eq!(b["messages"][0]["content"], "demande");
        assert_eq!(b["model"], "claude-opus-5-5");
        assert_eq!(b["output_config"]["effort"], "medium");
        assert_eq!(b["fallbacks"], "default");
        assert_eq!(b["system"][0]["cache_control"]["type"], "ephemeral");
        // Ni réflexion désactivée, ni température : refusées par ce modèle.
        assert!(b.get("thinking").is_none());
        assert!(b.get("temperature").is_none());
        cfg.fallbacks = false;
        assert!(Claude::body(&cfg, "c", "d", None)
            .get("fallbacks")
            .is_none());
    }
}
