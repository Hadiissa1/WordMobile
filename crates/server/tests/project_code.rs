//! Code écrit à la main dans l'éditeur : rangé avec le projet, sans écraser
//! celui d'un autre (docs/43-modifier-le-code.md).

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::{Res, TestApp, User};
use serde_json::{json, Value};
use uuid::Uuid;

const SECRET: &str = "// calcul de la remise fidélité";

fn code() -> Value {
    json!({ "flutter": { "lib/screens/home_screen.dart": {
        "base": "class A {}\n", "mine": format!("{SECRET}\nclass A {{}}\n"), "screenId": "home"
    }}})
}

async fn get(t: &TestApp, p: Uuid, token: &str) -> Res {
    t.call(
        Method::GET,
        &format!("/v1/projects/{p}/code"),
        Some(token),
        None,
    )
    .await
}

async fn put(t: &TestApp, p: Uuid, token: &str, revision: Option<i64>, body: &Value) -> Res {
    let mut req = Request::builder()
        .method(Method::PUT)
        .uri(format!("/v1/projects/{p}/code"))
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::AUTHORIZATION, format!("Bearer {token}"));
    if let Some(n) = revision {
        req = req.header(header::IF_MATCH, format!("\"{n}\""));
    }
    t.send(req.body(Body::from(body.to_string())).unwrap())
        .await
}

async fn project(t: &TestApp, user: &User) -> Uuid {
    let p = t.project(user, "Boutique").await;
    let r = t.put_design(p, &user.token, &common::example(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    p
}

#[tokio::test]
async fn code_is_kept_with_the_design_it_goes_with() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project(&t, &a).await;

    let r = get(&t, p, &a.token).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["code"], json!({}));

    // Sans révision, ou avec celle d'un autre moment : rien n'est écrit.
    let r = put(&t, p, &a.token, None, &code()).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED);
    let r = put(&t, p, &a.token, Some(1), &code()).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.json);
    let r = t
        .put_design(p, &a.token, &common::example(), Some("\"1\""))
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    let r = put(&t, p, &a.token, Some(1), &json!({})).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED);
    assert_eq!(r.json["error"]["code"], "revision_conflict");
    assert_eq!(r.json["error"]["current_revision"], 2);

    let r = get(&t, p, &a.token).await;
    assert_eq!(r.json["code"], code());
    assert_eq!(r.json["design_revision"], 1);

    // Un code vide efface.
    let r = put(&t, p, &a.token, Some(2), &json!({ "flutter": {} })).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert_eq!(get(&t, p, &a.token).await.json["code"], json!({}));

    // Le journal dit combien de fichiers, jamais leur contenu.
    let log: Vec<Value> = sqlx::query_scalar(
        "SELECT details FROM audit_log WHERE action = 'project_code.saved' ORDER BY id",
    )
    .fetch_all(&t.db)
    .await
    .unwrap();
    assert_eq!(log.len(), 2);
    assert_eq!(log[0], json!({ "design_revision": 1, "files": 1 }));
    t.cleanup().await;
}

#[tokio::test]
async fn bad_code_is_refused() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project(&t, &a).await;
    let file = json!({ "base": "", "mine": "" });
    let one = |target: &str, path: &str, file: Value| json!({ target: { path: file } });
    for bad in [
        json!([]),
        json!({ "flutter": 3 }),
        one("flutter", "lib/a.dart", json!({ "base": "" })),
        one(
            "flutter",
            "lib/a.dart",
            json!({ "base": "", "mine": "", "run": true }),
        ),
        one(
            "flutter",
            "lib/a.dart",
            json!({ "base": "", "mine": "a\u{0}b" }),
        ),
        one(
            "flutter",
            "lib/a.dart",
            json!({ "base": "", "mine": "", "screenId": "a b" }),
        ),
        one("flutter", "../secret", file.clone()),
        one("flutter", "/etc/passwd", file.clone()),
        one("flutter", "lib//a.dart", file.clone()),
        one("fl utter", "a.dart", file.clone()),
        Value::Object(
            (0..11)
                .map(|i| (format!("t{i}"), json!({ "a": file })))
                .collect(),
        ),
    ] {
        let r = put(&t, p, &a.token, Some(1), &bad).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{bad} {}",
            r.json
        );
        assert_eq!(r.json["error"]["code"], "invalid_code");
    }
    let big = one(
        "flutter",
        "a.dart",
        json!({ "base": "", "mine": "x".repeat(1024 * 1024) }),
    );
    let r = put(&t, p, &a.token, Some(1), &big).await;
    assert_eq!(r.status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(get(&t, p, &a.token).await.json["code"], json!({}));
    t.cleanup().await;
}

#[tokio::test]
async fn roles_and_teams_are_respected() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = project(&t, &a).await;
    let r = put(&t, p, &a.token, Some(1), &code()).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.json);

    // Une autre équipe ne voit rien.
    let r = get(&t, p, &b.token).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = put(&t, p, &b.token, Some(1), &json!({})).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // Un lecteur lit, mais n'écrit pas.
    t.add_member(a.org, b.id, "viewer").await;
    let r = get(&t, p, &b.token).await;
    assert_eq!(r.json["code"], code());
    let r = put(&t, p, &b.token, Some(1), &json!({})).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // Deuxième barrière : la base refuse aussi, sans passer par l'API.
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, b.id)
        .await
        .unwrap();
    let changed = sqlx::query("DELETE FROM project_code WHERE project_id = $1")
        .bind(p)
        .execute(&mut *tx)
        .await
        .unwrap();
    assert_eq!(changed.rows_affected(), 0);
    t.cleanup().await;
}
