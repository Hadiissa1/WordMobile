//! Robustesse : limites contre les fichiers piégés, et tests aléatoires
//! (proptest) qui vérifient qu'aucune entrée ne fait planter le validateur
//! et que tout design valide se convertit en types Rust sans perte.

use proptest::prelude::*;
use serde_json::{json, Value};
use wordmobile_validator::{
    parse_design, validate_json, validate_json_with, validate_value, Code, Limits, Report,
};

fn example() -> Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../examples/shopyline.wordmobile.json");
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

fn codes(r: &Report) -> Vec<Code> {
    r.issues.iter().map(|i| i.code).collect()
}

fn with_root(root: Value) -> Value {
    let mut d = example();
    d["screens"][1]["root"] = root;
    d
}

// ---------- limites ----------

#[test]
fn arbre_trop_profond_refuse_sans_planter() {
    let mut node = json!({ "id": "leaf", "type": "text", "content": "x" });
    for i in 0..60 {
        node = json!({ "id": format!("n{i}"), "type": "column", "children": [node] });
    }
    let r = validate_value(&with_root(node));
    assert!(!r.ok);
    assert!(codes(&r).contains(&Code::TooDeep));
}

#[test]
fn json_imbrique_a_l_extreme_refuse_sans_planter() {
    let deep = "[".repeat(100_000) + &"]".repeat(100_000);
    let r = validate_json(&deep);
    assert_eq!(codes(&r), vec![Code::TooDeep]);
    let deep_obj = r#"{"a":"#.repeat(50_000) + "1" + &"}".repeat(50_000);
    assert_eq!(codes(&validate_json(&deep_obj)), vec![Code::TooDeep]);
}

#[test]
fn fichier_trop_volumineux_refuse_avant_lecture() {
    let limits = Limits {
        max_bytes: 1_000,
        ..Limits::default()
    };
    let r = validate_json_with(&" ".repeat(1_001), &limits);
    assert_eq!(codes(&r), vec![Code::TooLarge]);
}

#[test]
fn trop_d_elements() {
    let children: Vec<Value> = (0..50)
        .map(|i| json!({ "id": format!("t{i}"), "type": "text", "content": "x" }))
        .collect();
    let d = with_root(json!({ "id": "page", "type": "column", "children": children }));
    let limits = Limits {
        max_elements: 20,
        ..Limits::default()
    };
    let r = validate_json_with(&d.to_string(), &limits);
    assert!(codes(&r).contains(&Code::TooMany));
    // Limites par défaut : accepté.
    assert!(validate_value(&d).ok);
}

#[test]
fn texte_trop_long() {
    let mut d = example();
    d["brief"] = json!("é".repeat(20_001));
    assert_eq!(codes(&validate_value(&d)), vec![Code::StringTooLong]);
    d["brief"] = json!("é".repeat(20_000));
    assert!(validate_value(&d).ok);
}

#[test]
fn trop_de_problemes_liste_coupee() {
    let children: Vec<Value> = (0..500)
        .map(|_| json!({ "id": "x", "type": "slider" }))
        .collect();
    let r = validate_value(&with_root(
        json!({ "id": "page", "type": "column", "children": children }),
    ));
    assert_eq!(r.issues.len(), Limits::default().max_issues + 1);
    assert_eq!(r.issues.last().unwrap().code, Code::TooManyIssues);
}

#[test]
fn json_invalide() {
    assert_eq!(
        codes(&validate_json("{ pas du json")),
        vec![Code::InvalidJson]
    );
    assert_eq!(codes(&validate_json("")), vec![Code::InvalidJson]);
}

#[test]
fn le_rapport_se_serialise_en_json_stable() {
    let mut d = example();
    d["version"] = json!("9.9");
    let v = serde_json::to_value(validate_value(&d)).unwrap();
    assert_eq!(v["ok"], json!(false));
    assert_eq!(v["issues"][0]["path"], json!("version"));
    assert_eq!(v["issues"][0]["code"], json!("invalid_value"));
    assert!(v["issues"][0]["message"].as_str().unwrap().contains("0.2"));
}

#[test]
fn walk_parcourt_tout_l_arbre_sans_recursion() {
    let d = parse_design(&example().to_string()).unwrap();
    let mut ids = Vec::new();
    let mut max_depth = 0;
    d.screens[0].root.walk(|el, depth| {
        ids.push(el.id().to_string());
        max_depth = max_depth.max(depth);
    });
    assert_eq!(ids.first().map(String::as_str), Some("page"));
    assert!(ids.contains(&"product-2-price".to_string()));
    assert_eq!(max_depth, 5);
}

// ---------- tests aléatoires ----------

fn arb_json() -> impl Strategy<Value = Value> {
    let leaf = prop_oneof![
        Just(Value::Null),
        any::<bool>().prop_map(Value::from),
        any::<i64>().prop_map(Value::from),
        any::<f64>()
            .prop_filter("fini", |f| f.is_finite())
            .prop_map(Value::from),
        ".{0,12}".prop_map(Value::from),
        prop::sample::select(vec![
            "color.primary",
            "space.2",
            "radius.md",
            "font.title",
            "fill",
            "hug",
            "#fff",
            "column",
            "text",
            "tabbar",
            "iphone-15",
            "0.1",
            "0.2",
            "motion.fast",
            "fadeUp",
            "countUp",
            "pulse",
            "empty",
        ])
        .prop_map(Value::from),
    ];
    leaf.prop_recursive(6, 64, 6, |inner| {
        prop_oneof![
            prop::collection::vec(inner.clone(), 0..6).prop_map(Value::Array),
            prop::collection::btree_map(
                prop::sample::select(vec![
                    "id",
                    "type",
                    "children",
                    "style",
                    "bg",
                    "content",
                    "variant",
                    "tokens",
                    "screens",
                    "root",
                    "version",
                    "tabs",
                    "active",
                    "x",
                    "zzz",
                    "motion",
                    "enter",
                    "press",
                    "stagger",
                    "loop",
                    "state",
                    "of",
                    "kind",
                    "effect",
                    "timing",
                    "notes",
                    "text",
                    "done",
                    "action",
                    "navigate",
                    "back",
                    "transition",
                    "actions",
                    "icon",
                ])
                .prop_map(String::from),
                inner,
                0..6
            )
            .prop_map(|m| Value::Object(m.into_iter().collect())),
        ]
    })
}

/// Forme d'un arbre d'éléments valide ; les ids sont attribués ensuite.
#[derive(Debug, Clone)]
enum Shape {
    Text(u8),
    Button(u8),
    Input(u8),
    Image,
    Icon(u8),
    Header(bool),
    TabBar(u8, u8),
    Visual(u8),
    Container(u8, Vec<Shape>),
}

fn arb_shape() -> impl Strategy<Value = Shape> {
    let leaf = prop_oneof![
        any::<u8>().prop_map(Shape::Text),
        any::<u8>().prop_map(Shape::Button),
        any::<u8>().prop_map(Shape::Input),
        Just(Shape::Image),
        any::<u8>().prop_map(Shape::Icon),
        any::<bool>().prop_map(Shape::Header),
        (2u8..=6, any::<u8>()).prop_map(|(n, a)| Shape::TabBar(n, a)),
        any::<u8>().prop_map(Shape::Visual),
    ];
    leaf.prop_recursive(8, 120, 6, |inner| {
        (any::<u8>(), prop::collection::vec(inner, 0..6)).prop_map(|(k, c)| Shape::Container(k, c))
    })
}

fn pick<'a>(items: &[&'a str], k: u8) -> &'a str {
    items[k as usize % items.len()]
}

fn style(k: u8) -> Value {
    let mut s = serde_json::Map::new();
    if k & 1 != 0 {
        s.insert(
            "bg".into(),
            json!(pick(
                &["color.primary", "color.surface", "#FF00AA", "#abc"],
                k
            )),
        );
    }
    if k & 2 != 0 {
        s.insert(
            "padding".into(),
            if k & 4 != 0 {
                json!({ "x": "space.2", "top": 4 })
            } else {
                json!("space.3")
            },
        );
    }
    if k & 8 != 0 {
        s.insert(
            "width".into(),
            json!(pick(&["fill", "hug", "radius.md"], k)),
        );
    }
    if k & 16 != 0 {
        s.insert("opacity".into(), json!(f64::from(k % 11) / 10.0));
    }
    if k & 32 != 0 {
        s.insert("shadow".into(), json!(pick(&["none", "sm", "md", "lg"], k)));
    }
    Value::Object(s)
}

fn build(shape: &Shape, next: &mut u32) -> Value {
    *next += 1;
    let id = format!("e{next}");
    match shape {
        Shape::Text(k) => json!({ "id": id, "type": "text", "content": format!("color.texte {k}"),
            "variant": pick(&["font.title", "font.body", "font.caption"], *k), "style": style(*k) }),
        Shape::Button(k) => json!({ "id": id, "type": "button", "label": "OK",
            "variant": pick(&["primary", "secondary", "ghost"], *k), "role": "space.999",
            "action": match k % 3 {
                0 => json!({ "back": true }),
                1 => json!({ "navigate": "s0" }),
                _ => json!({ "navigate": "s0", "transition": pick(&["push", "modal", "fade", "none"], k / 3) }),
            } }),
        Shape::Input(k) => {
            json!({ "id": id, "type": "input", "kind": pick(&["text", "email", "password", "number", "search"], *k) })
        }
        Shape::Image => json!({ "id": id, "type": "image", "alt": "photo", "fit": "cover",
            "notes": [{ "text": "color.nope" }, { "text": "Fait", "done": true }] }),
        Shape::Icon(k) => {
            json!({ "id": id, "type": "icon", "name": "star", "size": f64::from(*k) })
        }
        Shape::Header(b) => {
            json!({ "id": id, "type": "header", "title": "Titre", "back": b,
                "actions": ["a", { "icon": "b", "action": { "navigate": "s0" } }] })
        }
        Shape::TabBar(n, a) => {
            let tabs: Vec<Value> = (0..*n)
                .map(|i| json!({ "label": format!("T{i}"), "icon": "i", "action": { "navigate": "s0" } }))
                .collect();
            json!({ "id": id, "type": "tabbar", "tabs": tabs, "active": a % n })
        }
        Shape::Visual(k) => match k % 5 {
            0 => {
                json!({ "id": id, "type": "drawing", "alt": "dessin", "view": { "width": 100, "height": 50.5 }, "shapes": [
                { "shape": "rect", "x": -1, "y": 0, "width": 10, "height": 5, "radius": 2, "strokeWidth": 1.5 },
                { "shape": "ellipse", "cx": 1, "cy": 2, "rx": 3, "ry": 4, "fill": "color.primary" },
                { "shape": "line", "points": [[0, 0], [f64::from(*k), 1.5]], "stroke": "#abc" },
                { "shape": "polygon", "points": [[0, 0], [1, 1], [2, 0]], "opacity": 0.5 },
                { "shape": "path", "d": "M0 0L1 1Z" },
                { "shape": "text", "x": 0, "y": 0, "text": "color.nope", "size": 12, "anchor": pick(&["start", "middle", "end"], *k) }
            ] })
            }
            1 => {
                json!({ "id": id, "type": "scene", "alt": "scène", "spin": k & 1 == 0, "camera": { "yaw": 30, "pitch": 20 }, "objects": [
                { "shape": pick(&["box", "sphere", "cylinder", "cone", "torus"], k / 5), "size": [1, 2, 0.5], "position": [0, -1, 2], "rotation": [90, 0, 0], "color": "color.primary" }
            ] })
            }
            2 => {
                json!({ "id": id, "type": "chart", "alt": "courbe", "kind": pick(&["bar", "line", "area", "donut"], k / 5),
                "data": [{ "label": "A", "value": k }, { "label": "B", "value": 0, "color": "#FF0000" }] })
            }
            3 => json!({ "id": id, "type": "table", "columns": ["A", "B"], "rows": [["1", ""]] }),
            _ => {
                json!({ "id": id, "type": "diagram", "alt": "étapes", "direction": pick(&["down", "right"], k / 5),
                "nodes": [{ "id": "a", "label": "A", "shape": pick(&["box", "pill", "diamond"], k / 5) }, { "id": "b", "label": "B" }],
                "links": [{ "from": "a", "to": "b", "label": "oui" }, { "from": "b", "to": "a" }] })
            }
        },
        Shape::Container(k, children) => {
            let children: Vec<Value> = children.iter().map(|c| build(c, next)).collect();
            json!({ "id": id, "type": pick(&["column", "row", "card", "list"], *k), "gap": "space.1",
                "align": pick(&["start", "center", "end", "stretch"], *k), "scroll": k & 1 == 0,
                "style": style(*k), "children": children })
        }
    }
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 512, ..ProptestConfig::default() })]

    /// N'importe quel texte : jamais de plantage, et `ok` ⇔ aucune erreur.
    #[test]
    fn aucun_texte_ne_fait_planter(s in ".{0,300}") {
        let r = validate_json(&s);
        prop_assert_eq!(r.ok, r.issues.is_empty());
    }

    /// N'importe quelle valeur JSON : jamais de plantage.
    #[test]
    fn aucune_valeur_json_ne_fait_planter(v in arb_json()) {
        let r = validate_value(&v);
        prop_assert_eq!(r.ok, r.issues.is_empty());
    }

    /// L'exemple avec une valeur aléatoire greffée n'importe où : jamais de
    /// plantage, et s'il reste valide il se convertit en types Rust.
    #[test]
    fn greffe_aleatoire(v in arb_json(), path_seed in any::<u64>()) {
        let mut d = example();
        // Choisit un chemin au hasard en lecture seule, puis greffe.
        let mut pointer = String::new();
        let mut cur = &d;
        let mut seed = path_seed;
        for _ in 0..(seed % 8) {
            let step = match cur {
                Value::Object(m) if !m.is_empty() => {
                    let k = m.keys().nth((seed % m.len() as u64) as usize).unwrap();
                    Some((k.replace('~', "~0").replace('/', "~1"), &m[k]))
                }
                Value::Array(a) if !a.is_empty() => {
                    let i = (seed % a.len() as u64) as usize;
                    Some((i.to_string(), &a[i]))
                }
                _ => None,
            };
            match step {
                Some((seg, next)) => { pointer.push('/'); pointer.push_str(&seg); cur = next; }
                None => break,
            }
            seed /= 7;
        }
        *d.pointer_mut(&pointer).unwrap() = v;
        let text = d.to_string();
        let r = validate_json(&text);
        if r.ok {
            prop_assert!(parse_design(&text).is_ok());
        }
    }

    /// Tout design construit selon les règles est accepté, se convertit en
    /// types Rust, et la conversion inverse redonne un design valide identique.
    #[test]
    fn designs_valides_acceptes_et_aller_retour(shapes in prop::collection::vec(arb_shape(), 1..4)) {
        let mut d = example();
        let mut next = 0;
        let screens: Vec<Value> = shapes.iter().enumerate().map(|(i, s)| json!({
            "id": format!("s{i}"), "name": format!("Écran {i}"),
            "device": if i % 2 == 0 { "iphone-15" } else { "pixel-8" },
            "root": build(s, &mut next),
        })).collect();
        d["screens"] = Value::Array(screens);
        let text = d.to_string();
        let r = validate_json(&text);
        prop_assert!(r.ok, "{:?}", r.issues);
        let model = parse_design(&text).unwrap();
        let again = serde_json::to_string(&model).unwrap();
        prop_assert!(validate_json(&again).ok);
        prop_assert_eq!(parse_design(&again).unwrap(), model);
    }
}

#[test]
fn upgrade_passe_un_design_0_1_en_0_2_sans_rien_d_autre() {
    use wordmobile_validator::{upgrade, SCHEMA_VERSION};
    let mut d = json!({ "version": "0.1", "project": "x" });
    assert!(upgrade(&mut d));
    assert_eq!(d, json!({ "version": SCHEMA_VERSION, "project": "x" }));
    // Déjà à jour, version inconnue ou pas un objet : rien ne change.
    assert!(!upgrade(&mut d));
    let mut future = json!({ "version": "9.9" });
    assert!(!upgrade(&mut future));
    assert!(!upgrade(&mut json!([1, 2])));
}

#[test]
fn les_animations_sont_lues_en_types_rust() {
    use wordmobile_validator::model::{EnterEffect, PressEffect};
    let d = parse_design(&example().to_string()).unwrap();
    let motion = d.tokens.motion.as_ref().unwrap();
    assert_eq!(motion["fast"].duration, 150.0);
    let mut seen = Vec::new();
    d.screens[1].root.walk(|el, _| {
        if let Some(m) = el.motion() {
            seen.push((el.id().to_string(), m.clone()));
        }
    });
    assert_eq!(seen.len(), 1);
    let (id, m) = &seen[0];
    assert_eq!(id, "submit");
    let enter = m.enter.as_ref().unwrap();
    assert_eq!(enter.effect, EnterEffect::FadeUp);
    assert_eq!(enter.delay, Some(200.0));
    assert_eq!(m.press.as_ref().unwrap().effect, PressEffect::PressScale);
}
