//! Exemples de données réelles du projet (étape 19).
//!
//! Claude Code lit quelques enregistrements du vrai projet (produits,
//! articles, messages...) et les envoie avec l'outil MCP `push_sample_data`.
//! L'éditeur en remplit les écrans pour montrer ce que des textes d'exemple
//! bien choisis cachent : noms très longs, prix à rallonge, images absentes.
//!
//! Ces valeurs restent **hors du design** : elles ne sont ni dans le fichier
//! exporté, ni dans les demandes à l'IA, ni dans le brief de Claude Code, qui
//! ne reçoit que des mesures ([`stats`]).
//!
//! Vérifications : format connu, aucun champ inconnu, noms simples, chaque
//! valeur est un texte (déjà mis en forme comme dans l'application) ou `null`,
//! nombres et tailles bornés.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use wordmobile_validator::{is_bind_name, MAX_BIND_CHARS};

use crate::text_problem;

/// Identifiant du format.
pub const SAMPLE_FORMAT: &str = "wordmobile-sample-data/1";
/// Taille maximum d'un envoi (JSON).
pub const MAX_SAMPLE_BYTES: usize = 128 * 1024;
pub const MAX_COLLECTIONS: usize = 10;
pub const MAX_FIELDS: usize = 30;
pub const MAX_ITEMS: usize = 50;
/// Longueur maximum d'une valeur.
pub const MAX_VALUE_CHARS: usize = 2000;
/// Longueur maximum d'un libellé ou d'une origine.
const MAX_LABEL_CHARS: usize = 200;
/// Problèmes relevés au plus : au-delà, l'envoi est à refaire de toute façon.
const MAX_PROBLEMS: usize = 50;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SampleData {
    /// Toujours [`SAMPLE_FORMAT`].
    pub format: String,
    pub collections: Vec<Collection>,
}

/// Un jeu d'exemples de la même sorte.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Collection {
    /// Nom cité par le design (`bind.collection`).
    pub name: String,
    /// Nom lisible (« Produits »).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// D'où viennent ces données dans le projet (fichier, hook, route d'API).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    pub fields: Vec<Field>,
    /// Un champ absent vaut `null` : la donnée manque.
    pub items: Vec<BTreeMap<String, Option<String>>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Field {
    /// Nom cité par le design (`bind.field`).
    pub name: String,
    #[serde(default)]
    pub kind: FieldKind,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FieldKind {
    #[default]
    Text,
    /// La valeur est l'adresse ou le fichier de l'image ; WordMobile ne la charge pas.
    Image,
}

/// Lit et vérifie un envoi donné en texte JSON.
pub fn parse_sample(json: &str) -> Result<SampleData, Vec<String>> {
    if json.len() > MAX_SAMPLE_BYTES {
        return Err(too_big(json.len()));
    }
    let value = serde_json::from_str(json).map_err(|e| vec![format!("JSON invalide : {e}")])?;
    parse_sample_value(value)
}

/// Lit et vérifie un envoi déjà lu en JSON.
pub fn parse_sample_value(value: Value) -> Result<SampleData, Vec<String>> {
    let size = value.to_string().len();
    if size > MAX_SAMPLE_BYTES {
        return Err(too_big(size));
    }
    let data: SampleData = serde_json::from_value(value).map_err(|e| {
        vec![format!(
            "données : {e} (chaque valeur est un texte, tel que l'application l'affiche, ou null)"
        )]
    })?;
    let problems = check_sample(&data);
    if problems.is_empty() {
        Ok(data)
    } else {
        Err(problems)
    }
}

fn too_big(size: usize) -> Vec<String> {
    vec![format!(
        "données trop grosses ({size} octets, {MAX_SAMPLE_BYTES} au plus) : envoyez moins d'exemples"
    )]
}

/// Vérifie un envoi. Liste vide : il est accepté.
pub fn check_sample(data: &SampleData) -> Vec<String> {
    let mut out = Vec::new();
    if data.format != SAMPLE_FORMAT {
        out.push(format!("format : « {SAMPLE_FORMAT} » attendu"));
    }
    if !(1..=MAX_COLLECTIONS).contains(&data.collections.len()) {
        out.push(format!("collections : entre 1 et {MAX_COLLECTIONS}"));
    }
    let mut names = BTreeSet::new();
    for (i, c) in data.collections.iter().take(MAX_COLLECTIONS).enumerate() {
        let at = format!("collections[{i}]");
        name(&mut out, &format!("{at}.name"), &c.name, &mut names);
        for (key, text) in [("label", &c.label), ("source", &c.source)] {
            let Some(text) = text else { continue };
            if let Some(problem) = text_problem(text) {
                out.push(format!("{at}.{key} : {problem}"));
            } else if text.chars().count() > MAX_LABEL_CHARS {
                out.push(format!("{at}.{key} : {MAX_LABEL_CHARS} caractères au plus"));
            }
        }
        if !(1..=MAX_FIELDS).contains(&c.fields.len()) {
            out.push(format!("{at}.fields : entre 1 et {MAX_FIELDS}"));
        }
        let mut fields = BTreeSet::new();
        for (j, f) in c.fields.iter().take(MAX_FIELDS).enumerate() {
            name(
                &mut out,
                &format!("{at}.fields[{j}].name"),
                &f.name,
                &mut fields,
            );
        }
        if !(1..=MAX_ITEMS).contains(&c.items.len()) {
            out.push(format!("{at}.items : entre 1 et {MAX_ITEMS} exemples"));
        }
        for (j, item) in c.items.iter().take(MAX_ITEMS).enumerate() {
            for (key, value) in item {
                if out.len() >= MAX_PROBLEMS {
                    return out;
                }
                let shown: String = key.chars().take(40).collect();
                if !fields.contains(key.as_str()) {
                    out.push(format!(
                        "{at}.items[{j}] : « {shown} » n'est pas dans fields"
                    ));
                }
                let Some(value) = value else { continue };
                if value.chars().count() > MAX_VALUE_CHARS {
                    out.push(format!(
                        "{at}.items[{j}].{shown} : {MAX_VALUE_CHARS} caractères au plus"
                    ));
                } else if value.chars().any(|c| c.is_control() && c != '\n') {
                    out.push(format!(
                        "{at}.items[{j}].{shown} : caractère de contrôle interdit"
                    ));
                }
            }
        }
    }
    out
}

fn name<'a>(out: &mut Vec<String>, at: &str, s: &'a str, seen: &mut BTreeSet<&'a str>) {
    if !is_bind_name(s) {
        out.push(format!(
            "{at} : lettres, chiffres, _ et - attendus ({MAX_BIND_CHARS} au plus)"
        ));
    } else if !seen.insert(s) {
        out.push(format!("{at} : « {s} » déjà utilisé"));
    }
}

/// Ce que les exemples disent d'un champ, sans en citer aucun.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FieldStats {
    pub kind: FieldKind,
    pub items: usize,
    /// Exemples où la donnée manque (`null` ou texte vide).
    pub missing: usize,
    /// Caractères du texte présent le plus court et du plus long.
    pub shortest: usize,
    pub longest: usize,
}

/// Mesures d'un champ ; `None` si le jeu ou le champ n'existe pas.
pub fn stats(data: &SampleData, collection: &str, field: &str) -> Option<FieldStats> {
    let c = data.collections.iter().find(|c| c.name == collection)?;
    let kind = c.fields.iter().find(|f| f.name == field)?.kind;
    let lengths: Vec<usize> = c
        .items
        .iter()
        .filter_map(|item| item.get(field)?.as_deref())
        .filter(|v| !v.trim().is_empty())
        .map(|v| v.chars().count())
        .collect();
    Some(FieldStats {
        kind,
        items: c.items.len(),
        missing: c.items.len() - lengths.len(),
        shortest: lengths.iter().copied().min().unwrap_or(0),
        longest: lengths.iter().copied().max().unwrap_or(0),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn products() -> Value {
        json!({
            "format": SAMPLE_FORMAT,
            "collections": [{
                "name": "products",
                "label": "Produits",
                "source": "src/api/products.ts",
                "fields": [{ "name": "name" }, { "name": "photo", "kind": "image" }],
                "items": [
                    { "name": "Sac", "photo": "sac.jpg" },
                    { "name": "Été indien", "photo": null },
                    { "name": "" }
                ]
            }]
        })
    }

    #[test]
    fn accepts_samples_and_measures_them() {
        let data = parse_sample(&products().to_string()).unwrap();
        let name = stats(&data, "products", "name").unwrap();
        assert_eq!((name.items, name.missing), (3, 1));
        assert_eq!((name.shortest, name.longest), (3, 10));
        let photo = stats(&data, "products", "photo").unwrap();
        assert_eq!((photo.kind, photo.missing), (FieldKind::Image, 2));
        assert_eq!(stats(&data, "products", "price"), None);
        assert_eq!(stats(&data, "orders", "name"), None);
    }

    #[test]
    fn refuses_what_it_does_not_know() {
        let refused = |change: &dyn Fn(&mut Value), expected: &str| {
            let mut v = products();
            change(&mut v);
            let problems = parse_sample_value(v).unwrap_err().join(" ; ");
            assert!(problems.contains(expected), "{expected} : {problems}");
        };
        refused(&|v| v["format"] = json!("autre"), "format");
        refused(&|v| v["collections"] = json!([]), "entre 1 et 10");
        refused(&|v| v["script"] = json!("x"), "unknown field");
        let first = |v: &mut Value, key: &str, new: Value| v["collections"][0][key] = new;
        refused(
            &|v| first(v, "name", json!("mes produits")),
            "collections[0].name",
        );
        refused(&|v| first(v, "items", json!([])), "entre 1 et 50");
        refused(
            &|v| first(v, "items", json!([{ "prix": "3" }])),
            "« prix » n'est pas dans fields",
        );
        refused(
            &|v| first(v, "items", json!([{ "name": 3 }])),
            "chaque valeur est un texte",
        );
        refused(
            &|v| first(v, "items", json!([{ "name": "a\u{7}" }])),
            "caractère de contrôle",
        );
        refused(
            &|v| {
                first(
                    v,
                    "items",
                    json!([{ "name": "a".repeat(MAX_VALUE_CHARS + 1) }]),
                )
            },
            "2000 caractères au plus",
        );
        refused(
            &|v| first(v, "fields", json!([{ "name": "name" }, { "name": "name" }])),
            "déjà utilisé",
        );
        let big = " ".repeat(MAX_SAMPLE_BYTES + 1);
        assert!(parse_sample(&big).unwrap_err()[0].contains("trop grosses"));
    }
}
