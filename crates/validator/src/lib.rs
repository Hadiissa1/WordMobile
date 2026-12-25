//! Validateur du format de design WordMobile (versions `0.1` et `0.2`).
//!
//! Une seule implémentation des règles, utilisée par le serveur Rust, le
//! navigateur (compilée en WebAssembly, voir `wordmobile-validator-wasm`) et
//! plus tard l'app bureau.
//!
//! Principes :
//! - **Ne rien croire en entrée** : on part de texte JSON (ou d'une valeur
//!   JSON quelconque) et on vérifie tout.
//! - **Limites avant tout** : taille, profondeur, nombre d'éléments et
//!   longueur des textes sont bornés, pour qu'un fichier piégé ne puisse pas
//!   épuiser la mémoire ou la pile.
//! - **Toutes les erreurs d'un coup**, chacune avec un chemin précis
//!   (`screens[1].root.children[4].style.bg`), un code stable pour les
//!   machines et un message en français pour les humains.
//! - **Aucun `panic`** sur une entrée, quelle qu'elle soit (vérifié par des
//!   tests aléatoires et par fuzzing).

#![forbid(unsafe_code)]
#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

mod limits;
pub mod model;
mod rules;

pub use limits::Limits;
pub use model::Design;

use serde::Serialize;
use serde_json::Value;

/// Version actuelle du format : celle qu'écrivent l'éditeur et l'IA.
pub const SCHEMA_VERSION: &str = "0.2";

/// Versions lues par ce validateur. Une `0.1` reste valide telle quelle ;
/// seuls les ajouts de la `0.2` (animations, notes, liens, états, éléments visuels, données) lui
/// sont refusés.
pub const SUPPORTED_VERSIONS: &[&str] = &["0.1", "0.2"];

/// Effets d'apparition (`motion.enter.effect`). [`COUNT_UP`] ne va que sur un texte.
pub const ENTER_EFFECTS: &[&str] = &[
    "fade",
    "fadeUp",
    "slideUp",
    "scaleIn",
    "slideLeft",
    "slideRight",
    "dropIn",
    "flipIn",
    COUNT_UP,
];

/// Le premier nombre d'un texte défile depuis zéro.
pub const COUNT_UP: &str = "countUp";

/// Effets au toucher (`motion.press.effect`).
pub const PRESS_EFFECTS: &[&str] = &["pressScale"];

/// Effets qui durent tant que l'élément est affiché (`motion.loop.effect`).
pub const LOOP_EFFECTS: &[&str] = &["pulse", "float"];

/// États d'un écran en plus de son état normal (`screen.state.kind`).
pub const STATE_KINDS: &[&str] = &["loading", "empty", "error"];

/// Courbes permises dans un token de mouvement.
pub const EASINGS: &[&str] = &["linear", "ease-in", "ease-out", "ease-in-out", "spring"];

/// Durée et délai maximum d'une animation, en millisecondes.
pub const MAX_MOTION_MS: u32 = 2000;

/// Écart maximum entre deux enfants qui apparaissent en cascade, en millisecondes.
pub const MAX_STAGGER_MS: u32 = 500;

/// Notes posées sur un même élément, au plus.
pub const MAX_NOTES: usize = 20;

/// Longueur maximum d'une note, en caractères.
pub const MAX_NOTE_CHARS: usize = 1000;

/// Champs de `motion` permis pour un type d'élément : `press` seulement sur ce
/// qu'on touche, `stagger` et `loop` seulement sur les conteneurs.
pub fn motion_fields(element_type: &str) -> &'static [&'static str] {
    match element_type {
        "row" | "card" => &["enter", "press", "stagger", "loop"],
        "column" | "list" => &["enter", "stagger", "loop"],
        "button" | "image" | "icon" => &["enter", "press"],
        _ => &["enter"],
    }
}

/// Transitions permises quand un lien ouvre un écran (`action.transition`).
/// Bases de données que le serveur écrit avec l'application sait utiliser.
pub const DATABASES: &[&str] = &["postgresql", "supabase", "neon"];
/// Hébergements pour lesquels ce serveur est prêt.
pub const HOSTINGS: &[&str] = &["docker", "vercel", "cloudflare", "render"];
pub const TRANSITIONS: &[&str] = &["push", "modal", "fade", "none"];

/// Types d'éléments qui peuvent porter `action` (étape 10) : ceux qu'on
/// touche, comme `motion.press`. Une barre d'onglets relie chaque onglet.
pub fn has_action(element_type: &str) -> bool {
    motion_fields(element_type).contains(&"press")
}

/// Longueur maximum d'un nom de jeu de données ou de champ (`bind`).
pub const MAX_BIND_CHARS: usize = 64;

/// Champs de `bind` (étape 19) permis pour un type d'élément : un conteneur
/// montre un jeu de données (`each` : un exemple par enfant), un texte ou une
/// image montre un champ de l'exemple. Vide : le type n'accepte pas `bind`.
pub fn bind_fields(element_type: &str) -> &'static [&'static str] {
    match element_type {
        "column" | "row" | "card" | "list" => &["collection", "each"],
        "text" | "image" => &["field"],
        _ => &[],
    }
}

/// Nom d'un jeu de données ou d'un champ : lettres, chiffres, `_` et `-`,
/// [`MAX_BIND_CHARS`] au plus.
pub fn is_bind_name(s: &str) -> bool {
    s.len() <= MAX_BIND_CHARS && rules::is_name(s)
}

/// Passe un design `0.1` en `0.2` (seul le numéro change : la `0.2` ne fait
/// qu'ajouter des champs facultatifs). Renvoie `true` si la valeur a changé.
pub fn upgrade(value: &mut Value) -> bool {
    match value.get_mut("version") {
        Some(v) if v == "0.1" => {
            *v = Value::String(SCHEMA_VERSION.to_string());
            true
        }
        _ => false,
    }
}

/// Appareils connus et leur taille d'écran en points.
pub const DEVICES: &[(&str, u32, u32)] = &[("iphone-15", 393, 852), ("pixel-8", 412, 915)];

/// Types d'éléments connus.
pub const ELEMENT_TYPES: &[&str] = &[
    "column", "row", "card", "list", "text", "button", "input", "image", "icon", "header",
    "tabbar", "drawing", "scene", "chart", "table", "diagram",
];

/// Éléments visuels, ajoutés à la `0.2` : dessin 2D, scène 3D, graphique,
/// tableau et diagramme.
pub const VISUAL_TYPES: &[&str] = &["drawing", "scene", "chart", "table", "diagram"];

/// Formes d'un dessin 2D (`drawing.shapes[].shape`).
pub const SHAPES: &[&str] = &["rect", "ellipse", "line", "polygon", "path", "text"];
pub const TEXT_ANCHORS: &[&str] = &["start", "middle", "end"];
/// Volumes d'une scène 3D (`scene.objects[].shape`).
pub const SCENE_SHAPES: &[&str] = &["box", "sphere", "cylinder", "cone", "torus"];
pub const CHART_KINDS: &[&str] = &["bar", "line", "area", "donut"];
pub const DIAGRAM_DIRECTIONS: &[&str] = &["down", "right"];
pub const NODE_SHAPES: &[&str] = &["box", "pill", "diamond"];

/// Bornes des éléments visuels : l'aperçu les dessine à chaque frappe.
pub const MAX_COORD: f64 = 10_000.0;
pub const MAX_SHAPES: usize = 200;
pub const MAX_POLY_POINTS: usize = 200;
pub const MAX_PATH_CHARS: usize = 5_000;
pub const MAX_SCENE_OBJECTS: usize = 50;
pub const MAX_CHART_POINTS: usize = 50;
pub const MAX_TABLE_COLUMNS: usize = 8;
pub const MAX_TABLE_ROWS: usize = 100;
pub const MAX_DIAGRAM_NODES: usize = 30;
pub const MAX_DIAGRAM_LINKS: usize = 60;

/// Code stable d'un problème, pour les machines (l'éditeur, l'IA, l'API).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Code {
    /// Le texte n'est pas du JSON valide.
    InvalidJson,
    /// Le fichier dépasse la taille maximale.
    TooLarge,
    /// L'arbre d'éléments est trop profond.
    TooDeep,
    /// Trop d'éléments, d'écrans ou d'entrées dans une liste.
    TooMany,
    /// Texte trop long.
    StringTooLong,
    /// Mauvais type JSON (ex. un nombre à la place d'un texte).
    WrongType,
    /// Champ obligatoire absent.
    MissingField,
    /// Champ qui n'existe pas dans le format.
    UnknownField,
    /// Valeur hors des valeurs permises (format, liste fermée, bornes).
    InvalidValue,
    /// Liste trop courte ou trop longue.
    InvalidLength,
    /// Référence vers un token qui n'existe pas.
    UnknownToken,
    /// Référence vers un token du mauvais groupe (ex. `space.2` comme couleur).
    WrongTokenGroup,
    /// Deux éléments ont le même id dans un écran.
    DuplicateId,
    /// Deux écrans ont le même id.
    DuplicateScreenId,
    /// Lien vers un écran qui n'existe pas dans le design.
    UnknownScreen,
    /// Onglet actif hors de la liste des onglets.
    TabOutOfRange,
    /// Couleur sombre qui ne surcharge aucune couleur claire.
    UnknownDarkColor,
    /// Trop de problèmes : la liste a été coupée.
    TooManyIssues,
}

/// Un problème trouvé dans un design.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Issue {
    /// Chemin JSON de la valeur fautive, ex. `screens[0].root.children[2].active`.
    /// `(racine)` désigne le document entier.
    pub path: String,
    /// Code stable.
    pub code: Code,
    /// Explication en français.
    pub message: String,
}

/// Résultat d'une validation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Report {
    /// `true` si et seulement si `issues` est vide.
    pub ok: bool,
    pub issues: Vec<Issue>,
}

impl Report {
    fn from_issues(issues: Vec<Issue>) -> Self {
        Report {
            ok: issues.is_empty(),
            issues,
        }
    }
}

/// Valide un design donné sous forme de texte JSON, avec les limites par défaut.
pub fn validate_json(input: &str) -> Report {
    validate_json_with(input, &Limits::default())
}

/// Valide un design donné sous forme de texte JSON.
pub fn validate_json_with(input: &str, limits: &Limits) -> Report {
    match parse_value(input, limits) {
        Ok(v) => validate_value_with(&v, limits),
        Err(issue) => Report::from_issues(vec![issue]),
    }
}

/// Valide une valeur JSON déjà lue, avec les limites par défaut.
pub fn validate_value(value: &Value) -> Report {
    validate_value_with(value, &Limits::default())
}

/// Valide une valeur JSON déjà lue.
pub fn validate_value_with(value: &Value, limits: &Limits) -> Report {
    Report::from_issues(rules::check(value, limits))
}

/// Valide puis convertit en types Rust. Seul un design entièrement valide
/// produit un [`Design`].
pub fn parse_design(input: &str) -> Result<Design, Vec<Issue>> {
    parse_design_with(input, &Limits::default())
}

/// Valide un texte JSON et renvoie la valeur lue si elle est entièrement
/// valide. Le texte n'est lu qu'une fois : c'est la fonction qu'utilise le
/// serveur avant d'enregistrer un design.
pub fn parse_valid_value_with(input: &str, limits: &Limits) -> Result<Value, Vec<Issue>> {
    let value = parse_value(input, limits).map_err(|i| vec![i])?;
    let issues = rules::check(&value, limits);
    if issues.is_empty() {
        Ok(value)
    } else {
        Err(issues)
    }
}

/// Comme [`validate_value`], pour un écran sorti de son design : voir
/// [`parse_valid_excerpt_with`].
pub fn validate_excerpt(value: &Value) -> Report {
    Report::from_issues(rules::check_excerpt(value, &Limits::default()))
}

/// Comme [`parse_valid_value_with`], pour un écran sorti de son design (une
/// variante) : ses liens peuvent mener à des écrans qui ne sont pas là.
pub fn parse_valid_excerpt_with(input: &str, limits: &Limits) -> Result<Value, Vec<Issue>> {
    let value = parse_value(input, limits).map_err(|i| vec![i])?;
    let issues = rules::check_excerpt(&value, limits);
    if issues.is_empty() {
        Ok(value)
    } else {
        Err(issues)
    }
}

/// Comme [`parse_design`], avec des limites choisies.
pub fn parse_design_with(input: &str, limits: &Limits) -> Result<Design, Vec<Issue>> {
    let value = parse_value(input, limits).map_err(|i| vec![i])?;
    let issues = rules::check(&value, limits);
    if !issues.is_empty() {
        return Err(issues);
    }
    // Ne doit jamais échouer : le validateur est plus strict que les types.
    // Un test aléatoire le vérifie ; on renvoie quand même une erreur propre.
    serde_json::from_value(value).map_err(|e| {
        vec![Issue {
            path: rules::ROOT.into(),
            code: Code::InvalidValue,
            message: format!("conversion interne impossible : {e}"),
        }]
    })
}

fn parse_value(input: &str, limits: &Limits) -> Result<Value, Issue> {
    if input.len() > limits.max_bytes {
        return Err(Issue {
            path: rules::ROOT.into(),
            code: Code::TooLarge,
            message: format!(
                "fichier trop volumineux : {} octets (maximum {})",
                input.len(),
                limits.max_bytes
            ),
        });
    }
    // serde_json refuse lui-même une imbrication de plus de 128 niveaux,
    // ce qui protège la pile pendant la lecture.
    serde_json::from_str(input).map_err(|e| {
        let deep = e.to_string().contains("recursion limit");
        Issue {
            path: rules::ROOT.into(),
            code: if deep {
                Code::TooDeep
            } else {
                Code::InvalidJson
            },
            message: if deep {
                "JSON trop imbriqué".into()
            } else {
                format!("JSON invalide : {e}")
            },
        }
    })
}
