//! Étape 7 : la capture de l'écran réel, demandée par MCP, envoyée avec un
//! billet à usage unique, puis lue par l'éditeur.

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::{Res, TestApp, TestIdp, User};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;
use uuid::Uuid;

const CAPTURE: &[u8] = include_bytes!("../../../demos/react-native/captures/accueil-clair.png");
const DARK: &[u8] = include_bytes!("../../../demos/react-native/captures/accueil-sombre.png");

async fn ask(t: &TestApp, token: &str, args: Value) -> Value {
    let body = json!({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": { "name": "push_implementation_screenshot", "arguments": args },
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

/// Demande un billet et renvoie l'en-tête `Authorization` à utiliser.
async fn ticket(t: &TestApp, token: &str, args: Value) -> String {
    let r = ask(t, token, args).await;
    assert_eq!(r["isError"], false, "{r}");
    r["structuredContent"]["upload"]["headers"]["Authorization"]
        .as_str()
        .unwrap()
        .to_owned()
}

fn refusal(r: &Value) -> &str {
    assert_eq!(r["isError"], true, "{r}");
    r["content"][0]["text"].as_str().unwrap()
}

async fn upload(t: &TestApp, auth: &str, png: &[u8]) -> Res {
    let req = Request::builder()
        .method(Method::POST)
        .uri("/v1/captures")
        .header(header::AUTHORIZATION, auth)
        .header(header::CONTENT_TYPE, "image/png")
        .body(Body::from(png.to_vec()))
        .unwrap();
    t.send(req).await
}

async fn image(t: &TestApp, token: &str, path: &str) -> (StatusCode, String, Vec<u8>) {
    let req = Request::builder()
        .uri(path)
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .body(Body::empty())
        .unwrap();
    let res = t.app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let kind = res.headers()[header::CONTENT_TYPE]
        .to_str()
        .unwrap()
        .to_owned();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, kind, bytes.to_vec())
}

async fn project(t: &TestApp, user: &User) -> Uuid {
    let p = t.project(user, "ShopyLine").await;
    let r = t.put_design(p, &user.token, &common::example(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    p
}

fn home(p: Uuid) -> Value {
    json!({ "project_id": p, "screen_id": "home" })
}

#[tokio::test]
async fn a_capture_is_sent_with_a_single_use_ticket_then_read() {
    let t = TestApp::with(|c| c.public_url = Some("https://wm.test".into())).await;
    let a = t.user("Hadi").await;
    let p = project(&t, &a).await;

    let r = ask(&t, &a.token, home(p)).await;
    let s = &r["structuredContent"];
    assert_eq!(s["theme"], "light");
    assert_eq!(s["device"]["width"], 393);
    assert_eq!(s["upload"]["url"], "https://wm.test/v1/captures");
    let auth = s["upload"]["headers"]["Authorization"].as_str().unwrap();
    assert!(auth.starts_with("Bearer wmu_"));
    let command = s["command"].as_str().unwrap();
    assert!(command.contains(auth) && command.contains("--data-binary @capture.png"));

    // Une image refusée ne consomme pas le billet.
    let r = upload(&t, auth, b"pas une image").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(r.json["error"]["code"], "invalid_png");
    let r = upload(&t, auth, CAPTURE).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    assert_eq!(r.json["capture"]["width"], 786);
    assert_eq!(r.json["capture"]["design_revision"], 1);
    // Usage unique.
    let r = upload(&t, auth, CAPTURE).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);

    // Thème sombre à part ; un nouvel envoi remplace le précédent.
    for png in [CAPTURE, DARK] {
        let mut args = home(p);
        args["theme"] = json!("dark");
        let auth = ticket(&t, &a.token, args).await;
        assert_eq!(upload(&t, &auth, png).await.status, StatusCode::CREATED);
    }
    let list = format!("/v1/projects/{p}/captures");
    let r = t.get(&list, &a.token).await;
    let items = r.json["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    assert_eq!(items[0]["theme"], "dark");
    assert!(items[0].get("png").is_none());

    let (status, kind, bytes) = image(&t, &a.token, &format!("{list}/home/dark")).await;
    assert_eq!((status, kind.as_str()), (StatusCode::OK, "image/png"));
    let sent = wordmobile_server::png::clean(DARK).unwrap().bytes;
    assert!(bytes == sent, "l'image lue est la dernière envoyée");

    // Journal d'audit, puis retrait.
    let n: i64 =
        sqlx::query_scalar("SELECT count(*) FROM audit_log WHERE action = 'screen_capture.pushed'")
            .fetch_one(&t.db)
            .await
            .unwrap();
    assert_eq!(n, 3);
    let one = format!("{list}/home/light");
    let del = |uri: String, token: String| {
        let t = &t;
        async move {
            t.call(Method::DELETE, &uri, Some(&token), None)
                .await
                .status
        }
    };
    assert_eq!(
        del(one.clone(), a.token.clone()).await,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        del(one.clone(), a.token.clone()).await,
        StatusCode::NOT_FOUND
    );
    let r = t.get(&one, &a.token).await;
    assert_eq!(r.json["error"]["code"], "no_capture");
    t.cleanup().await;
}

#[tokio::test]
async fn tickets_stop_working_when_access_is_withdrawn() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = project(&t, &a).await;
    t.add_member(a.org, b.id, "editor").await;

    // Rôle retiré entre la demande et l'envoi.
    let auth = ticket(&t, &b.token, home(p)).await;
    sqlx::query("UPDATE memberships SET role = 'viewer' WHERE org_id = $1 AND user_id = $2")
        .bind(a.org)
        .bind(b.id)
        .execute(&t.db)
        .await
        .unwrap();
    assert_eq!(
        upload(&t, &auth, CAPTURE).await.status,
        StatusCode::FORBIDDEN
    );

    // Billet expiré.
    let auth = ticket(&t, &a.token, home(p)).await;
    sqlx::query(
        "UPDATE capture_tickets SET created_at = now() - interval '20 minutes',
                                    expires_at = now() - interval '1 second'",
    )
    .execute(&t.db)
    .await
    .unwrap();
    assert_eq!(
        upload(&t, &auth, CAPTURE).await.status,
        StatusCode::UNAUTHORIZED
    );

    // Jeton d'API révoqué.
    let auth = ticket(&t, &a.token, home(p)).await;
    sqlx::query("UPDATE api_tokens SET revoked_at = now() WHERE user_id = $1")
        .bind(a.id)
        .execute(&t.db)
        .await
        .unwrap();
    assert_eq!(
        upload(&t, &auth, CAPTURE).await.status,
        StatusCode::UNAUTHORIZED
    );

    // Un billet n'ouvre rien d'autre, et un jeton d'API n'est pas un billet.
    let r = t.get("/v1/me", auth.trim_start_matches("Bearer ")).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    let r = upload(&t, &format!("Bearer {}", b.token), CAPTURE).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM screen_captures")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(rows, 0);
    t.cleanup().await;
}

#[tokio::test]
async fn an_oauth_application_can_send_a_capture_until_logged_out() {
    // Claude Code connecté par OAuth : son jeton n'ouvre que /mcp, le billet
    // suffit pour l'envoi.
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let person = idp.token("hadi", |_| {});
    let me = t.get("/v1/orgs", &person).await;
    let org: Uuid = me.json[0]["id"].as_str().unwrap().parse().unwrap();
    let who = User {
        id: Uuid::nil(),
        org,
        token: person,
    };
    let p = project(&t, &who).await;
    let app = idp.token("hadi", |c| c["client_id"] = json!("claude-code"));

    let auth = ticket(&t, &app, home(p)).await;
    assert_eq!(upload(&t, &auth, CAPTURE).await.status, StatusCode::CREATED);
    let r = t.get(&format!("/v1/projects/{p}/captures"), &app).await;
    assert_eq!(r.json["error"]["code"], "mcp_only");

    // « Déconnecter partout » coupe aussi les billets en attente.
    let auth = ticket(&t, &app, home(p)).await;
    let r = t.post("/v1/me/logout-all", &who.token, Value::Null).await;
    assert!(r.status.is_success(), "{}", r.json);
    assert_eq!(
        upload(&t, &auth, CAPTURE).await.status,
        StatusCode::UNAUTHORIZED
    );
    t.cleanup().await;
}

#[tokio::test]
async fn roles_teams_and_arguments_are_checked() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = project(&t, &a).await;
    let auth = ticket(&t, &a.token, home(p)).await;
    assert_eq!(upload(&t, &auth, CAPTURE).await.status, StatusCode::CREATED);
    let list = format!("/v1/projects/{p}/captures");

    // Autre équipe : introuvable.
    assert!(refusal(&ask(&t, &b.token, home(p)).await).contains("introuvable"));
    assert_eq!(t.get(&list, &b.token).await.status, StatusCode::NOT_FOUND);
    let one = format!("{list}/home/light");
    assert_eq!(t.get(&one, &b.token).await.status, StatusCode::NOT_FOUND);

    // Lecteur : voit, mais n'envoie ni ne retire.
    t.add_member(a.org, b.id, "viewer").await;
    assert_eq!(image(&t, &b.token, &one).await.0, StatusCode::OK);
    assert!(refusal(&ask(&t, &b.token, home(p)).await).contains("ne permet pas"));
    let r = t.call(Method::DELETE, &one, Some(&b.token), None).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // Arguments.
    let r = ask(
        &t,
        &a.token,
        json!({ "project_id": p, "screen_id": "nope" }),
    )
    .await;
    assert!(refusal(&r).contains("Écrans du projet : home"));
    let mut args = home(p);
    args["theme"] = json!("blue");
    assert!(refusal(&ask(&t, &a.token, args).await).contains("light ou dark"));

    // Image trop lourde.
    let auth = ticket(&t, &a.token, home(p)).await;
    let r = upload(&t, &auth, &vec![0; 4 * 1024 * 1024 + 1]).await;
    assert_eq!(r.status, StatusCode::PAYLOAD_TOO_LARGE);
    t.cleanup().await;
}

#[tokio::test]
async fn quotas_hold() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let p = project(&t, &a).await;
    sqlx::query(
        "INSERT INTO screen_captures (project_id, screen_id, theme, png, width, height, design_revision)
         SELECT $1, 's' || n, 'light', '\\x00', 1, 1, 1 FROM generate_series(1, 40) n",
    )
    .bind(p)
    .execute(&t.db)
    .await
    .unwrap();
    let auth = ticket(&t, &a.token, home(p)).await;
    let r = upload(&t, &auth, CAPTURE).await;
    assert_eq!(r.json["error"]["code"], "quota_exceeded");
    // 19 autres billets, puis refus.
    for _ in 0..19 {
        ticket(&t, &a.token, home(p)).await;
    }
    assert!(refusal(&ask(&t, &a.token, home(p)).await).contains("en attente"));
    t.cleanup().await;
}

#[tokio::test]
async fn the_database_refuses_what_the_api_would_refuse() {
    // Deuxième barrière : la sécurité au niveau des lignes.
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = project(&t, &a).await;
    ticket(&t, &a.token, home(p)).await;
    t.add_member(a.org, b.id, "viewer").await;
    let as_b = || wordmobile_server::db::begin_as(&t.app_db, b.id);

    let mut tx = as_b().await.unwrap();
    let seen: i64 = sqlx::query_scalar("SELECT count(*) FROM capture_tickets")
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(seen, 0, "les billets des autres sont invisibles");
    let err = sqlx::query(
        "INSERT INTO screen_captures (project_id, screen_id, theme, png, width, height, design_revision, uploaded_by)
         VALUES ($1, 'home', 'light', '\\x00', 1, 1, 1, $2)",
    )
    .bind(p)
    .bind(b.id)
    .execute(&mut *tx)
    .await
    .unwrap_err();
    assert!(err.to_string().contains("row-level security"), "{err}");
    drop(tx);

    let mut tx = as_b().await.unwrap();
    let err = sqlx::query(
        "INSERT INTO capture_tickets (token_hash, user_id, project_id, screen_id, theme, design_revision, expires_at)
         VALUES (sha256('x'), $2, $1, 'home', 'light', 1, now() + interval '5 minutes')",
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
