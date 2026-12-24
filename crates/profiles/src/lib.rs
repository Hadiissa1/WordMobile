//! Profils de cible WordMobile (étape 3).
//!
//! Un **profil de cible** dit comment une techno (React Native, Flutter...)
//! exprime chaque élément, chaque règle de mise en page et chaque style du
//! format de design. Claude Code le reçoit avec le design, puis écrit le code
//! dans la techno du projet.
//!
//! Un profil est un fichier **JSON de données** : WordMobile ne l'exécute
//! jamais. Il est vérifié par [`check`] avant d'être servi :
//!
//! - format connu (`wordmobile-target-profile/3`), aucun champ inconnu ;
//! - **couverture complète** : chaque type d'élément du validateur, chaque
//!   variante (boutons, champs, images), chaque règle de mise en page et
//!   chaque propriété de style et chaque animation (effets, courbes) a une
//!   correspondance, ni plus ni moins ;
//! - textes non vides, sans caractère de contrôle, de taille bornée ; liens
//!   en `https://` uniquement.
//!
//! Les profils fournis avec WordMobile sont dans `targets/` et embarqués dans
//! le binaire ([`builtin`]) : aucun fichier n'est lu sur le disque au moment
//! de servir une requête. `catalog.json` donne leur ordre et dit lesquels ont
//! été essayés dans une vraie application ([`tested`], étape 21).

use std::collections::BTreeMap;
use std::sync::OnceLock;

pub mod project;
pub use project::{
    check_project, parse_project, parse_project_value, ProjectComponent, ProjectProfile,
    ProjectTheme, MAX_PROJECT_PROFILE_BYTES, PROJECT_FORMAT,
};
pub mod sample;
pub use sample::{
    parse_sample, parse_sample_value, FieldKind, SampleData, MAX_SAMPLE_BYTES, SAMPLE_FORMAT,
};

use serde::{Deserialize, Serialize};
use wordmobile_validator::{
    EASINGS, ELEMENT_TYPES, ENTER_EFFECTS, LOOP_EFFECTS, PRESS_EFFECTS, TRANSITIONS,
};

/// Identifiant du format des profils. `/2` ajoute la section `motion`
/// (animations du format de design 0.2), `/3` la section `navigation` (liens
/// entre écrans).
pub const FORMAT: &str = "wordmobile-target-profile/3";

/// Taille maximum d'un profil (JSON).
pub const MAX_PROFILE_BYTES: usize = 64 * 1024;
/// Taille maximum d'un texte d'un profil.
pub const MAX_TEXT_CHARS: usize = 2000;

/// Variantes à couvrir pour certains éléments : `(type, [variantes])`.
pub const ELEMENT_VARIANTS: &[(&str, &[&str])] = &[
    ("button", &["primary", "secondary", "ghost"]),
    ("input", &["text", "email", "password", "number", "search"]),
    ("image", &["cover", "contain"]),
];

/// Règles de mise en page à couvrir.
pub const LAYOUT_KEYS: &[&str] = &[
    "gap",
    "align.start",
    "align.center",
    "align.end",
    "align.stretch",
    "justify.start",
    "justify.center",
    "justify.end",
    "justify.between",
    "justify.around",
    "scroll",
    "size.fill",
    "size.hug",
    "flex",
];

/// Propriétés de style à couvrir (celles du format v0.1).
pub const STYLE_KEYS: &[&str] = &[
    "bg",
    "color",
    "radius",
    "padding",
    "margin",
    "border_width",
    "border_color",
    "width",
    "height",
    "opacity",
    "shadow.sm",
    "shadow.md",
    "shadow.lg",
];

/// Groupes de tokens à couvrir.
pub const TOKEN_KEYS: &[&str] = &["color", "space", "radius", "font", "dark", "motion"];

/// Clé de l'apparition en cascade dans `motion.effects`, en plus des effets
/// d'apparition et de toucher du validateur.
pub const STAGGER_KEY: &str = "stagger";

/// Un profil de cible.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TargetProfile {
    /// Toujours [`FORMAT`].
    pub format: String,
    /// Identifiant court : `react-native`, `flutter`...
    pub id: String,
    /// Nom lisible.
    pub name: String,
    /// Version du profil (`1.0.0`).
    pub version: String,
    /// Langage du code produit.
    pub language: String,
    /// Version minimum de la techno visée, et pourquoi.
    pub min_version: String,
    /// Comment reconnaître un projet de cette techno.
    pub detect: Vec<DetectRule>,
    /// Unité des tailles et conversion depuis les points du format.
    pub units: Units,
    /// Où et comment ranger les tokens du design.
    pub tokens: Tokens,
    /// Correspondance de chaque type d'élément.
    pub elements: BTreeMap<String, ElementMapping>,
    /// Correspondance de chaque règle de mise en page.
    pub layout: BTreeMap<String, String>,
    /// Correspondance de chaque propriété de style.
    pub style: BTreeMap<String, String>,
    /// Comment coder les animations du design.
    pub motion: MotionMapping,
    /// Comment coder les liens entre écrans.
    pub navigation: NavigationMapping,
    /// Comment prendre une capture de l'écran réel (aller-retour, étape 7).
    pub screenshot: Method,
    /// Quel outil de test visuel utiliser (contrat de design, étape 20).
    pub visual_tests: Method,
    /// Ce que la techno ne sait pas faire directement, et quoi faire.
    pub limits: Vec<Limit>,
    /// Règles d'accessibilité propres à la techno.
    pub accessibility: Vec<String>,
    /// Documentation officielle (https uniquement).
    pub docs: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DetectRule {
    /// Fichier à la racine du projet.
    pub file: String,
    /// Texte que ce fichier contient.
    pub contains: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Units {
    /// Nom de l'unité (`dp`, `pt`...).
    pub name: String,
    /// Combien d'unités pour un point du format.
    pub per_point: f64,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tokens {
    /// Où ranger les tokens si le projet n'a pas encore de thème.
    pub suggested_file: String,
    /// Comment exprimer chaque groupe : `color`, `space`, `radius`, `font`, `dark`.
    pub groups: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ElementMapping {
    /// Composant ou widget à utiliser.
    #[serde(rename = "use")]
    pub use_: String,
    /// Précisions (props, pièges).
    pub notes: String,
    /// Correspondance de chaque variante, pour les éléments qui en ont.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub variants: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MotionMapping {
    /// Bibliothèque ou API à utiliser, et version minimum.
    pub library: String,
    /// Chaque effet (`fade`, `fadeUp`... `pressScale`, `stagger`).
    pub effects: BTreeMap<String, String>,
    /// Chaque courbe des tokens de mouvement (`ease-out`, `spring`...).
    pub easings: BTreeMap<String, String>,
    /// Comment respecter le réglage « réduire les animations » du système.
    pub reduce_motion: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NavigationMapping {
    /// Bibliothèque ou API à utiliser.
    pub library: String,
    /// Chaque transition du format (`push`, `modal`, `fade`, `none`).
    pub transitions: BTreeMap<String, String>,
    /// Revenir à l'écran précédent.
    pub back: String,
    /// Barre d'onglets reliée à des écrans.
    pub tabs: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Method {
    pub tool: String,
    pub how: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Limit {
    pub topic: String,
    pub workaround: String,
}

/// Lit et vérifie un profil. Renvoie la liste des problèmes en cas de refus.
pub fn parse(json: &str) -> Result<TargetProfile, Vec<String>> {
    if json.len() > MAX_PROFILE_BYTES {
        return Err(vec![format!(
            "profil trop gros ({} octets, {MAX_PROFILE_BYTES} au plus)",
            json.len()
        )]);
    }
    let profile: TargetProfile =
        serde_json::from_str(json).map_err(|e| vec![format!("JSON invalide : {e}")])?;
    let problems = check(&profile);
    if problems.is_empty() {
        Ok(profile)
    } else {
        Err(problems)
    }
}

/// Vérifie un profil déjà lu. Liste vide : le profil est accepté.
pub fn check(p: &TargetProfile) -> Vec<String> {
    let mut out = Vec::new();
    if p.format != FORMAT {
        out.push(format!("format : « {FORMAT} » attendu"));
    }
    if !is_id(&p.id) {
        out.push("id : minuscules, chiffres et tirets (2 à 40), commence par une lettre".into());
    }
    if !is_version(&p.version) {
        out.push("version : de la forme 1.0.0".into());
    }
    if !(p.units.per_point.is_finite() && p.units.per_point > 0.0 && p.units.per_point <= 10.0) {
        out.push("units.per_point : nombre entre 0 et 10".into());
    }
    if p.detect.is_empty() || p.detect.len() > 10 {
        out.push("detect : entre 1 et 10 règles".into());
    }
    for (i, d) in p.detect.iter().enumerate() {
        if d.file.contains("..") || d.file.starts_with('/') || d.file.contains('\\') {
            out.push(format!("detect[{i}].file : chemin relatif simple attendu"));
        }
    }

    exact_keys(
        &mut out,
        "tokens.groups",
        p.tokens.groups.keys(),
        TOKEN_KEYS,
    );
    exact_keys(&mut out, "elements", p.elements.keys(), ELEMENT_TYPES);
    exact_keys(&mut out, "layout", p.layout.keys(), LAYOUT_KEYS);
    exact_keys(&mut out, "style", p.style.keys(), STYLE_KEYS);
    let effects: Vec<&str> = ENTER_EFFECTS
        .iter()
        .chain(PRESS_EFFECTS)
        .chain(LOOP_EFFECTS)
        .copied()
        .chain([STAGGER_KEY])
        .collect();
    exact_keys(
        &mut out,
        "motion.effects",
        p.motion.effects.keys(),
        &effects,
    );
    exact_keys(&mut out, "motion.easings", p.motion.easings.keys(), EASINGS);
    exact_keys(
        &mut out,
        "navigation.transitions",
        p.navigation.transitions.keys(),
        TRANSITIONS,
    );
    for (ty, mapping) in &p.elements {
        let expected = ELEMENT_VARIANTS
            .iter()
            .find(|(t, _)| t == ty)
            .map_or(&[][..], |(_, v)| *v);
        exact_keys(
            &mut out,
            &format!("elements.{ty}.variants"),
            mapping.variants.keys(),
            expected,
        );
    }

    if p.limits.len() > 50 || p.accessibility.len() > 50 || p.docs.len() > 20 {
        out.push("trop d'entrées dans limits, accessibility ou docs".into());
    }
    for url in &p.docs {
        if !url.starts_with("https://") || url.chars().any(char::is_whitespace) {
            out.push(format!("docs : lien https:// attendu ({url})"));
        }
    }
    for (path, text) in texts(p) {
        if let Some(problem) = text_problem(&text) {
            out.push(format!("{path} : {problem}"));
        }
    }
    out
}

fn exact_keys<'a>(
    out: &mut Vec<String>,
    what: &str,
    keys: impl Iterator<Item = &'a String>,
    expected: &[&str],
) {
    let keys: Vec<&String> = keys.collect();
    for k in &keys {
        if !expected.contains(&k.as_str()) {
            out.push(format!("{what} : clé inconnue « {k} »"));
        }
    }
    for e in expected {
        if !keys.iter().any(|k| k.as_str() == *e) {
            out.push(format!("{what} : « {e} » manque"));
        }
    }
}

/// Tous les textes du profil, avec leur chemin, pour les vérifier d'un coup.
fn texts(p: &TargetProfile) -> Vec<(String, String)> {
    let mut t: Vec<(String, String)> = vec![
        ("name".into(), p.name.clone()),
        ("language".into(), p.language.clone()),
        ("min_version".into(), p.min_version.clone()),
        ("units.name".into(), p.units.name.clone()),
        ("units.notes".into(), p.units.notes.clone()),
        (
            "tokens.suggested_file".into(),
            p.tokens.suggested_file.clone(),
        ),
        ("screenshot.tool".into(), p.screenshot.tool.clone()),
        ("screenshot.how".into(), p.screenshot.how.clone()),
        ("visual_tests.tool".into(), p.visual_tests.tool.clone()),
        ("visual_tests.how".into(), p.visual_tests.how.clone()),
    ];
    for (i, d) in p.detect.iter().enumerate() {
        t.push((format!("detect[{i}].file"), d.file.clone()));
        t.push((format!("detect[{i}].contains"), d.contains.clone()));
    }
    for (k, v) in &p.tokens.groups {
        t.push((format!("tokens.groups.{k}"), v.clone()));
    }
    for (k, m) in &p.elements {
        t.push((format!("elements.{k}.use"), m.use_.clone()));
        t.push((format!("elements.{k}.notes"), m.notes.clone()));
        for (vk, vv) in &m.variants {
            t.push((format!("elements.{k}.variants.{vk}"), vv.clone()));
        }
    }
    for (k, v) in &p.layout {
        t.push((format!("layout.{k}"), v.clone()));
    }
    for (k, v) in &p.style {
        t.push((format!("style.{k}"), v.clone()));
    }
    t.push(("motion.library".into(), p.motion.library.clone()));
    t.push((
        "motion.reduce_motion".into(),
        p.motion.reduce_motion.clone(),
    ));
    for (k, v) in &p.motion.effects {
        t.push((format!("motion.effects.{k}"), v.clone()));
    }
    for (k, v) in &p.motion.easings {
        t.push((format!("motion.easings.{k}"), v.clone()));
    }
    t.push(("navigation.library".into(), p.navigation.library.clone()));
    t.push(("navigation.back".into(), p.navigation.back.clone()));
    t.push(("navigation.tabs".into(), p.navigation.tabs.clone()));
    for (k, v) in &p.navigation.transitions {
        t.push((format!("navigation.transitions.{k}"), v.clone()));
    }
    for (i, l) in p.limits.iter().enumerate() {
        t.push((format!("limits[{i}].topic"), l.topic.clone()));
        t.push((format!("limits[{i}].workaround"), l.workaround.clone()));
    }
    for (i, a) in p.accessibility.iter().enumerate() {
        t.push((format!("accessibility[{i}]"), a.clone()));
    }
    t
}

pub(crate) fn text_problem(s: &str) -> Option<&'static str> {
    if s.trim().is_empty() {
        Some("texte vide")
    } else if s.chars().count() > MAX_TEXT_CHARS {
        Some("texte trop long")
    } else if s.chars().any(|c| c.is_control() && c != '\n') {
        Some("caractère de contrôle interdit")
    } else {
        None
    }
}

pub(crate) fn is_id(s: &str) -> bool {
    let b = s.as_bytes();
    (2..=40).contains(&b.len())
        && b[0].is_ascii_lowercase()
        && b.iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

fn is_version(s: &str) -> bool {
    let parts: Vec<&str> = s.split('.').collect();
    parts.len() == 3
        && parts
            .iter()
            .all(|p| !p.is_empty() && p.len() <= 5 && p.bytes().all(|c| c.is_ascii_digit()))
}

/// Les profils fournis avec WordMobile, dans l'ordre d'affichage.
const BUILTIN_SOURCES: &[(&str, &str)] = &[
    ("react-native", include_str!("../targets/react-native.json")),
    ("flutter", include_str!("../targets/flutter.json")),
    ("swiftui", include_str!("../targets/swiftui.json")),
    (
        "jetpack-compose",
        include_str!("../targets/jetpack-compose.json"),
    ),
    (
        "kotlin-multiplatform",
        include_str!("../targets/kotlin-multiplatform.json"),
    ),
    ("dotnet-maui", include_str!("../targets/dotnet-maui.json")),
    ("ionic", include_str!("../targets/ionic.json")),
];

/// Ce qu'on sait d'un profil du catalogue. Écrit dans `catalog.json`, pas
/// dans le profil : un profil ne se déclare pas essayé lui-même.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct CatalogEntry {
    id: String,
    /// Dossier du dépôt avec une application qui tourne, codée avec ce profil.
    /// Absent : écrit d'après la documentation officielle, pas encore essayé.
    #[serde(default)]
    tested_in: Option<String>,
}

fn catalog() -> &'static [CatalogEntry] {
    static CATALOG: OnceLock<Vec<CatalogEntry>> = OnceLock::new();
    CATALOG.get_or_init(|| {
        serde_json::from_str(include_str!("../catalog.json"))
            .unwrap_or_else(|e| panic!("catalog.json invalide : {e}"))
    })
}

/// Ce profil fourni a-t-il servi à coder une vraie application ?
pub fn tested(id: &str) -> bool {
    catalog()
        .iter()
        .any(|e| e.id == id && e.tested_in.is_some())
}

/// Les profils fournis, lus et vérifiés une seule fois. Un profil fourni
/// invalide est une erreur de programmation : les tests l'attrapent avant.
pub fn builtin() -> &'static [TargetProfile] {
    static PROFILES: OnceLock<Vec<TargetProfile>> = OnceLock::new();
    PROFILES.get_or_init(|| {
        BUILTIN_SOURCES
            .iter()
            .map(|(id, json)| {
                let p = parse(json)
                    .unwrap_or_else(|e| panic!("profil fourni « {id} » invalide : {e:?}"));
                assert_eq!(&p.id, id, "l'id du profil doit être son nom de fichier");
                p
            })
            .collect()
    })
}

/// Un profil fourni, par son id.
pub fn find(id: &str) -> Option<&'static TargetProfile> {
    builtin().iter().find(|p| p.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_profiles_are_valid_and_complete() {
        let all = builtin();
        assert_eq!(all.len(), BUILTIN_SOURCES.len());
        for (id, json) in BUILTIN_SOURCES {
            let p = parse(json).unwrap_or_else(|e| panic!("{id}: {e:#?}"));
            assert_eq!(p.id, *id);
            assert_eq!(p.elements.len(), ELEMENT_TYPES.len());
        }
        assert!(find("flutter").is_some());
        assert!(find("react-native").is_some());
        assert!(find("cobol").is_none());
    }

    /// Un fichier ajouté dans `targets/` mais oublié dans le catalogue ou dans
    /// le binaire ne serait jamais servi.
    #[test]
    fn catalog_binary_and_folder_list_the_same_profiles() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
        let listed: Vec<&str> = catalog().iter().map(|e| e.id.as_str()).collect();
        let embedded: Vec<&str> = BUILTIN_SOURCES.iter().map(|(id, _)| *id).collect();
        assert_eq!(listed, embedded);
        let mut files: Vec<String> = std::fs::read_dir(root.join("targets"))
            .unwrap()
            .map(|f| f.unwrap().file_name().into_string().unwrap())
            .collect();
        files.sort();
        let mut expected: Vec<String> = listed.iter().map(|id| format!("{id}.json")).collect();
        expected.sort();
        assert_eq!(files, expected);
        for dir in catalog().iter().filter_map(|e| e.tested_in.as_ref()) {
            assert!(root.join("../..").join(dir).is_dir(), "{dir} absent");
        }
        assert!(tested("flutter"));
        assert!(!tested("swiftui"));
        assert!(!tested("cobol"));
    }

    fn sample() -> TargetProfile {
        builtin()[0].clone()
    }

    #[test]
    fn missing_or_unknown_keys_are_refused() {
        let mut p = sample();
        p.elements.remove("tabbar");
        p.layout.insert("justify.evenly".into(), "x".into());
        p.style.remove("shadow.lg");
        p.motion.effects.remove("stagger");
        p.navigation.transitions.remove("modal");
        p.motion.easings.insert("bounce".into(), "x".into());
        let problems = check(&p);
        assert!(problems
            .iter()
            .any(|m| m.contains("motion.effects : « stagger » manque")));
        assert!(problems
            .iter()
            .any(|m| m.contains("navigation.transitions : « modal » manque")));
        assert!(problems.iter().any(|m| m.contains("« bounce »")));
        assert!(problems.iter().any(|m| m.contains("« tabbar » manque")));
        assert!(problems.iter().any(|m| m.contains("« justify.evenly »")));
        assert!(problems.iter().any(|m| m.contains("« shadow.lg » manque")));
    }

    #[test]
    fn variants_must_match_exactly() {
        let mut p = sample();
        p.elements
            .get_mut("button")
            .unwrap()
            .variants
            .remove("ghost");
        p.elements
            .get_mut("text")
            .unwrap()
            .variants
            .insert("bold".into(), "x".into());
        let problems = check(&p);
        assert!(problems
            .iter()
            .any(|m| m.contains("button.variants : « ghost »")));
        assert!(problems
            .iter()
            .any(|m| m.contains("text.variants : clé inconnue")));
    }

    #[test]
    fn texts_links_and_ids_are_checked() {
        let mut p = sample();
        p.id = "React Native".into();
        p.version = "1.0".into();
        p.docs.push("http://example.com".into());
        p.name = " ".into();
        p.accessibility.push("a\u{0007}b".into());
        p.detect[0].file = "../etc/passwd".into();
        p.units.per_point = f64::NAN;
        p.format = "autre".into();
        let problems = check(&p);
        for needle in [
            "id :",
            "version :",
            "docs :",
            "name : texte vide",
            "caractère de contrôle",
            "detect[0].file",
            "units.per_point",
            "format :",
        ] {
            assert!(
                problems.iter().any(|m| m.contains(needle)),
                "{needle} absent de {problems:#?}"
            );
        }
    }

    #[test]
    fn unknown_fields_and_huge_input_are_refused() {
        let json = BUILTIN_SOURCES[0]
            .1
            .replacen('{', "{\"run\": \"rm -rf /\",", 1);
        assert!(parse(&json).unwrap_err()[0].contains("unknown field"));
        let huge = " ".repeat(MAX_PROFILE_BYTES + 1);
        assert!(parse(&huge).unwrap_err()[0].contains("trop gros"));
    }
}
