//! Le validateur WordMobile pour le navigateur (et Node), via WebAssembly.
//!
//! Interface volontairement minimale : du texte JSON entre, du texte JSON
//! sort. Le résultat a la forme `{ "ok": bool, "issues": [{ "path", "code",
//! "message" }] }`, identique à celle de l'API du serveur.

#![forbid(unsafe_code)]

use wasm_bindgen::prelude::*;

/// Valide un design (texte JSON) et renvoie le rapport en texte JSON.
#[wasm_bindgen]
pub fn validate(input: &str) -> String {
    let report = wordmobile_validator::validate_json(input);
    serde_json::to_string(&report).unwrap_or_else(|_| {
        // Impossible en pratique (structures simples) ; réponse sûre quand même.
        r#"{"ok":false,"issues":[{"path":"(racine)","code":"invalid_value","message":"erreur interne"}]}"#.to_string()
    })
}

/// Version du format acceptée.
#[wasm_bindgen(js_name = schemaVersion)]
pub fn schema_version() -> String {
    wordmobile_validator::SCHEMA_VERSION.to_string()
}
