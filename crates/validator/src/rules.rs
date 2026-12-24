//! Les règles du format. Tout est vérifié en une passe sur la valeur JSON :
//! la structure (types, champs, formats) et la cohérence (ids uniques,
//! tokens résolus, bornes).

mod visuals;

use std::collections::HashSet;

use serde_json::{Map, Value};

use crate::{
    bind_fields, has_action, is_bind_name, motion_fields, Code, Issue, Limits, COUNT_UP, DATABASES,
    DEVICES, EASINGS, ELEMENT_TYPES, ENTER_EFFECTS, HOSTINGS, LOOP_EFFECTS, MAX_BIND_CHARS,
    MAX_MOTION_MS, MAX_NOTES, MAX_NOTE_CHARS, MAX_STAGGER_MS, PRESS_EFFECTS, SCHEMA_VERSION,
    STATE_KINDS, SUPPORTED_VERSIONS, TRANSITIONS, VISUAL_TYPES,
};

pub(crate) const ROOT: &str = "(racine)";

const TOKEN_GROUPS: &[&str] = &["color", "space", "radius", "font", "motion"];

/// Tokens déclarés, pour résoudre les références.
struct TokenTable {
    color: HashSet<String>,
    radius: HashSet<String>,
    font: HashSet<String>,
    motion: HashSet<String>,
    space_len: usize,
}

impl TokenTable {
    fn has(&self, group: &str, key: &str) -> bool {
        match group {
            "color" => self.color.contains(key),
            "radius" => self.radius.contains(key),
            "font" => self.font.contains(key),
            "motion" => self.motion.contains(key),
            "space" => parse_space_index(key).is_some_and(|i| i < self.space_len),
            _ => false,
        }
    }
}

/// Index de l'échelle d'espacement : chiffres seulement, sans zéro en tête
/// (`space.0`, `space.4`, `space.12` ; pas `space.04` ni `space.1e1`).
fn parse_space_index(key: &str) -> Option<usize> {
    let canonical = !key.is_empty()
        && key.bytes().all(|b| b.is_ascii_digit())
        && (key == "0" || !key.starts_with('0'));
    if canonical {
        key.parse().ok()
    } else {
        None
    }
}

/// Lettres ASCII, chiffres, `_` et `-`, au moins un caractère.
pub(crate) fn is_name(s: &str) -> bool {
    !s.is_empty()
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// Même forme que l'id d'un profil de cible (`react-native`, `flutter`...).
fn is_target(s: &str) -> bool {
    (2..=40).contains(&s.len())
        && s.starts_with(|c: char| c.is_ascii_lowercase())
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// `color.primary` → `Some(("color", "primary"))`. Ne reconnaît que la forme
/// exacte `groupe.nom` avec un groupe connu.
pub(crate) fn parse_token_ref(s: &str) -> Option<(&str, &str)> {
    let (group, key) = s.split_once('.')?;
    (TOKEN_GROUPS.contains(&group) && is_name(key)).then_some((group, key))
}

pub(crate) fn is_hex_color(s: &str) -> bool {
    match s.strip_prefix('#') {
        Some(h) => matches!(h.len(), 3 | 6 | 8) && h.bytes().all(|b| b.is_ascii_hexdigit()),
        None => false,
    }
}

fn kind(v: &Value) -> &'static str {
    match v {
        Value::Null => "null",
        Value::Bool(_) => "booléen",
        Value::Number(_) => "nombre",
        Value::String(_) => "texte",
        Value::Array(_) => "liste",
        Value::Object(_) => "objet",
    }
}

fn join(path: &str, key: &str) -> String {
    if path == ROOT {
        key.to_string()
    } else {
        format!("{path}.{key}")
    }
}

fn index(path: &str, i: usize) -> String {
    format!("{path}[{i}]")
}

/// Ce qu'accepte un champ de dimension.
#[derive(Clone, Copy)]
enum SizeKind {
    /// Nombre ≥ 0 ou token `space.*` / `radius.*`.
    Plain,
    /// Comme `Plain`, plus les mots-clés `fill` et `hug`.
    Dimension,
}

struct Checker<'l> {
    limits: &'l Limits,
    issues: Vec<Issue>,
    truncated: bool,
    elements: usize,
    elements_capped: bool,
    tokens: Option<TokenTable>,
    /// Le document est-il en `0.2` (ou plus récent) ? Les animations, les
    /// notes et les liens n'existent pas en `0.1`.
    v2: bool,
    /// Liens vers des écrans (chemin, écran visé), vérifiés à la fin : un
    /// lien peut mener à un écran écrit plus loin.
    links: Vec<(String, String)>,
    /// États d'écran, vérifiés à la fin eux aussi.
    states: Vec<StateRef>,
}

/// Un écran qui est un état d'un autre.
struct StateRef {
    path: String,
    screen: Option<String>,
    of: String,
    kind: Option<String>,
}

pub(crate) fn check(value: &Value, limits: &Limits) -> Vec<Issue> {
    run(value, limits, true)
}

/// Comme [`check`], sans exiger que l'écran visé par un lien soit présent.
pub(crate) fn check_excerpt(value: &Value, limits: &Limits) -> Vec<Issue> {
    run(value, limits, false)
}

fn run(value: &Value, limits: &Limits, resolve_links: bool) -> Vec<Issue> {
    let mut c = Checker {
        limits,
        issues: Vec::new(),
        truncated: false,
        elements: 0,
        elements_capped: false,
        tokens: None,
        v2: true,
        links: Vec::new(),
        states: Vec::new(),
    };
    c.design(value, resolve_links);
    c.issues
}

impl Checker<'_> {
    fn push(&mut self, path: impl Into<String>, code: Code, message: impl Into<String>) {
        if self.issues.len() >= self.limits.max_issues {
            if !self.truncated {
                self.truncated = true;
                self.issues.push(Issue {
                    path: ROOT.into(),
                    code: Code::TooManyIssues,
                    message: format!(
                        "trop de problèmes : seuls les {} premiers sont listés",
                        self.limits.max_issues
                    ),
                });
            }
            return;
        }
        self.issues.push(Issue {
            path: path.into(),
            code,
            message: message.into(),
        });
    }

    fn wrong_type(&mut self, path: &str, expected: &str, got: &Value) {
        self.push(
            path,
            Code::WrongType,
            format!("{expected} attendu, reçu : {}", kind(got)),
        );
    }

    // ---------- briques génériques ----------

    /// Vérifie qu'on a un objet et qu'il ne contient que des champs connus.
    fn object<'v>(
        &mut self,
        v: &'v Value,
        path: &str,
        allowed: &[&str],
    ) -> Option<&'v Map<String, Value>> {
        let Value::Object(map) = v else {
            self.wrong_type(path, "objet", v);
            return None;
        };
        for key in map.keys() {
            if !allowed.contains(&key.as_str()) {
                let shown: String = key.chars().take(60).collect();
                self.push(
                    field_path(path, key),
                    Code::UnknownField,
                    format!(
                        "champ inconnu : \"{shown}\" (champs permis : {})",
                        allowed.join(", ")
                    ),
                );
            }
        }
        Some(map)
    }

    /// Champ obligatoire.
    fn required<'v>(
        &mut self,
        map: &'v Map<String, Value>,
        key: &str,
        path: &str,
    ) -> Option<&'v Value> {
        let v = map.get(key);
        if v.is_none() {
            self.push(
                join(path, key),
                Code::MissingField,
                format!("champ obligatoire manquant : {key}"),
            );
        }
        v
    }

    fn string<'v>(&mut self, v: &'v Value, path: &str, non_empty: bool) -> Option<&'v str> {
        let Value::String(s) = v else {
            self.wrong_type(path, "texte", v);
            return None;
        };
        if non_empty && s.is_empty() {
            self.push(path, Code::InvalidValue, "texte vide interdit");
            return None;
        }
        // Compte rapide : un texte de moins de max octets a moins de max caractères.
        if s.len() > self.limits.max_string_chars
            && s.chars().count() > self.limits.max_string_chars
        {
            self.push(
                path,
                Code::StringTooLong,
                format!(
                    "texte trop long (maximum {} caractères)",
                    self.limits.max_string_chars
                ),
            );
            return None;
        }
        Some(s)
    }

    fn opt_string(&mut self, map: &Map<String, Value>, key: &str, path: &str) {
        if let Some(v) = map.get(key) {
            self.string(v, &join(path, key), false);
        }
    }

    fn req_string<'v>(
        &mut self,
        map: &'v Map<String, Value>,
        key: &str,
        path: &str,
        non_empty: bool,
    ) -> Option<&'v str> {
        let v = self.required(map, key, path)?;
        self.string(v, &join(path, key), non_empty)
    }

    fn number(&mut self, v: &Value, path: &str) -> Option<f64> {
        match v.as_f64() {
            Some(n) if v.is_number() => Some(n),
            _ => {
                self.wrong_type(path, "nombre", v);
                None
            }
        }
    }

    fn non_negative(&mut self, v: &Value, path: &str) -> Option<f64> {
        let n = self.number(v, path)?;
        if n < 0.0 {
            self.push(
                path,
                Code::InvalidValue,
                format!("nombre positif ou nul attendu, reçu : {n}"),
            );
            return None;
        }
        Some(n)
    }

    fn positive(&mut self, v: &Value, path: &str) {
        if let Some(n) = self.number(v, path) {
            if n <= 0.0 {
                self.push(
                    path,
                    Code::InvalidValue,
                    format!("nombre strictement positif attendu, reçu : {n}"),
                );
            }
        }
    }

    fn boolean(&mut self, v: &Value, path: &str) {
        if !v.is_boolean() {
            self.wrong_type(path, "booléen (true ou false)", v);
        }
    }

    fn one_of(&mut self, v: &Value, path: &str, allowed: &[&str]) -> Option<()> {
        let s = self.string(v, path, false)?;
        if allowed.contains(&s) {
            Some(())
        } else {
            self.push(
                path,
                Code::InvalidValue,
                format!("valeur permise : {}", allowed.join(", ")),
            );
            None
        }
    }

    fn opt_one_of(&mut self, map: &Map<String, Value>, key: &str, path: &str, allowed: &[&str]) {
        if let Some(v) = map.get(key) {
            self.one_of(v, &join(path, key), allowed);
        }
    }

    fn array<'v>(&mut self, v: &'v Value, path: &str) -> Option<&'v Vec<Value>> {
        let Value::Array(a) = v else {
            self.wrong_type(path, "liste", v);
            return None;
        };
        if a.len() > self.limits.max_entries && !path.ends_with("children") {
            self.push(
                path,
                Code::TooMany,
                format!(
                    "liste trop longue (maximum {} entrées)",
                    self.limits.max_entries
                ),
            );
            return None;
        }
        Some(a)
    }

    fn id(&mut self, v: &Value, path: &str) -> Option<String> {
        let s = self.string(v, path, true)?;
        if is_name(s) {
            Some(s.to_string())
        } else {
            self.push(
                path,
                Code::InvalidValue,
                "id : lettres, chiffres, _ et - uniquement",
            );
            None
        }
    }

    /// Dictionnaire dont les clés sont des noms de token.
    fn record<'v>(&mut self, v: &'v Value, path: &str) -> Option<&'v Map<String, Value>> {
        let Value::Object(map) = v else {
            self.wrong_type(path, "objet (dictionnaire)", v);
            return None;
        };
        if map.len() > self.limits.max_entries {
            self.push(
                path,
                Code::TooMany,
                format!("trop d'entrées (maximum {})", self.limits.max_entries),
            );
            return None;
        }
        let mut ok = true;
        for key in map.keys() {
            if !is_name(key) {
                ok = false;
                self.push(
                    field_path(path, key),
                    Code::InvalidValue,
                    "nom de token : lettres, chiffres, _ et - uniquement",
                );
            }
        }
        ok.then_some(map)
    }

    // ---------- valeurs de style ----------

    /// Résout une référence de token et vérifie son groupe.
    fn token(&mut self, path: &str, group: &str, key: &str, allowed_groups: &[&str], raw: &str) {
        if !allowed_groups.contains(&group) {
            let expected: Vec<String> = allowed_groups.iter().map(|g| format!("{g}.*")).collect();
            self.push(
                path,
                Code::WrongTokenGroup,
                format!(
                    "token du mauvais groupe : {raw} (attendu : {})",
                    expected.join(" ou ")
                ),
            );
            return;
        }
        // Si les tokens eux-mêmes sont invalides, on ne peut pas résoudre :
        // l'erreur est déjà signalée dans `tokens`.
        if let Some(t) = &self.tokens {
            if !t.has(group, key) {
                self.push(path, Code::UnknownToken, format!("token inconnu : {raw}"));
            }
        }
    }

    fn color_value(&mut self, v: &Value, path: &str) {
        let Some(s) = self.string(v, path, false) else {
            return;
        };
        if let Some((group, key)) = parse_token_ref(s) {
            self.token(path, group, key, &["color"], s);
        } else if !is_hex_color(s) {
            self.push(
                path,
                Code::InvalidValue,
                "couleur attendue : token color.<nom> ou hex #RGB, #RRGGBB, #RRGGBBAA",
            );
        }
    }

    fn size_value(&mut self, v: &Value, path: &str, size_kind: SizeKind) {
        match v {
            Value::Number(_) => {
                self.non_negative(v, path);
            }
            Value::String(s) => {
                if matches!(size_kind, SizeKind::Dimension) && (s == "fill" || s == "hug") {
                    return;
                }
                if let Some((group, key)) = parse_token_ref(s) {
                    self.token(path, group, key, &["space", "radius"], s);
                } else {
                    let extra = if matches!(size_kind, SizeKind::Dimension) {
                        ", fill ou hug"
                    } else {
                        ""
                    };
                    self.push(
                        path,
                        Code::InvalidValue,
                        format!("dimension attendue : nombre ≥ 0, token space.<n> ou radius.<nom>{extra}"),
                    );
                }
            }
            _ => self.wrong_type(path, "nombre ou token", v),
        }
    }

    fn opt_size(&mut self, map: &Map<String, Value>, key: &str, path: &str) {
        if let Some(v) = map.get(key) {
            self.size_value(v, &join(path, key), SizeKind::Plain);
        }
    }

    fn spacing(&mut self, v: &Value, path: &str) {
        if v.is_object() {
            const SIDES: &[&str] = &["x", "y", "top", "right", "bottom", "left"];
            if let Some(map) = self.object(v, path, SIDES) {
                for side in SIDES {
                    self.opt_size(map, side, path);
                }
            }
        } else {
            self.size_value(v, path, SizeKind::Plain);
        }
    }

    fn style(&mut self, v: &Value, path: &str) {
        const FIELDS: &[&str] = &[
            "bg",
            "color",
            "radius",
            "padding",
            "margin",
            "borderWidth",
            "borderColor",
            "width",
            "height",
            "flex",
            "opacity",
            "shadow",
        ];
        let Some(map) = self.object(v, path, FIELDS) else {
            return;
        };
        for key in ["bg", "color", "borderColor"] {
            if let Some(v) = map.get(key) {
                self.color_value(v, &join(path, key));
            }
        }
        self.opt_size(map, "radius", path);
        for key in ["padding", "margin"] {
            if let Some(v) = map.get(key) {
                self.spacing(v, &join(path, key));
            }
        }
        for key in ["borderWidth", "flex"] {
            if let Some(v) = map.get(key) {
                self.non_negative(v, &join(path, key));
            }
        }
        for key in ["width", "height"] {
            if let Some(v) = map.get(key) {
                self.size_value(v, &join(path, key), SizeKind::Dimension);
            }
        }
        if let Some(v) = map.get("opacity") {
            let p = join(path, "opacity");
            if let Some(n) = self.number(v, &p) {
                if !(0.0..=1.0).contains(&n) {
                    self.push(
                        p,
                        Code::InvalidValue,
                        format!("opacité entre 0 et 1 attendue, reçu : {n}"),
                    );
                }
            }
        }
        self.opt_one_of(map, "shadow", path, &["none", "sm", "md", "lg"]);
    }

    // ---------- tokens ----------

    fn hex(&mut self, v: &Value, path: &str) {
        if let Some(s) = self.string(v, path, false) {
            if !is_hex_color(s) {
                self.push(
                    path,
                    Code::InvalidValue,
                    "couleur hex attendue : #RGB, #RRGGBB ou #RRGGBBAA",
                );
            }
        }
    }

    fn tokens(&mut self, v: &Value, path: &str) {
        let before = self.issues.len();
        let fields: &[&str] = if self.v2 {
            &["color", "space", "radius", "font", "dark", "motion"]
        } else {
            &["color", "space", "radius", "font", "dark"]
        };
        let Some(map) = self.object(v, path, fields) else {
            return;
        };
        let mut table = TokenTable {
            color: HashSet::new(),
            radius: HashSet::new(),
            font: HashSet::new(),
            motion: HashSet::new(),
            space_len: 0,
        };

        // Les couleurs claires sont-elles lisibles ? Sinon, on ne vérifie pas
        // les clés de `dark` (pas d'erreurs en cascade).
        let mut colors_known = false;
        if let Some(colors) = self.required(map, "color", path) {
            let p = join(path, "color");
            if let Some(colors) = self.record(colors, &p) {
                colors_known = true;
                for (k, c) in colors {
                    self.hex(c, &join(&p, k));
                    table.color.insert(k.clone());
                }
            }
        }

        if let Some(space) = self.required(map, "space", path) {
            let p = join(path, "space");
            if let Some(items) = self.array(space, &p) {
                if items.is_empty() {
                    self.push(
                        &p,
                        Code::InvalidLength,
                        "l'échelle d'espacement doit avoir au moins une valeur",
                    );
                }
                for (i, n) in items.iter().enumerate() {
                    self.non_negative(n, &index(&p, i));
                }
                table.space_len = items.len();
            }
        }

        if let Some(radius) = self.required(map, "radius", path) {
            let p = join(path, "radius");
            if let Some(radius) = self.record(radius, &p) {
                for (k, r) in radius {
                    self.non_negative(r, &join(&p, k));
                    table.radius.insert(k.clone());
                }
            }
        }

        if let Some(font) = self.required(map, "font", path) {
            let p = join(path, "font");
            if let Some(font) = self.object(font, &p, &["family", "variants"]) {
                self.req_string(font, "family", &p, true);
                if let Some(variants) = self.required(font, "variants", &p) {
                    let vp = join(&p, "variants");
                    if let Some(variants) = self.record(variants, &vp) {
                        for (k, fv) in variants {
                            self.font_variant(fv, &join(&vp, k));
                            table.font.insert(k.clone());
                        }
                    }
                }
            }
        }

        if let Some(dark) = map.get("dark") {
            let p = join(path, "dark");
            if let Some(dark) = self.object(dark, &p, &["color"]) {
                if let Some(colors) = self.required(dark, "color", &p) {
                    let cp = join(&p, "color");
                    if let Some(colors) = self.record(colors, &cp) {
                        for (k, c) in colors {
                            let kp = join(&cp, k);
                            self.hex(c, &kp);
                            if colors_known && !table.color.contains(k) {
                                self.push(
                                    kp,
                                    Code::UnknownDarkColor,
                                    format!("couleur sombre sans couleur claire correspondante : {k} (absente de tokens.color)"),
                                );
                            }
                        }
                    }
                }
            }
        }

        if self.v2 {
            if let Some(motion) = map.get("motion") {
                let p = join(path, "motion");
                if let Some(motion) = self.record(motion, &p) {
                    for (k, t) in motion {
                        self.motion_token(t, &join(&p, k));
                        table.motion.insert(k.clone());
                    }
                }
            }
        }

        if self.issues.len() == before {
            self.tokens = Some(table);
        }
    }

    fn motion_token(&mut self, v: &Value, path: &str) {
        let Some(map) = self.object(v, path, &["duration", "easing"]) else {
            return;
        };
        if let Some(d) = self.required(map, "duration", path) {
            self.millis(d, &join(path, "duration"), MAX_MOTION_MS);
        }
        if let Some(e) = self.required(map, "easing", path) {
            self.one_of(e, &join(path, "easing"), EASINGS);
        }
    }

    /// Nombre entier de millisecondes entre 0 et `max`.
    fn millis(&mut self, v: &Value, path: &str, max: u32) {
        let Some(n) = self.number(v, path) else {
            return;
        };
        if n.fract() != 0.0 || !(0.0..=f64::from(max)).contains(&n) {
            self.push(
                path,
                Code::InvalidValue,
                format!("nombre entier de millisecondes entre 0 et {max} attendu, reçu : {n}"),
            );
        }
    }

    /// Référence obligatoire vers un token `motion.<nom>`.
    fn timing(&mut self, map: &Map<String, Value>, path: &str) {
        let Some(s) = self.req_string(map, "timing", path, false) else {
            return;
        };
        let p = join(path, "timing");
        match parse_token_ref(s) {
            Some((group, key)) => self.token(&p, group, key, &["motion"], s),
            None => self.push(
                p,
                Code::InvalidValue,
                "rythme attendu : token motion.<nom>, ex. motion.normal",
            ),
        }
    }

    /// Animations d'un élément ; les champs permis dépendent de son type.
    fn motion(&mut self, v: &Value, path: &str, ty: &str) {
        let Some(map) = self.object(v, path, motion_fields(ty)) else {
            return;
        };
        if let Some(enter) = map.get("enter") {
            let p = join(path, "enter");
            if let Some(enter) = self.object(enter, &p, &["effect", "timing", "delay"]) {
                if let Some(e) = self.required(enter, "effect", &p) {
                    let ep = join(&p, "effect");
                    if self.one_of(e, &ep, ENTER_EFFECTS).is_some() && e == COUNT_UP && ty != "text"
                    {
                        self.push(
                            ep,
                            Code::InvalidValue,
                            format!(
                                "« {COUNT_UP} » fait défiler un nombre : seulement sur un texte"
                            ),
                        );
                    }
                }
                self.timing(enter, &p);
                if let Some(d) = enter.get("delay") {
                    self.millis(d, &join(&p, "delay"), MAX_MOTION_MS);
                }
            }
        }
        if let Some(press) = map.get("press") {
            let p = join(path, "press");
            if let Some(press) = self.object(press, &p, &["effect", "timing"]) {
                if let Some(e) = self.required(press, "effect", &p) {
                    self.one_of(e, &join(&p, "effect"), PRESS_EFFECTS);
                }
                self.timing(press, &p);
            }
        }
        if let Some(st) = map.get("stagger") {
            self.millis(st, &join(path, "stagger"), MAX_STAGGER_MS);
        }
        if let Some(l) = map.get("loop") {
            let p = join(path, "loop");
            if let Some(l) = self.object(l, &p, &["effect", "timing"]) {
                if let Some(e) = self.required(l, "effect", &p) {
                    self.one_of(e, &join(&p, "effect"), LOOP_EFFECTS);
                }
                self.timing(l, &p);
            }
        }
    }

    /// Ce qui se passe au toucher (étape 10) : ouvrir un écran ou revenir.
    /// Un onglet ne fait qu'ouvrir un écran, sans transition.
    fn action(&mut self, v: &Value, path: &str, tab: bool) {
        let fields: &[&str] = if tab {
            &["navigate"]
        } else {
            &["navigate", "transition", "back"]
        };
        let Some(map) = self.object(v, path, fields) else {
            return;
        };
        if tab || !map.contains_key("back") {
            if let Some(target) = self.required(map, "navigate", path) {
                let p = join(path, "navigate");
                if let Some(id) = self.id(target, &p) {
                    self.links.push((p, id));
                }
            }
            self.opt_one_of(map, "transition", path, TRANSITIONS);
            return;
        }
        let p = join(path, "back");
        match map.get("back") {
            Some(Value::Bool(true)) => {}
            Some(Value::Bool(false)) => {
                self.push(p, Code::InvalidValue, "seule valeur permise : true");
            }
            Some(other) => self.wrong_type(&p, "booléen (true)", other),
            None => {}
        }
        for key in ["navigate", "transition"] {
            if map.contains_key(key) {
                self.push(
                    join(path, key),
                    Code::InvalidValue,
                    format!("« {key} » ne va pas avec « back » : ouvrir un écran ou revenir, pas les deux"),
                );
            }
        }
    }

    /// Donnée montrée par un élément (étape 19) : le premier champ est un nom
    /// obligatoire, le second (`each`) un booléen.
    fn bind(&mut self, v: &Value, path: &str, fields: &[&str]) {
        let Some(map) = self.object(v, path, fields) else {
            return;
        };
        if let Some(name) = self.required(map, fields[0], path) {
            let p = join(path, fields[0]);
            if let Some(s) = self.string(name, &p, true) {
                if !is_bind_name(s) {
                    self.push(
                        p,
                        Code::InvalidValue,
                        format!(
                            "nom attendu : lettres, chiffres, _ et - ({MAX_BIND_CHARS} au plus)"
                        ),
                    );
                }
            }
        }
        if let Some(each) = map.get("each").filter(|_| fields.contains(&"each")) {
            self.boolean(each, &join(path, "each"));
        }
    }

    /// Notes posées sur un élément (étape 9) : un texte et, si elle est
    /// réglée, `done`.
    fn notes(&mut self, v: &Value, path: &str) {
        let Some(notes) = self.array(v, path) else {
            return;
        };
        if !(1..=MAX_NOTES).contains(&notes.len()) {
            self.push(
                path,
                Code::InvalidLength,
                format!(
                    "entre 1 et {MAX_NOTES} notes attendues, reçu : {}",
                    notes.len()
                ),
            );
        }
        for (i, note) in notes.iter().take(MAX_NOTES).enumerate() {
            let p = index(path, i);
            let Some(note) = self.object(note, &p, &["text", "done"]) else {
                continue;
            };
            if let Some(text) = self.req_string(note, "text", &p, true) {
                if text.chars().count() > MAX_NOTE_CHARS {
                    self.push(
                        join(&p, "text"),
                        Code::StringTooLong,
                        format!("note trop longue (maximum {MAX_NOTE_CHARS} caractères)"),
                    );
                }
            }
            if let Some(done) = note.get("done") {
                self.boolean(done, &join(&p, "done"));
            }
        }
    }

    fn font_variant(&mut self, v: &Value, path: &str) {
        let Some(map) = self.object(v, path, &["size", "weight", "lineHeight"]) else {
            return;
        };
        if let Some(size) = self.required(map, "size", path) {
            self.positive(size, &join(path, "size"));
        }
        if let Some(weight) = self.required(map, "weight", path) {
            let p = join(path, "weight");
            if let Some(w) = self.number(weight, &p) {
                let valid = (100.0..=900.0).contains(&w) && w % 100.0 == 0.0;
                if !valid {
                    self.push(
                        p,
                        Code::InvalidValue,
                        "graisse permise : 100, 200, 300, 400, 500, 600, 700, 800 ou 900",
                    );
                }
            }
        }
        if let Some(lh) = map.get("lineHeight") {
            self.positive(lh, &join(path, "lineHeight"));
        }
    }

    // ---------- éléments ----------

    fn element(&mut self, v: &Value, path: &str, depth: usize, ids: &mut HashSet<String>) {
        if self.elements_capped {
            return;
        }
        self.elements += 1;
        if self.elements > self.limits.max_elements {
            self.elements_capped = true;
            self.push(
                path,
                Code::TooMany,
                format!("trop d'éléments (maximum {})", self.limits.max_elements),
            );
            return;
        }
        if depth > self.limits.max_depth {
            self.push(
                path,
                Code::TooDeep,
                format!(
                    "arbre trop profond (maximum {} niveaux)",
                    self.limits.max_depth
                ),
            );
            return;
        }
        let Value::Object(raw) = v else {
            self.wrong_type(path, "élément (objet)", v);
            return;
        };
        let Some(ty_value) = raw.get("type") else {
            self.push(
                join(path, "type"),
                Code::MissingField,
                "champ obligatoire manquant : type",
            );
            return;
        };
        let tp = join(path, "type");
        let Some(ty) = self.string(ty_value, &tp, false) else {
            return;
        };
        // Les éléments visuels n'existent pas en `0.1`.
        let missing_in_v1 = !self.v2 && VISUAL_TYPES.contains(&ty);
        if !ELEMENT_TYPES.contains(&ty) || missing_in_v1 {
            let shown: String = ty.chars().take(60).collect();
            self.push(
                tp,
                Code::InvalidValue,
                format!(
                    "type d'élément inconnu : \"{shown}\" (types permis : {})",
                    ELEMENT_TYPES.join(", ")
                ),
            );
            return;
        }

        let specific: &[&str] = match ty {
            "column" | "row" | "card" | "list" => {
                &["gap", "align", "justify", "scroll", "children"]
            }
            "text" => &["content", "variant"],
            "button" => &["label", "variant", "icon"],
            "input" => &["placeholder", "label", "kind"],
            "image" => &["src", "alt", "fit"],
            "icon" => &["name", "size"],
            "header" => &["title", "back", "actions"],
            _ => visuals::fields(ty).unwrap_or(&["tabs", "active"]), // tabbar
        };
        let mut allowed = vec!["id", "type", "role", "style"];
        if self.v2 {
            allowed.extend_from_slice(&["motion", "notes"]);
            if has_action(ty) {
                allowed.push("action");
            }
            if !bind_fields(ty).is_empty() {
                allowed.push("bind");
            }
        }
        allowed.extend_from_slice(specific);
        let Some(map) = self.object(v, path, &allowed) else {
            return;
        };

        // Champs communs.
        if let Some(idv) = self.required(map, "id", path) {
            let ip = join(path, "id");
            if let Some(id) = self.id(idv, &ip) {
                if ids.contains(&id) {
                    self.push(
                        ip,
                        Code::DuplicateId,
                        format!("id en double dans l'écran : {id}"),
                    );
                } else {
                    ids.insert(id);
                }
            }
        }
        self.opt_string(map, "role", path);
        if let Some(style) = map.get("style") {
            self.style(style, &join(path, "style"));
        }
        if self.v2 {
            if let Some(motion) = map.get("motion") {
                self.motion(motion, &join(path, "motion"), ty);
            }
            if let Some(notes) = map.get("notes") {
                self.notes(notes, &join(path, "notes"));
            }
            if let Some(action) = map.get("action").filter(|_| has_action(ty)) {
                self.action(action, &join(path, "action"), false);
            }
            if let Some(bind) = map.get("bind").filter(|_| !bind_fields(ty).is_empty()) {
                self.bind(bind, &join(path, "bind"), bind_fields(ty));
            }
        }

        match ty {
            "column" | "row" | "card" | "list" => {
                self.opt_size(map, "gap", path);
                self.opt_one_of(map, "align", path, &["start", "center", "end", "stretch"]);
                self.opt_one_of(
                    map,
                    "justify",
                    path,
                    &["start", "center", "end", "between", "around"],
                );
                if let Some(s) = map.get("scroll") {
                    self.boolean(s, &join(path, "scroll"));
                }
                if let Some(children) = self.required(map, "children", path) {
                    let cp = join(path, "children");
                    if let Some(children) = self.array(children, &cp) {
                        for (i, child) in children.iter().enumerate() {
                            self.element(child, &index(&cp, i), depth + 1, ids);
                            if self.elements_capped {
                                break;
                            }
                        }
                    }
                }
            }
            "text" => {
                self.req_string(map, "content", path, false);
                if let Some(variant) = map.get("variant") {
                    let p = join(path, "variant");
                    if let Some(s) = self.string(variant, &p, false) {
                        match parse_token_ref(s) {
                            Some((group, key)) => self.token(&p, group, key, &["font"], s),
                            None => self.push(
                                p,
                                Code::InvalidValue,
                                "variante de texte attendue : token font.<nom>, ex. font.title",
                            ),
                        }
                    }
                }
            }
            "button" => {
                self.req_string(map, "label", path, false);
                self.opt_one_of(map, "variant", path, &["primary", "secondary", "ghost"]);
                self.opt_string(map, "icon", path);
            }
            "input" => {
                self.opt_string(map, "placeholder", path);
                self.opt_string(map, "label", path);
                self.opt_one_of(
                    map,
                    "kind",
                    path,
                    &["text", "email", "password", "number", "search"],
                );
            }
            "image" => {
                self.opt_string(map, "src", path);
                // `alt` obligatoire : l'accessibilité commence dans le format.
                self.req_string(map, "alt", path, false);
                self.opt_one_of(map, "fit", path, &["cover", "contain"]);
            }
            "icon" => {
                self.req_string(map, "name", path, true);
                self.opt_size(map, "size", path);
            }
            "header" => {
                self.req_string(map, "title", path, false);
                if let Some(b) = map.get("back") {
                    self.boolean(b, &join(path, "back"));
                }
                if let Some(actions) = map.get("actions") {
                    let ap = join(path, "actions");
                    if let Some(actions) = self.array(actions, &ap) {
                        for (i, a) in actions.iter().enumerate() {
                            self.header_action(a, &index(&ap, i));
                        }
                    }
                }
            }
            "tabbar" => self.tabbar(map, path),
            _ => self.visual(ty, map, path),
        }
    }

    /// Icône d'une barre de titre : un nom, ou `{ icon, action }` si elle mène
    /// quelque part (format 0.2).
    fn header_action(&mut self, v: &Value, path: &str) {
        if !self.v2 || !v.is_object() {
            self.string(v, path, false);
            return;
        }
        let Some(map) = self.object(v, path, &["icon", "action"]) else {
            return;
        };
        self.req_string(map, "icon", path, true);
        if let Some(action) = self.required(map, "action", path) {
            self.action(action, &join(path, "action"), false);
        }
    }

    fn tabbar(&mut self, map: &Map<String, Value>, path: &str) {
        let mut count = None;
        if let Some(tabs) = self.required(map, "tabs", path) {
            let tp = join(path, "tabs");
            if let Some(tabs) = self.array(tabs, &tp) {
                if !(2..=6).contains(&tabs.len()) {
                    self.push(
                        &tp,
                        Code::InvalidLength,
                        format!("entre 2 et 6 onglets attendus, reçu : {}", tabs.len()),
                    );
                } else {
                    count = Some(tabs.len());
                }
                for (i, tab) in tabs.iter().enumerate() {
                    let p = index(&tp, i);
                    let fields: &[&str] = if self.v2 {
                        &["label", "icon", "action"]
                    } else {
                        &["label", "icon"]
                    };
                    if let Some(tab) = self.object(tab, &p, fields) {
                        self.req_string(tab, "label", &p, false);
                        self.req_string(tab, "icon", &p, false);
                        if let Some(action) = tab.get("action").filter(|_| self.v2) {
                            self.action(action, &join(&p, "action"), true);
                        }
                    }
                }
            }
        }
        if let Some(active) = map.get("active") {
            let ap = join(path, "active");
            let Some(n) = self.number(active, &ap) else {
                return;
            };
            if n < 0.0 || n.fract() != 0.0 {
                self.push(
                    ap,
                    Code::InvalidValue,
                    format!("index d'onglet entier ≥ 0 attendu, reçu : {n}"),
                );
            } else if let Some(count) = count {
                if n >= count as f64 {
                    self.push(
                        ap,
                        Code::TabOutOfRange,
                        format!("onglet actif {n} hors limites ({count} onglets)"),
                    );
                }
            }
        }
    }

    // ---------- écrans et document ----------

    fn screen(&mut self, v: &Value, path: &str, screen_ids: &mut HashSet<String>) {
        let fields: &[&str] = if self.v2 {
            &["id", "name", "device", "theme", "state", "root"]
        } else {
            &["id", "name", "device", "theme", "root"]
        };
        let Some(map) = self.object(v, path, fields) else {
            return;
        };
        if let Some(idv) = self.required(map, "id", path) {
            let ip = join(path, "id");
            if let Some(id) = self.id(idv, &ip) {
                if screen_ids.contains(&id) {
                    self.push(
                        ip,
                        Code::DuplicateScreenId,
                        format!("id d'écran en double : {id}"),
                    );
                } else {
                    screen_ids.insert(id);
                }
            }
        }
        self.req_string(map, "name", path, true);
        if let Some(device) = self.required(map, "device", path) {
            let names: Vec<&str> = DEVICES.iter().map(|d| d.0).collect();
            self.one_of(device, &join(path, "device"), &names);
        }
        self.opt_one_of(map, "theme", path, &["light", "dark"]);
        if let Some(state) = map.get("state").filter(|_| self.v2) {
            let id = map.get("id").and_then(Value::as_str);
            self.state(state, &join(path, "state"), id);
        }
        if let Some(root) = self.required(map, "root", path) {
            let mut ids = HashSet::new();
            self.element(root, &join(path, "root"), 1, &mut ids);
        }
    }

    /// État d'un autre écran (étape 14) : chargement, vide ou erreur.
    fn state(&mut self, v: &Value, path: &str, screen: Option<&str>) {
        let Some(map) = self.object(v, path, &["of", "kind"]) else {
            return;
        };
        let mut kind = None;
        if let Some(k) = self.required(map, "kind", path) {
            if self.one_of(k, &join(path, "kind"), STATE_KINDS).is_some() {
                kind = k.as_str().map(str::to_owned);
            }
        }
        if let Some(of) = self.required(map, "of", path) {
            let p = join(path, "of");
            if let Some(of) = self.id(of, &p) {
                self.links.push((p, of.clone()));
                self.states.push(StateRef {
                    path: path.to_owned(),
                    screen: screen.map(str::to_owned),
                    of,
                    kind,
                });
            }
        }
    }

    /// Un état appartient à un écran normal, qui n'en a qu'un de chaque sorte.
    fn check_states(&mut self) {
        let states = std::mem::take(&mut self.states);
        let ids: HashSet<&str> = states.iter().filter_map(|s| s.screen.as_deref()).collect();
        let mut seen = HashSet::new();
        for s in &states {
            if ids.contains(s.of.as_str()) {
                self.push(
                    join(&s.path, "of"),
                    Code::InvalidValue,
                    format!("« {} » est lui-même un état : viser l'écran normal", s.of),
                );
            }
            if let Some(kind) = &s.kind {
                if !seen.insert((s.of.as_str(), kind.as_str())) {
                    self.push(
                        join(&s.path, "kind"),
                        Code::InvalidValue,
                        format!("l'écran « {} » a déjà un état « {kind} »", s.of),
                    );
                }
            }
        }
    }

    /// Techno du projet : la forme d'un id de profil de cible. Une techno sans
    /// profil dans WordMobile est permise.
    fn target(&mut self, v: &Value) {
        if !self.v2 {
            self.push(
                "target",
                Code::UnknownField,
                "champ inconnu : \"target\" (la techno arrive avec le format 0.2)",
            );
        } else if let Some(s) = self.string(v, "target", false) {
            if !is_target(s) {
                self.push(
                    "target",
                    Code::InvalidValue,
                    "techno : minuscules, chiffres et tirets (2 à 40), commence par une lettre",
                );
            }
        }
    }

    /// Base de données et hébergement de l'application.
    fn services(&mut self, v: &Value) {
        if !self.v2 {
            self.push(
                "services",
                Code::UnknownField,
                "champ inconnu : \"services\" (la base et l'hébergement arrivent avec le format 0.2)",
            );
            return;
        }
        let Some(map) = self.object(v, "services", &["database", "hosting"]) else {
            return;
        };
        for (key, allowed) in [("database", DATABASES), ("hosting", HOSTINGS)] {
            if let Some(value) = self.required(map, key, "services") {
                self.one_of(value, &join("services", key), allowed);
            }
        }
    }

    fn design(&mut self, v: &Value, resolve_links: bool) {
        let Some(map) = self.object(
            v,
            ROOT,
            &[
                "version", "project", "tokens", "screens", "brief", "target", "services",
            ],
        ) else {
            return;
        };

        if let Some(version) = self.required(map, "version", ROOT) {
            if let Some(s) = self.string(version, "version", false) {
                // Version inconnue : on vérifie le reste comme la version actuelle.
                self.v2 = s != "0.1";
                if !SUPPORTED_VERSIONS.contains(&s) {
                    self.push(
                        "version",
                        Code::InvalidValue,
                        format!(
                            "version de format non prise en charge (permises : {} ; actuelle : {SCHEMA_VERSION})",
                            SUPPORTED_VERSIONS.join(", ")
                        ),
                    );
                }
            }
        }
        self.req_string(map, "project", ROOT, true);
        if let Some(tokens) = self.required(map, "tokens", ROOT) {
            self.tokens(tokens, "tokens");
        }
        if let Some(screens) = self.required(map, "screens", ROOT) {
            if let Value::Array(items) = screens {
                if items.is_empty() {
                    self.push("screens", Code::InvalidLength, "au moins un écran attendu");
                } else if items.len() > self.limits.max_screens {
                    self.push(
                        "screens",
                        Code::TooMany,
                        format!("trop d'écrans (maximum {})", self.limits.max_screens),
                    );
                } else {
                    let mut screen_ids = HashSet::new();
                    for (i, s) in items.iter().enumerate() {
                        self.screen(s, &index("screens", i), &mut screen_ids);
                        if self.elements_capped {
                            break;
                        }
                    }
                    // Lecture interrompue : tous les écrans ne sont pas connus.
                    if resolve_links && !self.elements_capped {
                        for (path, id) in std::mem::take(&mut self.links) {
                            if !screen_ids.contains(&id) {
                                self.push(
                                    path,
                                    Code::UnknownScreen,
                                    format!("écran inconnu : {id}"),
                                );
                            }
                        }
                        self.check_states();
                    }
                }
            } else {
                self.wrong_type("screens", "liste", screens);
            }
        }
        if let Some(brief) = map.get("brief") {
            self.string(brief, "brief", false);
        }
        if let Some(target) = map.get("target") {
            self.target(target);
        }
        if let Some(services) = map.get("services") {
            self.services(services);
        }
    }
}

/// Chemin d'une clé arbitraire : `a.b` si c'est un nom simple, sinon
/// `a["clé bizarre"]`, coupé à 60 caractères.
fn field_path(path: &str, key: &str) -> String {
    if is_name(key) {
        join(path, key)
    } else {
        let shown: String = key.chars().take(60).collect();
        let quoted = Value::String(shown).to_string();
        if path == ROOT {
            format!("[{quoted}]")
        } else {
            format!("{path}[{quoted}]")
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn couleurs_hex() {
        for ok in ["#abc", "#ABCDEF", "#11223344"] {
            assert!(is_hex_color(ok), "{ok}");
        }
        for bad in ["abc", "#ab", "#abcd", "#ggg", "#1234567", "", "#", "orange"] {
            assert!(!is_hex_color(bad), "{bad}");
        }
    }

    #[test]
    fn references_de_token() {
        assert_eq!(parse_token_ref("color.primary"), Some(("color", "primary")));
        assert_eq!(parse_token_ref("space.4"), Some(("space", "4")));
        for bad in [
            "color.",
            ".x",
            "colour.x",
            "color.a.b",
            "color.a b",
            "color",
            "Color.x",
        ] {
            assert_eq!(parse_token_ref(bad), None, "{bad}");
        }
    }

    #[test]
    fn index_d_espacement_canonique() {
        assert_eq!(parse_space_index("0"), Some(0));
        assert_eq!(parse_space_index("12"), Some(12));
        for bad in [
            "",
            "04",
            "1e1",
            "-1",
            "+1",
            "1.0",
            "x",
            "99999999999999999999999",
        ] {
            assert_eq!(parse_space_index(bad), None, "{bad}");
        }
    }

    #[test]
    fn chemins_des_cles_bizarres() {
        assert_eq!(field_path("a", "b"), "a.b");
        assert_eq!(field_path(ROOT, "b"), "b");
        assert_eq!(field_path("a", "x y"), "a[\"x y\"]");
        assert_eq!(field_path(ROOT, "\"q\""), "[\"\\\"q\\\"\"]");
    }
}
