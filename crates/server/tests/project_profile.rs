//! Étape 6 : le profil du vrai projet, envoyé par Claude Code (MCP) ou par
//! l'API, puis cité dans le brief de get_screen.

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::{Res, TestApp};
use serde_json::{json, Value};
use uuid::Uuid;

const PROFILE: &str = include_str!("../../../examples/projects/demo-react-native.project.json");

fn profile() -> Value {
    serde_json::from_str(PROFILE).unwrap()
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

fn text(result: &Value) -> &str {
    result["content"][0]["text"].as_str().unwrap()
}

async fn project_with_design(t: &TestApp, user: &common::User) -> Uuid {
    let p = t.project(user, "ShopyLine").await;
    let r = t.put_design(p, &user.token, &common::example(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    p
}

async fn put_profile(t: &TestApp, p: Uuid, token: &str, body: Value) -> Res {
    t.call(
        Method::PUT,
        &format!("/v1/projects/{p}/project-profile"),
        Some(token),
        Some(body),
    )
    .await
}

#[tokio::test]
async fn claude_code_pushes_the_project_profile_and_get_screen_uses_it() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project_with_design(&t, &a).await;

    // Rien d'envoyé : get_project_profile le dit, get_screen n'a pas de profil.
    let r = call_tool(
        &t,
        &a.token,
        "get_project_profile",
        json!({ "project_id": p }),
    )
    .await;
    assert_eq!(r["isError"], false);
    assert_eq!(r["structuredContent"]["project_profile"], Value::Null);
    let r = t
        .get(&format!("/v1/projects/{p}/project-profile"), &a.token)
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(r.json["error"]["code"], "no_project_profile");

    // Envoi par MCP.
    let r = call_tool(
        &t,
        &a.token,
        "push_project_profile",
        json!({ "project_id": p, "profile": profile() }),
    )
    .await;
    assert_eq!(r["isError"], false, "{r}");
    let s = &r["structuredContent"];
    assert_eq!(s["revision"], 1);
    assert_eq!(s["target"], "react-native");
    assert_eq!(s["target_supported"], true);
    assert_eq!(s["components"], 4);

    // Le même envoi remplace le précédent (révision 2), sans doublon.
    let r = call_tool(
        &t,
        &a.token,
        "push_project_profile",
        json!({ "project_id": p, "profile": profile() }),
    )
    .await;
    assert_eq!(r["structuredContent"]["revision"], 2);
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM project_profiles")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(rows, 1);

    // get_screen sans cible : la cible du projet est prise, et le brief cite
    // les composants maison.
    let r = call_tool(
        &t,
        &a.token,
        "get_screen",
        json!({ "project_id": p, "screen_id": "home" }),
    )
    .await;
    let s = &r["structuredContent"];
    assert_eq!(s["target"]["id"], "react-native");
    assert_eq!(s["project_profile"]["revision"], 2);
    assert_eq!(
        s["project_profile"]["profile"]["name"],
        "WordMobile demo RN"
    );
    let brief = s["brief"].as_str().unwrap();
    assert!(brief.contains("## Le vrai projet"), "{brief}");
    assert!(brief.contains("`ProductCard` dans `src/components/ProductCard.tsx`"));
    // Les tokens de la démo sont ceux du design : aucun écart signalé.
    assert!(!brief.contains("Tokens qui diffèrent"), "{brief}");

    // Lecture par l'API, pour l'éditeur.
    let r = t
        .get(&format!("/v1/projects/{p}/project-profile"), &a.token)
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["revision"], 2);
    assert_eq!(r.json["target_supported"], true);
    assert_eq!(r.json["profile"]["components"][1]["name"], "TabBar");

    // Chaque envoi est au journal d'audit, avec son origine.
    let actions: Vec<(String, Value)> = sqlx::query_as(
        "SELECT action, details FROM audit_log WHERE action LIKE 'project_profile.%' ORDER BY id",
    )
    .fetch_all(&t.db)
    .await
    .unwrap();
    assert_eq!(actions.len(), 2);
    assert_eq!(actions[0].0, "project_profile.pushed");
    assert_eq!(actions[0].1["via"], "mcp");
    assert_eq!(actions[1].1["revision"], 2);

    // Retrait par l'API.
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/projects/{p}/project-profile"),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    let r = call_tool(
        &t,
        &a.token,
        "get_project_profile",
        json!({ "project_id": p }),
    )
    .await;
    assert_eq!(r["structuredContent"]["project_profile"], Value::Null);
    t.cleanup().await;
}

#[tokio::test]
async fn invalid_profiles_are_refused_with_their_problems() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project_with_design(&t, &a).await;

    let mut bad = profile();
    bad["theme"]["files"] = json!(["../../etc/passwd"]);
    bad["components"][0]["element"] = json!("carousel");
    bad["theme"]["tokens"]["color"]["primary"] = json!("orange");
    let r = call_tool(
        &t,
        &a.token,
        "push_project_profile",
        json!({ "project_id": p, "profile": bad }),
    )
    .await;
    assert_eq!(r["isError"], true);
    let msg = text(&r);
    assert!(msg.contains("profil de projet refusé"), "{msg}");
    assert!(msg.contains("theme.files[0]"), "{msg}");
    assert!(msg.contains("components[0].element"), "{msg}");
    assert!(msg.contains("theme.tokens.color.primary"), "{msg}");

    // Champ inconnu (le profil n'est jamais exécuté, mais on refuse tout
    // ce qu'on ne connaît pas).
    let mut extra = profile();
    extra["run"] = json!("rm -rf /");
    let r = put_profile(&t, p, &a.token, extra).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(r.json["error"]["code"], "invalid_project_profile");

    // Argument manquant ou mal formé.
    let r = call_tool(
        &t,
        &a.token,
        "push_project_profile",
        json!({ "project_id": p }),
    )
    .await;
    assert_eq!(r["isError"], true);
    assert!(text(&r).contains("profile : objet attendu"));

    // Rien n'a été enregistré.
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM project_profiles")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(rows, 0);
    t.cleanup().await;
}

#[tokio::test]
async fn roles_and_teams_are_respected() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = project_with_design(&t, &a).await;

    // Une autre équipe ne voit pas le projet.
    let r = call_tool(
        &t,
        &b.token,
        "push_project_profile",
        json!({ "project_id": p, "profile": profile() }),
    )
    .await;
    assert_eq!(r["isError"], true);
    assert!(text(&r).contains("introuvable"));

    // Un lecteur lit mais n'envoie pas.
    t.add_member(a.org, b.id, "viewer").await;
    let r = call_tool(
        &t,
        &b.token,
        "push_project_profile",
        json!({ "project_id": p, "profile": profile() }),
    )
    .await;
    assert_eq!(r["isError"], true);
    assert!(text(&r).contains("ne permet pas"));
    let r = put_profile(&t, p, &b.token, profile()).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // L'éditeur envoie, le lecteur lit.
    let r = put_profile(&t, p, &a.token, profile()).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    let r = t
        .get(&format!("/v1/projects/{p}/project-profile"), &b.token)
        .await;
    assert_eq!(r.status, StatusCode::OK);
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/projects/{p}/project-profile"),
            Some(&b.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    t.cleanup().await;
}

#[tokio::test]
async fn an_unsupported_techno_is_kept_and_said() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project_with_design(&t, &a).await;
    let mut other = profile();
    other["target"] = json!("nativescript");
    let r = call_tool(
        &t,
        &a.token,
        "push_project_profile",
        json!({ "project_id": p, "profile": other }),
    )
    .await;
    assert_eq!(r["isError"], false);
    assert_eq!(r["structuredContent"]["target_supported"], false);
    assert!(r["structuredContent"]["notes"]
        .as_str()
        .unwrap()
        .contains("pas encore de profil de cible"));
    // get_screen ne choisit pas de profil de cible inconnu.
    let r = call_tool(
        &t,
        &a.token,
        "get_screen",
        json!({ "project_id": p, "screen_id": "home" }),
    )
    .await;
    assert_eq!(r["structuredContent"]["target"], Value::Null);
    assert_eq!(
        r["structuredContent"]["project_profile"]["target"],
        "nativescript"
    );
    t.cleanup().await;
}

#[tokio::test]
async fn the_database_refuses_writes_from_a_viewer_even_without_the_api() {
    // Deuxième barrière : la sécurité au niveau des lignes.
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = project_with_design(&t, &a).await;
    t.add_member(a.org, b.id, "viewer").await;
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, b.id)
        .await
        .unwrap();
    let err = sqlx::query(
        "INSERT INTO project_profiles (project_id, target, profile, updated_by)
         VALUES ($1, 'flutter', '{}'::jsonb, $2)",
    )
    .bind(p)
    .bind(b.id)
    .execute(&mut *tx)
    .await
    .unwrap_err();
    assert!(err.to_string().contains("row-level security"), "{err}");
    t.cleanup().await;
}
