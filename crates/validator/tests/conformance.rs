//! Joue les cas partagés de `conformance/cases.json` : le validateur Rust doit
//! trouver exactement les problèmes attendus (chemin et code).

use serde_json::Value;
use wordmobile_validator::{parse_design, parse_valid_value_with, validate_json, Limits};

fn root() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn pointer_parts(path: &str) -> Vec<String> {
    path.split('/')
        .skip(1)
        .map(|p| p.replace("~1", "/").replace("~0", "~"))
        .collect()
}

/// Patch JSON minimal (RFC 6902 : add, remove, replace).
fn apply(doc: &mut Value, op: &Value) {
    let kind = op["op"].as_str().unwrap();
    let parts = pointer_parts(op["path"].as_str().unwrap());
    if parts.is_empty() {
        *doc = op["value"].clone();
        return;
    }
    let (last, parents) = parts.split_last().unwrap();
    let mut target = &mut *doc;
    for p in parents {
        target = match target {
            Value::Array(a) => &mut a[p.parse::<usize>().unwrap()],
            Value::Object(m) => m.get_mut(p).unwrap(),
            _ => panic!("chemin invalide"),
        };
    }
    match (kind, target) {
        ("remove", Value::Object(m)) => {
            m.remove(last).unwrap();
        }
        ("remove", Value::Array(a)) => {
            a.remove(last.parse().unwrap());
        }
        ("add" | "replace", Value::Object(m)) => {
            if kind == "replace" {
                assert!(m.contains_key(last), "replace sur un champ absent : {last}");
            }
            m.insert(last.clone(), op["value"].clone());
        }
        ("add", Value::Array(a)) => a.insert(last.parse().unwrap(), op["value"].clone()),
        ("replace", Value::Array(a)) => a[last.parse::<usize>().unwrap()] = op["value"].clone(),
        other => panic!("opération non gérée : {:?}", other.0),
    }
}

#[test]
fn cas_de_conformance() {
    let corpus: Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("conformance/cases.json")).unwrap(),
    )
    .unwrap();
    let base: Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("examples/shopyline.wordmobile.json")).unwrap(),
    )
    .unwrap();
    let mut failures = Vec::new();
    for case in corpus["cases"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let mut doc = base.clone();
        for op in case["patch"].as_array().unwrap() {
            apply(&mut doc, op);
        }
        let text = doc.to_string();
        let report = validate_json(&text);
        let got: Vec<(String, String)> = report
            .issues
            .iter()
            .map(|i| {
                (
                    i.path.clone(),
                    serde_json::to_value(i.code)
                        .unwrap()
                        .as_str()
                        .unwrap()
                        .to_string(),
                )
            })
            .collect();
        let want: Vec<(String, String)> = case["issues"]
            .as_array()
            .unwrap()
            .iter()
            .map(|i| {
                (
                    i["path"].as_str().unwrap().to_string(),
                    i["code"].as_str().unwrap().to_string(),
                )
            })
            .collect();
        if got != want || report.ok != case["valid"].as_bool().unwrap() {
            failures.push(format!(
                "« {name} »\n  attendu : {want:?}\n  obtenu  : {got:?}"
            ));
        }
        // La fonction utilisée par le serveur donne exactement le même verdict.
        match parse_valid_value_with(&text, &Limits::default()) {
            Ok(v) => {
                assert!(report.ok, "« {name} » : verdicts différents");
                assert_eq!(v, doc, "« {name} » : valeur relue différente");
            }
            Err(issues) => assert_eq!(issues, report.issues, "« {name} »"),
        }
        // Un design valide se convertit toujours en types Rust.
        if report.ok {
            parse_design(&text)
                .unwrap_or_else(|e| panic!("« {name} » valide mais non convertible : {e:?}"));
        }
    }
    assert!(
        failures.is_empty(),
        "{} cas en échec :\n{}",
        failures.len(),
        failures.join("\n")
    );
}

/// Une variante est un écran seul : ses liens mènent ailleurs. Tout le reste
/// est vérifié comme d'habitude.
#[test]
fn un_extrait_garde_ses_liens_vers_les_ecrans_absents() {
    use wordmobile_validator::{parse_valid_excerpt_with, Code};
    let mut d: Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("examples/shopyline.wordmobile.json")).unwrap(),
    )
    .unwrap();
    d["screens"].as_array_mut().unwrap().truncate(1);
    let cta = "/screens/0/root/children/1/children/2/children/1";
    d.pointer_mut(cta).unwrap()["action"] = serde_json::json!({ "navigate": "login" });
    let limits = Limits::default();
    let issues = parse_valid_value_with(&d.to_string(), &limits).unwrap_err();
    assert_eq!(issues[0].code, Code::UnknownScreen);
    assert_eq!(
        parse_valid_excerpt_with(&d.to_string(), &limits).unwrap(),
        d
    );
    d.pointer_mut(cta).unwrap()["action"]["navigate"] = serde_json::json!("pas un id");
    assert!(parse_valid_excerpt_with(&d.to_string(), &limits).is_err());
}
