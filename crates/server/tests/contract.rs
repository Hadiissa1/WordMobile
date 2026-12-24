//! Étape 20 : le contrat de design. Une personne valide la capture reçue ;
//! Claude Code télécharge les références, sans jamais pouvoir les changer.

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::{Res, TestApp, User};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;
use uuid::Uuid;

const CAPTURE: &[u8] = include_bytes!("../../../demos/react-native/captures/accueil-clair.png");
const DARK: &[u8] = include_bytes!("../../../demos/react-native/captures/accueil-sombre.png");

async fn tool(t: &TestApp, token: &str, name: &str, args: Value) -> Value {
    let body = json!({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": { "name": name, "arguments": args },
    });
    let req = Request::builder()
        .method(Method::POST)
        .uri("/mcp")
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .header("mcp-protocol-version", "2025-11-25")
        .body(Body::from(body.to_string()))
        .unwrap();
    let r = t.send(req).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    r.json["result"].clone()
}

async fn ok(t: &TestApp, token: &str, name: &str, args: Value) -> Value {
    let r = tool(t, token, name, args).await;
    assert_eq!(r["isError"], false, "{r}");
    r["structuredContent"].clone()
}

async fn project(t: &TestApp, user: &User) -> Uuid {
    let p = t.project(user, "ShopyLine").await;
    let r = t.put_design(p, &user.token, &common::example(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    p
}

/// Envoie une capture comme Claude Code ; renvoie sa date.
async fn capture(t: &TestApp, user: &User, p: Uuid, png: &[u8]) -> Value {
    let args = json!({ "project_id": p, "screen_id": "home", "theme": "light" });
    let r = ok(t, &user.token, "push_implementation_screenshot", args).await;
    let req = Request::builder()
        .method(Method::POST)
        .uri("/v1/captures")
        .header(
            header::AUTHORIZATION,
            r["upload"]["headers"]["Authorization"].as_str().unwrap(),
        )
        .body(Body::from(png.to_vec()))
        .unwrap();
    let r = t.send(req).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    r.json["capture"]["uploaded_at"].clone()
}

fn home(p: Uuid) -> String {
    format!("/v1/projects/{p}/contract/home/light")
}

async fn put(t: &TestApp, user: &User, uri: &str, at: &Value) -> Res {
    let body = json!({ "capture_at": at });
    t.call(Method::PUT, uri, Some(&user.token), Some(body))
        .await
}

async fn list(t: &TestApp, user: &User, p: Uuid) -> Vec<Value> {
    let r = t
        .get(&format!("/v1/projects/{p}/contract"), &user.token)
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    r.json["items"].as_array().unwrap().clone()
}

async fn bytes(t: &TestApp, auth: &str, uri: &str) -> (StatusCode, Vec<u8>) {
    let req = Request::builder()
        .uri(uri)
        .header(header::AUTHORIZATION, auth)
        .body(Body::empty())
        .unwrap();
    let res = t.app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    (
        status,
        res.into_body().collect().await.unwrap().to_bytes().to_vec(),
    )
}

/// L'en-tête du lien de téléchargement, tel qu'écrit dans la commande.
fn link(contract: &Value) -> String {
    let command = contract["command"].as_str().unwrap();
    let start = command.find("Bearer ").unwrap();
    command[start..].split('\'').next().unwrap().to_owned()
}

#[tokio::test]
async fn a_person_validates_then_claude_code_downloads() {
    let t = TestApp::with(|c| c.public_url = Some("https://wm.test".into())).await;
    let a = t.user("Hadi").await;
    let p = project(&t, &a).await;
    let ask = json!({ "project_id": p });

    // Rien de validé : ni lien, ni section dans le brief.
    let r = ok(&t, &a.token, "get_design_contract", ask.clone()).await;
    assert!(r["screens"].as_array().unwrap().is_empty() && r.get("command").is_none());
    let screen = json!({ "project_id": p, "screen_id": "home" });
    let r = ok(&t, &a.token, "get_screen", screen.clone()).await;
    assert!(!r["brief"].as_str().unwrap().contains("Contrat de design"));

    // Sans capture, puis avec une capture que la personne n'a pas vue.
    let r = put(&t, &a, &home(p), &json!("2026-12-24T00:00:00Z")).await;
    assert_eq!(r.json["error"]["code"], "no_capture");
    let first = capture(&t, &a, p, DARK).await;
    let second = capture(&t, &a, p, CAPTURE).await;
    let r = put(&t, &a, &home(p), &first).await;
    assert_eq!(r.json["error"]["code"], "capture_changed");
    let r = put(&t, &a, &home(p), &second).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.json);

    let items = list(&t, &a, p).await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["file"], "home.light.png");
    assert_eq!(items[0]["capture_at"], second);
    assert_eq!(items[0]["design_changed"], false);

    // Une capture plus récente ne change pas la référence.
    capture(&t, &a, p, DARK).await;
    let sent = wordmobile_server::png::clean(CAPTURE).unwrap().bytes;
    let own = format!("Bearer {}", a.token);
    assert!(bytes(&t, &own, &home(p)).await.1 == sent);

    // Claude Code : le brief prévient, et l'outil donne les fichiers.
    let r = ok(&t, &a.token, "get_screen", screen.clone()).await;
    assert!(r["brief"]
        .as_str()
        .unwrap()
        .contains("**Cet écran est validé** (thème clair)"));
    let r = ok(&t, &a.token, "get_design_contract", ask.clone()).await;
    let auth = link(&r);
    assert!(auth.starts_with("Bearer wmc_"));
    let command = r["command"].as_str().unwrap();
    for name in [
        "contract.json",
        "check.mjs",
        "compare.mjs",
        "home.light.png",
    ] {
        let pair = format!("-o 'wordmobile/contract/{name}' 'https://wm.test/v1/contract/{name}'");
        assert!(command.contains(&pair), "{command}");
        assert_eq!(
            bytes(&t, &auth, &format!("/v1/contract/{name}")).await.0,
            StatusCode::OK
        );
    }
    let (_, png) = bytes(&t, &auth, "/v1/contract/home.light.png").await;
    assert!(png == sent);
    let (_, json) = bytes(&t, &auth, "/v1/contract/contract.json").await;
    let manifest: Value = serde_json::from_slice(&json).unwrap();
    assert_eq!(manifest["format"], "wordmobile-contract/1");
    assert_eq!(manifest["screens"][0]["name"], "Accueil");
    assert_eq!(manifest["screens"][0]["sha256"], items[0]["sha256"]);
    let (status, _) = bytes(&t, &auth, "/v1/contract/autre.png").await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // Le design change : la référence est à revoir, et le brief le dit.
    let changed = common::example().replacen("Voir les offres", "Tout voir", 1);
    let r = t.put_design(p, &a.token, &changed, Some("\"1\"")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(list(&t, &a, p).await[0]["design_changed"], true);
    let r = ok(&t, &a.token, "get_screen", screen).await;
    assert!(r["brief"]
        .as_str()
        .unwrap()
        .contains("**son design a changé depuis**"));

    // Retrait, et journal d'audit.
    for wanted in [StatusCode::NO_CONTENT, StatusCode::NOT_FOUND] {
        let r = t.call(Method::DELETE, &home(p), Some(&a.token), None).await;
        assert_eq!(r.status, wanted);
    }
    let log: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM audit_log WHERE action LIKE 'screen_contract.%' ORDER BY id",
    )
    .fetch_all(&t.db)
    .await
    .unwrap();
    assert_eq!(
        log,
        ["screen_contract.validated", "screen_contract.deleted"]
    );
    t.cleanup().await;
}

#[tokio::test]
async fn ignored_zones_are_checked_and_survive_a_new_validation() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let p = project(&t, &a).await;
    let at = capture(&t, &a, p, CAPTURE).await;
    put(&t, &a, &home(p), &at).await;
    let patch = |zones: Value| {
        let (t, a) = (&t, &a);
        async move {
            let body = json!({ "ignore": zones });
            t.call(Method::PATCH, &home(p), Some(&a.token), Some(body))
                .await
        }
    };
    let zone = json!({ "x": 0, "y": 0, "w": 786, "h": 40 });
    assert_eq!(patch(json!([zone])).await.status, StatusCode::NO_CONTENT);
    let outside = json!([{ "x": 700, "y": 0, "w": 87, "h": 40 }]);
    assert_eq!(patch(outside).await.json["error"]["code"], "invalid_zones");
    let many = vec![zone.clone(); 31];
    assert_eq!(
        patch(json!(many)).await.json["error"]["code"],
        "invalid_zones"
    );

    let at = capture(&t, &a, p, DARK).await;
    put(&t, &a, &home(p), &at).await;
    assert_eq!(list(&t, &a, p).await[0]["ignore"], json!([zone]));
    t.cleanup().await;
}

#[tokio::test]
async fn only_editors_validate_and_links_follow_access() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let c = t.user("C").await;
    let p = project(&t, &a).await;
    let at = capture(&t, &a, p, CAPTURE).await;
    t.add_member(a.org, b.id, "viewer").await;

    // Lecteur : lit, ne valide pas. Autre équipe : introuvable.
    assert_eq!(
        put(&t, &b, &home(p), &at).await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        put(&t, &c, &home(p), &at).await.status,
        StatusCode::NOT_FOUND
    );
    put(&t, &a, &home(p), &at).await;
    assert_eq!(list(&t, &b, p).await.len(), 1);
    let ask = json!({ "project_id": p });
    let r = tool(&t, &c.token, "get_design_contract", ask.clone()).await;
    assert_eq!(r["isError"], true);

    // Le lien ne lit que le contrat, et suit les droits de la personne.
    let auth = link(&ok(&t, &b.token, "get_design_contract", ask.clone()).await);
    let file = "/v1/contract/home.light.png";
    assert_eq!(bytes(&t, &auth, file).await.0, StatusCode::OK);
    assert_eq!(bytes(&t, &auth, "/v1/me").await.0, StatusCode::UNAUTHORIZED);
    sqlx::query("DELETE FROM memberships WHERE org_id = $1 AND user_id = $2")
        .bind(a.org)
        .bind(b.id)
        .execute(&t.db)
        .await
        .unwrap();
    assert_eq!(bytes(&t, &auth, file).await.0, StatusCode::NOT_FOUND);

    let auth = link(&ok(&t, &a.token, "get_design_contract", ask.clone()).await);
    sqlx::query(
        "UPDATE contract_links SET created_at = now() - interval '20 minutes',
                                   expires_at = now() - interval '1 second'",
    )
    .execute(&t.db)
    .await
    .unwrap();
    assert_eq!(bytes(&t, &auth, file).await.0, StatusCode::UNAUTHORIZED);

    let auth = link(&ok(&t, &a.token, "get_design_contract", ask.clone()).await);
    // Jamais plus de dix liens par personne : les plus anciens partent.
    for _ in 0..10 {
        ok(&t, &a.token, "get_design_contract", ask.clone()).await;
    }
    assert_eq!(bytes(&t, &auth, file).await.0, StatusCode::UNAUTHORIZED);
    let last = link(&ok(&t, &a.token, "get_design_contract", ask).await);
    sqlx::query("UPDATE api_tokens SET revoked_at = now() WHERE user_id = $1")
        .bind(a.id)
        .execute(&t.db)
        .await
        .unwrap();
    assert_eq!(bytes(&t, &last, file).await.0, StatusCode::UNAUTHORIZED);
    t.cleanup().await;
}

#[tokio::test]
async fn the_database_refuses_what_the_api_would_refuse() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = project(&t, &a).await;
    let at = capture(&t, &a, p, CAPTURE).await;
    put(&t, &a, &home(p), &at).await;
    t.add_member(a.org, b.id, "viewer").await;

    let mut tx = wordmobile_server::db::begin_as(&t.app_db, b.id)
        .await
        .unwrap();
    for sql in [
        "UPDATE screen_contracts SET ignore = '[]'",
        "DELETE FROM screen_contracts",
    ] {
        let n = sqlx::query(sql).execute(&mut *tx).await.unwrap();
        assert_eq!(n.rows_affected(), 0, "{sql}");
    }
    let err = sqlx::query(
        "INSERT INTO screen_contracts (project_id, screen_id, theme, png, sha256, width, height,
                                       design_print, capture_at, validated_by)
         VALUES ($1, 'home', 'dark', '\\x00', sha256('x'), 1, 1, sha256('x'), now(), $2)",
    )
    .bind(p)
    .bind(b.id)
    .execute(&mut *tx)
    .await
    .unwrap_err();
    assert!(err.to_string().contains("row-level security"), "{err}");
    drop(tx);
    t.cleanup().await;
}
