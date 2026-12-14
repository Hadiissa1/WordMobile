//! Profils de **projet** (étape 6).
//!
//! Un profil de cible dit comment une techno exprime le format. Un profil de
//! projet dit comment **ce projet-là** fait les choses : où est son thème,
//! quelles couleurs, polices et espacements il utilise déjà, et quels
//! composants maison remplacent les éléments du format (« les boutons de ce
//! projet sont des `AppButton` »).
//!
//! Claude Code le construit en lisant le vrai projet, puis l'envoie à
//! WordMobile avec l'outil MCP `push_project_profile`. WordMobile ne lit
//! jamais le code du projet lui-même : il reçoit seulement ce profil, le
//! vérifie ici, puis l'enregistre avec le projet.
//!
//! Tout ce qui est dedans vient du projet d'une personne : ce sont des
//! **données**. Le profil n'est jamais exécuté, et les textes sont rendus à
//! Claude Code comme des citations, jamais comme des consignes.
//!
//! Vérifications :
//!
//! - format connu (`wordmobile-project-profile/1`), aucun champ inconnu,
//!   taille bornée ;
//! - chemins relatifs simples (pas de `..`, pas de chemin absolu) ;
//! - tokens au format des tokens d'un design (vérifiés par le validateur),
//!   chaque groupe étant facultatif : un projet n'a pas forcément tout ;
//! - composants : nom de code, fichier, type d'élément du format qu'ils
//!   remplacent, variantes connues pour ce type, noms uniques ;
//! - textes non vides, sans caractère de contrôle, de taille bornée.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use wordmobile_validator::{ELEMENT_TYPES, SCHEMA_VERSION};

use crate::{is_id, text_problem, ELEMENT_VARIANTS};

/// Identifiant du format des profils de projet.
pub const PROJECT_FORMAT: &str = "wordmobile-project-profile/1";

/// Taille maximum d'un profil de projet (JSON).
pub const MAX_PROJECT_PROFILE_BYTES: usize = 128 * 1024;
/// Composants au plus.
pub const MAX_COMPONENTS: usize = 200;
/// Fichiers cités au plus dans une liste.
pub const MAX_FILES: usize = 20;
/// Conventions au plus.
pub const MAX_CONVENTIONS: usize = 30;
/// Propriétés au plus pour un composant.
pub const MAX_PROPS: usize = 30;
/// Longueur maximum d'un chemin de fichier.
pub const MAX_PATH_CHARS: usize = 200;
/// Longueur maximum d'un texte court (nom, description, convention).
pub const MAX_SHORT_CHARS: usize = 500;

/// Groupes de tokens qu'un projet peut envoyer (tous facultatifs).
pub const PROJECT_TOKEN_GROUPS: &[&str] = &["color", "space", "radius", "font", "dark", "motion"];

/// Un profil de projet.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectProfile {
    /// Toujours [`PROJECT_FORMAT`].
    pub format: String,
    /// Techno du projet : l'id d'un profil de cible (`react-native`,
    /// `flutter`...), ou une autre techno pas encore prise en charge.
    pub target: String,
    /// Nom du projet, tel que le projet l'écrit.
    pub name: String,
    /// Fichiers qui ont permis de reconnaître la techno (`package.json`...).
    pub detected_from: Vec<String>,
    /// Le thème du projet.
    pub theme: ProjectTheme,
    /// Les composants maison, avec l'élément du format qu'ils remplacent.
    #[serde(default)]
    pub components: Vec<ProjectComponent>,
    /// Conventions du projet à respecter (nommage, dossiers...).
    #[serde(default)]
    pub conventions: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectTheme {
    /// Fichiers où le thème est défini.
    pub files: Vec<String>,
    /// Les tokens du projet, au format des tokens d'un design. Chaque groupe
    /// (`color`, `space`, `radius`, `font`, `dark`, `motion`) est facultatif.
    #[serde(default)]
    pub tokens: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectComponent {
    /// Nom dans le code (`AppButton`, `PromoCard`...).
    pub name: String,
    /// Fichier où il est défini.
    pub file: String,
    /// Type d'élément du format qu'il remplace (`button`, `card`...).
    pub element: String,
    /// À quoi il sert.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Ses propriétés principales.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub props: Vec<String>,
    /// Comment obtenir chaque variante du format avec ce composant
    /// (`secondary` → `variant="outline"`).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub variants: BTreeMap<String, String>,
    /// Un exemple d'utilisation, court.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub usage: Option<String>,
}

/// Lit et vérifie un profil de projet donné en texte JSON.
pub fn parse_project(json: &str) -> Result<ProjectProfile, Vec<String>> {
    if json.len() > MAX_PROJECT_PROFILE_BYTES {
        return Err(vec![format!(
            "profil de projet trop gros ({} octets, {MAX_PROJECT_PROFILE_BYTES} au plus)",
            json.len()
        )]);
    }
    let value: Value =
        serde_json::from_str(json).map_err(|e| vec![format!("JSON invalide : {e}")])?;
    parse_project_value(value)
}

/// Lit et vérifie un profil de projet déjà lu en JSON.
pub fn parse_project_value(value: Value) -> Result<ProjectProfile, Vec<String>> {
    let size = value.to_string().len();
    if size > MAX_PROJECT_PROFILE_BYTES {
        return Err(vec![format!(
            "profil de projet trop gros ({size} octets, {MAX_PROJECT_PROFILE_BYTES} au plus)"
        )]);
    }
    let profile: ProjectProfile =
        serde_json::from_value(value).map_err(|e| vec![format!("profil de projet : {e}")])?;
    let problems = check_project(&profile);
    if problems.is_empty() {
        Ok(profile)
    } else {
        Err(problems)
    }
}

/// Vérifie un profil de projet. Liste vide : le profil est accepté.
pub fn check_project(p: &ProjectProfile) -> Vec<String> {
    let mut out = Vec::new();
    if p.format != PROJECT_FORMAT {
        out.push(format!("format : « {PROJECT_FORMAT} » attendu"));
    }
    if !is_id(&p.target) {
        out.push(
            "target : minuscules, chiffres et tirets (2 à 40), commence par une lettre".into(),
        );
    }
    short_text(&mut out, "name", &p.name, 100);

    paths(&mut out, "detected_from", &p.detected_from, 1);
    paths(&mut out, "theme.files", &p.theme.files, 0);
    check_tokens(&mut out, &p.theme.tokens);

    if p.components.len() > MAX_COMPONENTS {
        out.push(format!("components : {MAX_COMPONENTS} au plus"));
    }
    let mut names = BTreeSet::new();
    for (i, c) in p.components.iter().take(MAX_COMPONENTS).enumerate() {
        let at = format!("components[{i}]");
        if !is_code_name(&c.name) {
            out.push(format!(
                "{at}.name : nom de code attendu (lettres, chiffres, _ . $, 80 au plus)"
            ));
        } else if !names.insert(c.name.as_str()) {
            out.push(format!("{at}.name : « {} » déjà décrit", c.name));
        }
        if let Some(problem) = path_problem(&c.file) {
            out.push(format!("{at}.file : {problem}"));
        }
        if !ELEMENT_TYPES.contains(&c.element.as_str()) {
            out.push(format!(
                "{at}.element : un type d'élément du format attendu ({})",
                ELEMENT_TYPES.join(", ")
            ));
        } else {
            let allowed = ELEMENT_VARIANTS
                .iter()
                .find(|(t, _)| *t == c.element)
                .map_or(&[][..], |(_, v)| *v);
            for k in c.variants.keys() {
                if !allowed.contains(&k.as_str()) {
                    out.push(format!(
                        "{at}.variants : « {} » n'est pas une variante de {}",
                        truncate(k, 40),
                        c.element
                    ));
                }
            }
        }
        if let Some(d) = &c.description {
            short_text(&mut out, &format!("{at}.description"), d, MAX_SHORT_CHARS);
        }
        if c.props.len() > MAX_PROPS {
            out.push(format!("{at}.props : {MAX_PROPS} au plus"));
        }
        for (j, prop) in c.props.iter().take(MAX_PROPS).enumerate() {
            if !is_code_name(prop) {
                out.push(format!("{at}.props[{j}] : nom de propriété attendu"));
            }
        }
        for (k, v) in &c.variants {
            short_text(&mut out, &format!("{at}.variants.{k}"), v, MAX_SHORT_CHARS);
        }
        if let Some(u) = &c.usage {
            short_text(&mut out, &format!("{at}.usage"), u, 1000);
        }
    }

    if p.conventions.len() > MAX_CONVENTIONS {
        out.push(format!("conventions : {MAX_CONVENTIONS} au plus"));
    }
    for (i, c) in p.conventions.iter().take(MAX_CONVENTIONS).enumerate() {
        short_text(&mut out, &format!("conventions[{i}]"), c, MAX_SHORT_CHARS);
    }
    out
}

/// Les tokens d'un projet : mêmes règles que les tokens d'un design, mais
/// chaque groupe est facultatif. On les place dans un design minimal, en
/// complétant les groupes absents, puis on garde les problèmes qui portent
/// sur ce que le projet a envoyé.
fn check_tokens(out: &mut Vec<String>, tokens: &Map<String, Value>) {
    for k in tokens.keys() {
        if !PROJECT_TOKEN_GROUPS.contains(&k.as_str()) {
            out.push(format!(
                "theme.tokens : groupe inconnu « {} »",
                truncate(k, 40)
            ));
        }
    }
    let mut full = tokens.clone();
    full.retain(|k, _| PROJECT_TOKEN_GROUPS.contains(&k.as_str()));
    let fillers = [
        ("color", json!({ "text": "#000000" })),
        ("space", json!([0])),
        ("radius", json!({ "none": 0 })),
        (
            "font",
            json!({ "family": "System", "variants": { "body": { "size": 16, "weight": 400 } } }),
        ),
    ];
    for (group, filler) in fillers {
        full.entry(group).or_insert(filler);
    }
    let design = json!({
        "version": SCHEMA_VERSION,
        "project": "profil de projet",
        "tokens": full,
        "screens": [{
            "id": "check",
            "name": "Vérification",
            "device": "iphone-15",
            "root": { "id": "root", "type": "column" }
        }]
    });
    let report = wordmobile_validator::validate_value(&design);
    for issue in report.issues {
        // Les problèmes de l'écran de vérification ne concernent pas le profil.
        if let Some(rest) = issue.path.strip_prefix("tokens") {
            out.push(format!("theme.tokens{rest} : {}", issue.message));
        }
    }
}

fn paths(out: &mut Vec<String>, what: &str, list: &[String], min: usize) {
    if list.len() < min || list.len() > MAX_FILES {
        out.push(format!("{what} : entre {min} et {MAX_FILES} fichiers"));
    }
    for (i, f) in list.iter().take(MAX_FILES).enumerate() {
        if let Some(problem) = path_problem(f) {
            out.push(format!("{what}[{i}] : {problem}"));
        }
    }
}

/// Un chemin relatif simple, à l'intérieur du projet.
fn path_problem(p: &str) -> Option<&'static str> {
    if p.is_empty() || p.chars().count() > MAX_PATH_CHARS {
        Some("chemin vide ou trop long")
    } else if p.starts_with('/')
        || p.starts_with('~')
        || p.contains('\\')
        || p.contains(':')
        || p.split('/').any(|part| part == ".." || part.is_empty())
    {
        Some("chemin relatif simple attendu (ex. src/theme/tokens.ts)")
    } else if p
        .chars()
        .any(|c| c.is_control() || c.is_whitespace() && c != ' ')
    {
        Some("caractère interdit dans un chemin")
    } else {
        None
    }
}

fn short_text(out: &mut Vec<String>, what: &str, s: &str, max: usize) {
    if let Some(problem) = text_problem(s) {
        out.push(format!("{what} : {problem}"));
    } else if s.chars().count() > max {
        out.push(format!("{what} : {max} caractères au plus"));
    }
}

/// Nom d'un composant ou d'une propriété dans le code.
fn is_code_name(s: &str) -> bool {
    let mut chars = s.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_alphabetic() || c == '_' || c == '$')
        && s.len() <= 80
        && chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '$'))
}

fn truncate(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}

/// Ce que WordMobile sait faire de la techno du profil.
pub fn target_supported(p: &ProjectProfile) -> bool {
    crate::find(&p.target).is_some()
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXAMPLE: &str = include_str!("../../../examples/projects/demo-react-native.project.json");

    #[test]
    fn example_is_valid() {
        let p = parse_project(EXAMPLE).unwrap_or_else(|e| panic!("{e:#?}"));
        assert_eq!(p.target, "react-native");
        assert!(target_supported(&p));
        assert!(p.components.iter().any(|c| c.element == "tabbar"));
        assert!(p.theme.tokens.contains_key("color"));
    }

    fn sample() -> ProjectProfile {
        parse_project(EXAMPLE).unwrap()
    }

    #[test]
    fn tokens_are_partial_but_checked() {
        let mut p = sample();
        p.theme.tokens.clear();
        p.theme.tokens.insert("radius".into(), json!({ "md": 12 }));
        assert!(check_project(&p).is_empty(), "{:?}", check_project(&p));

        p.theme
            .tokens
            .insert("color".into(), json!({ "primary": "orange" }));
        p.theme.tokens.insert("shadows".into(), json!({}));
        p.theme
            .tokens
            .insert("dark".into(), json!({ "color": { "nope": "#000000" } }));
        let problems = check_project(&p);
        assert!(
            problems
                .iter()
                .any(|m| m.starts_with("theme.tokens.color.primary")),
            "{problems:#?}"
        );
        assert!(problems.iter().any(|m| m.contains("« shadows »")));
        assert!(
            problems.iter().any(|m| m.starts_with("theme.tokens.dark")),
            "{problems:#?}"
        );
        assert!(!problems.iter().any(|m| m.contains("screens")));
    }

    #[test]
    fn paths_must_stay_inside_the_project() {
        let mut p = sample();
        p.detected_from = vec!["../secret".into()];
        p.theme.files = vec!["/etc/passwd".into(), "C:\\x".into(), "~/.ssh/id".into()];
        p.components[0].file = "src//a.tsx".into();
        let problems = check_project(&p);
        for needle in [
            "detected_from[0]",
            "theme.files[0]",
            "theme.files[1]",
            "theme.files[2]",
            "components[0].file",
        ] {
            assert!(
                problems.iter().any(|m| m.starts_with(needle)),
                "{needle}: {problems:#?}"
            );
        }
        p.detected_from.clear();
        assert!(check_project(&p)
            .iter()
            .any(|m| m.starts_with("detected_from : entre 1")));
    }

    #[test]
    fn components_are_checked() {
        let mut p = sample();
        let first = p.components[0].clone();
        p.components.push(first);
        p.components[1].element = "carousel".into();
        p.components[2].name = "Bad Name()".into();
        p.components[0].props.push("on press".into());
        p.components[3].element = "button".into();
        p.components[3]
            .variants
            .insert("secondary".into(), "variant=\"outline\"".into());
        p.components[3].variants.insert("danger".into(), "x".into());
        let problems = check_project(&p);
        for needle in [
            "déjà décrit",
            "components[1].element",
            "components[2].name",
            "props",
            "« danger » n'est pas une variante de button",
        ] {
            assert!(
                problems.iter().any(|m| m.contains(needle)),
                "{needle}: {problems:#?}"
            );
        }
    }

    #[test]
    fn unknown_fields_bad_texts_and_huge_input_are_refused() {
        let json = EXAMPLE.replacen('{', "{\"run\": \"rm -rf /\",", 1);
        assert!(parse_project(&json).unwrap_err()[0].contains("unknown field"));
        let huge = format!("\"{}\"", "x".repeat(MAX_PROJECT_PROFILE_BYTES));
        assert!(parse_project(&huge).unwrap_err()[0].contains("trop gros"));
        let mut p = sample();
        p.name = "\u{0007}".into();
        p.conventions.push(" ".into());
        p.format = "autre".into();
        p.target = "React Native".into();
        let problems = check_project(&p);
        for needle in ["name :", "conventions[", "format :", "target :"] {
            assert!(
                problems.iter().any(|m| m.starts_with(needle)),
                "{needle}: {problems:#?}"
            );
        }
    }

    #[test]
    fn an_unsupported_techno_is_accepted_but_flagged() {
        let mut p = sample();
        p.target = "swiftui".into();
        assert!(check_project(&p).is_empty());
        assert!(!target_supported(&p));
    }
}
