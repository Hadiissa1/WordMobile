//! Étape 19 : exemples de données réelles, envoyés par Claude Code (MCP) ou
//! par l'éditeur, puis mesurés (jamais cités) dans le brief de get_screen.

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::{Res, TestApp, User};
use serde_json::{json, Value};
use uuid::Uuid;

const LONG: &str = "Sac à dos de randonnée imperméable 45 litres";

fn data() -> Value {
    json!({
        "format": "wordmobile-sample-data/1",
        "collections": [{
            "name": "products",
            "label": "Produits",
            "source": "src/api/products.ts",
            "fields": [{ "name": "name" }, { "name": "photo", "kind": "image" }],
            "items": [
                { "name": "Sac", "photo": "sac.jpg" },
                { "name": LONG, "photo": null }
            ]
        }]
    })
}

async fn call_tool(t: &TestApp, token: &str, name: &str, args: Value) -> Value {
    let body = json!({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": { "name": name, "arguments": args },
    });
    let req = Request::builder()
        .method(Method::POST)
        .uri("/mcp")
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::ACCEPT, "application/json, text/event-stream")
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .header("mcp-protocol-version", "2025-11-25")
        .body(Body::from(body.to_string()))
        .unwrap();
    let r = t.send(req).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    r.json["result"].clone()
}

/// Un projet dont l'accueil montre une liste de produits.
async fn project(t: &TestApp, user: &User) -> Uuid {
    let p = t.project(user, "Boutique").await;
    let mut design: Value = serde_json::from_str(&common::example()).unwrap();
    let list = json!({
        "id": "shelf", "type": "row", "bind": { "collection": "products", "each": true },
        "children": [{ "id": "item", "type": "card", "children": [
            { "id": "item-photo", "type": "image", "alt": "Photo", "bind": { "field": "photo" } },
            { "id": "item-name", "type": "text", "content": "Exemple", "bind": { "field": "name" } }
        ]}]
    });
    design["screens"][0]["root"]["children"][1]["children"]
        .as_array_mut()
        .unwrap()
        .push(list);
    let r = t
        .put_design(p, &user.token, &design.to_string(), None)
        .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    p
}

async fn api(t: &TestApp, method: Method, p: Uuid, token: &str, body: Option<Value>) -> Res {
    let path = format!("/v1/projects/{p}/sample-data");
    t.call(method, &path, Some(token), body).await
}

async fn brief(t: &TestApp, token: &str, p: Uuid) -> String {
    let args = json!({ "project_id": p, "screen_id": "home" });
    let r = call_tool(t, token, "get_screen", args).await;
    assert_eq!(r["isError"], false, "{r}");
    // Aucune valeur ne sort par get_screen, seulement des mesures.
    assert!(!r.to_string().contains(LONG));
    r["structuredContent"]["brief"].as_str().unwrap().to_owned()
}

#[tokio::test]
async fn claude_code_pushes_samples_and_the_brief_measures_them() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project(&t, &a).await;

    let r = api(&t, Method::GET, p, &a.token, None).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(r.json["error"]["code"], "no_sample_data");
    // Sans données, le brief dit quand même ce qui vient du projet.
    let text = brief(&t, &a.token, p).await;
    assert!(text.contains("## Données"), "{text}");
    assert!(
        text.contains("- text `item-name` : `products.name`\n"),
        "{text}"
    );

    let args = json!({ "project_id": p, "data": data() });
    let r = call_tool(&t, &a.token, "push_sample_data", args).await;
    assert_eq!(r["isError"], false, "{r}");
    assert_eq!(r["structuredContent"]["collections"]["products"], 2);

    let text = brief(&t, &a.token, p).await;
    assert!(
        text.contains("chaque enfant montre une donnée de `products`"),
        "{text}"
    );
    assert!(
        text.contains("`products.name`, de 3 à 44 caractères"),
        "{text}"
    );
    assert!(
        text.contains("`products.photo`, **absent dans 1 exemple(s) sur 2**"),
        "{text}"
    );
    assert!(
        text.contains("`products` : « src/api/products.ts »"),
        "{text}"
    );

    // Un nouvel envoi remplace le précédent ; l'éditeur lit, puis efface.
    let r = api(&t, Method::PUT, p, &a.token, Some(data())).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    let r = api(&t, Method::GET, p, &a.token, None).await;
    assert_eq!(r.json["revision"], 2);
    assert_eq!(r.json["data"]["collections"][0]["items"][1]["name"], LONG);
    let r = api(&t, Method::DELETE, p, &a.token, None).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    let r = api(&t, Method::DELETE, p, &a.token, None).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // Le journal dit combien, jamais quoi.
    let log: Vec<(String, Value)> = sqlx::query_as(
        "SELECT action, details FROM audit_log WHERE action LIKE 'sample_data.%' ORDER BY id",
    )
    .fetch_all(&t.db)
    .await
    .unwrap();
    assert_eq!(log.len(), 3);
    assert_eq!(log[0].1["via"], "mcp");
    assert_eq!(log[0].1["collections"], json!({ "products": 2 }));
    assert_eq!(log[2].0, "sample_data.deleted");
    assert!(!format!("{log:?}").contains(LONG));
    t.cleanup().await;
}

#[tokio::test]
async fn bad_samples_are_refused() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project(&t, &a).await;
    let mut bad = data();
    bad["collections"][0]["items"][0]["price"] = json!("3 €");
    let args = json!({ "project_id": p, "data": bad });
    let r = call_tool(&t, &a.token, "push_sample_data", args).await;
    assert_eq!(r["isError"], true);
    let message = r["content"][0]["text"].as_str().unwrap();
    assert!(
        message.contains("« price » n'est pas dans fields"),
        "{message}"
    );
    let r = api(&t, Method::PUT, p, &a.token, Some(bad)).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(r.json["error"]["code"], "invalid_sample_data");
    let r = api(&t, Method::GET, p, &a.token, None).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    t.cleanup().await;
}

#[tokio::test]
async fn roles_and_teams_are_respected() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = project(&t, &a).await;
    let r = api(&t, Method::PUT, p, &a.token, Some(data())).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);

    // Une autre équipe ne voit rien.
    let r = api(&t, Method::GET, p, &b.token, None).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(r.json["error"]["code"], "not_found");

    // Un lecteur lit, mais n'envoie ni n'efface.
    t.add_member(a.org, b.id, "viewer").await;
    let r = api(&t, Method::GET, p, &b.token, None).await;
    assert_eq!(r.status, StatusCode::OK);
    let r = api(&t, Method::PUT, p, &b.token, Some(data())).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = api(&t, Method::DELETE, p, &b.token, None).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let args = json!({ "project_id": p, "data": data() });
    let r = call_tool(&t, &b.token, "push_sample_data", args).await;
    assert_eq!(r["isError"], true);

    // Deuxième barrière : la base refuse aussi, sans passer par l'API.
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, b.id)
        .await
        .unwrap();
    let changed = sqlx::query("DELETE FROM sample_data WHERE project_id = $1")
        .bind(p)
        .execute(&mut *tx)
        .await
        .unwrap();
    assert_eq!(changed.rows_affected(), 0);
    t.cleanup().await;
}
