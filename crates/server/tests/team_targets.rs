//! Étape 21 : une équipe ajoute le guide d'une techno absente du catalogue,
//! et Claude Code le reçoit avec les écrans de ses projets.

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::{Res, TestApp, User};
use serde_json::{json, Value};
use uuid::Uuid;

/// Un guide complet pour une techno que le catalogue n'a pas.
fn guide(id: &str) -> Value {
    let mut p = serde_json::to_value(wordmobile_profiles::find("react-native").unwrap()).unwrap();
    p["id"] = json!(id);
    p["name"] = json!("NativeScript");
    p["elements"]["column"]["use"] = json!("StackLayout");
    p
}

async fn put(t: &TestApp, org: Uuid, token: &str, id: &str, body: Value) -> Res {
    let uri = format!("/v1/orgs/{org}/targets/{id}");
    t.call(Method::PUT, &uri, Some(token), Some(body)).await
}

async fn list(t: &TestApp, org: Uuid, token: &str) -> Res {
    t.get(&format!("/v1/orgs/{org}/targets"), token).await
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

async fn project(t: &TestApp, user: &User, target: &str) -> Uuid {
    let p = t.project(user, "Boutique").await;
    let mut design: Value = serde_json::from_str(&common::example()).unwrap();
    design["target"] = json!(target);
    let r = t
        .put_design(p, &user.token, &design.to_string(), None)
        .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    p
}

#[tokio::test]
async fn claude_code_receives_the_guide_added_by_the_team() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let p = project(&t, &a, "nativescript").await;
    let screen = json!({ "project_id": p, "screen_id": "home" });

    // Avant : la techno est nommée, sans guide.
    let r = call_tool(&t, &a.token, "get_screen", screen.clone()).await;
    assert_eq!(r["structuredContent"]["target"], Value::Null);

    let r = put(&t, a.org, &a.token, "nativescript", guide("nativescript")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["revision"], 1);

    // Après : le guide arrive avec l'écran, et le brief dit d'où il vient.
    let r = call_tool(&t, &a.token, "get_screen", screen).await;
    let s = &r["structuredContent"];
    assert_eq!(s["target"]["elements"]["column"]["use"], "StackLayout");
    assert!(s["available_targets"]
        .as_array()
        .unwrap()
        .contains(&json!("nativescript")));
    let brief = s["brief"].as_str().unwrap();
    assert!(brief.contains("Cible : NativeScript"));
    assert!(brief.contains("écrit par l'équipe du projet"));

    // Dans la liste des technos, et par son id, avec ou sans projet.
    let r = call_tool(&t, &a.token, "list_targets", json!({})).await;
    let targets = r["structuredContent"]["targets"].as_array().unwrap();
    let find = |id: &str| targets.iter().find(|x| x["id"] == id).unwrap();
    assert_eq!(find("flutter")["tested"], true);
    assert_eq!(find("swiftui")["tested"], false);
    assert_eq!(find("nativescript")["source"], "team");
    assert_eq!(find("nativescript")["org"]["id"], a.org.to_string());
    for args in [
        json!({ "target": "nativescript" }),
        json!({ "target": "nativescript", "project_id": p }),
    ] {
        let r = call_tool(&t, &a.token, "get_target_profile", args).await;
        assert_eq!(r["structuredContent"]["profile"]["name"], "NativeScript");
        assert_eq!(r["structuredContent"]["source"], "team");
    }

    // Le profil du vrai projet compte cette techno comme prise en charge.
    let mut real: Value = serde_json::from_str(include_str!(
        "../../../examples/projects/demo-react-native.project.json"
    ))
    .unwrap();
    real["target"] = json!("nativescript");
    let args = json!({ "project_id": p, "profile": real });
    let r = call_tool(&t, &a.token, "push_project_profile", args).await;
    assert_eq!(r["structuredContent"]["target_supported"], true);

    // Remplacé, puis retiré.
    let r = put(&t, a.org, &a.token, "nativescript", guide("nativescript")).await;
    assert_eq!(r.json["revision"], 2);
    let uri = format!("/v1/orgs/{}/targets/nativescript", a.org);
    let r = t.call(Method::DELETE, &uri, Some(&a.token), None).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    let r = t.call(Method::DELETE, &uri, Some(&a.token), None).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(list(&t, a.org, &a.token).await.json["items"], json!([]));
    let actions: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM audit_log WHERE action LIKE 'team_target.%' ORDER BY id",
    )
    .fetch_all(&t.db)
    .await
    .unwrap();
    assert_eq!(
        actions,
        [
            "team_target.saved",
            "team_target.saved",
            "team_target.deleted"
        ]
    );
    t.cleanup().await;
}

#[tokio::test]
async fn bad_guides_are_refused_with_the_reasons() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;

    let mut incomplete = guide("nativescript");
    incomplete["elements"]
        .as_object_mut()
        .unwrap()
        .remove("tabbar");
    incomplete["docs"] = json!(["http://exemple.test"]);
    let r = put(&t, a.org, &a.token, "nativescript", incomplete).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(r.json["error"]["code"], "invalid_target_profile");
    let message = r.json["error"]["message"].as_str().unwrap();
    assert!(message.contains("« tabbar » manque"), "{message}");
    assert!(message.contains("https://"), "{message}");

    // L'adresse et le profil doivent désigner la même techno.
    let r = put(&t, a.org, &a.token, "autre", guide("nativescript")).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);

    // Un id du catalogue ne se remplace pas.
    let r = put(&t, a.org, &a.token, "flutter", guide("flutter")).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "target_in_catalog");

    // Limite par équipe ; remplacer un guide reste possible.
    for i in 0..20 {
        let id = format!("techno-{i}");
        let r = put(&t, a.org, &a.token, &id, guide(&id)).await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    }
    let r = put(&t, a.org, &a.token, "techno-20", guide("techno-20")).await;
    assert_eq!(r.json["error"]["code"], "quota_exceeded");
    let r = put(&t, a.org, &a.token, "techno-3", guide("techno-3")).await;
    assert_eq!(r.status, StatusCode::OK);
    t.cleanup().await;
}

#[tokio::test]
async fn only_an_owner_writes_and_only_the_team_reads() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let c = t.user("Chloé").await;
    t.add_member(a.org, b.id, "editor").await;
    let r = put(&t, a.org, &a.token, "nativescript", guide("nativescript")).await;
    assert_eq!(r.status, StatusCode::OK);

    // Un éditeur lit, mais n'écrit pas.
    let r = list(&t, a.org, &b.token).await;
    assert_eq!(r.json["items"][0]["target"], "nativescript");
    let r = put(&t, a.org, &b.token, "nativescript", guide("nativescript")).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let uri = format!("/v1/orgs/{}/targets/nativescript", a.org);
    let r = t.call(Method::DELETE, &uri, Some(&b.token), None).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // Une autre équipe ne sait pas qu'il existe.
    assert_eq!(
        list(&t, a.org, &c.token).await.status,
        StatusCode::NOT_FOUND
    );
    let args = json!({ "target": "nativescript" });
    let r = call_tool(&t, &c.token, "get_target_profile", args.clone()).await;
    assert_eq!(r["isError"], true);

    // Deux de mes équipes ont le même id : il faut dire laquelle.
    let r = put(&t, b.org, &b.token, "nativescript", guide("nativescript")).await;
    assert_eq!(r.status, StatusCode::OK);
    let r = call_tool(&t, &b.token, "get_target_profile", args).await;
    assert!(r["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("project_id"));

    // Deuxième barrière : la base refuse seule, sans le code des routes.
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, b.id)
        .await
        .unwrap();
    let changed = sqlx::query("UPDATE team_targets SET revision = 9 WHERE org_id = $1")
        .bind(a.org)
        .execute(&mut *tx)
        .await
        .unwrap()
        .rows_affected();
    assert_eq!(changed, 0);
    let e = sqlx::query(
        "INSERT INTO team_targets (org_id, target, profile, updated_by) VALUES ($1, 'x-y', '{}', $2)",
    )
    .bind(a.org)
    .bind(b.id)
    .execute(&mut *tx)
    .await
    .unwrap_err();
    assert!(e.to_string().contains("row-level security"), "{e}");
    drop(tx);
    t.cleanup().await;
}
