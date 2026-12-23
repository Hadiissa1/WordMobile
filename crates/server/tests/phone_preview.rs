//! Étape 11 : l'éditeur ouvre un aperçu, le téléphone le lit avec le secret
//! du QR code, sans compte.

mod common;

use axum::http::{Method, StatusCode};
use common::{Res, TestApp, TestIdp, User};
use serde_json::{json, Value};
use uuid::Uuid;

fn shown(screen: &str) -> Value {
    let document: Value = serde_json::from_str(&common::example()).unwrap();
    json!({ "document": document, "screen_id": screen, "theme": "light" })
}

fn base(p: Uuid) -> String {
    format!("/v1/projects/{p}/phone-preview")
}

/// Ouvre un aperçu : son adresse et son secret.
async fn open(t: &TestApp, token: &str, p: Uuid) -> (String, String) {
    let r = t.post(&base(p), token, shown("home")).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    let id = r.json["preview"]["id"].as_str().unwrap();
    let secret = r.json["secret"].as_str().unwrap().to_owned();
    assert!(secret.starts_with("wmp_"));
    (format!("{}/{id}", base(p)), secret)
}

async fn put(t: &TestApp, token: &str, one: &str, body: Value) -> Res {
    t.call(Method::PUT, one, Some(token), Some(body)).await
}

async fn watch(t: &TestApp, secret: &str) -> Res {
    t.get("/v1/phone-preview", secret).await
}

fn assert_ended(r: &Res, status: StatusCode) {
    assert_eq!(r.status, status, "{}", r.json);
    assert_eq!(r.json["error"]["code"], "preview_ended");
}

#[tokio::test]
async fn the_phone_follows_the_design_being_edited() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = t.project(&a, "ShopyLine").await;
    let (one, secret) = open(&t, &a.token, p).await;
    assert_eq!(t.get(&one, &a.token).await.json["watching"], false);

    let r = watch(&t, &secret).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(
        (&r.json["revision"], &r.json["screen_id"]),
        (&json!(1), &json!("home"))
    );
    assert_eq!(r.json["document"], shown("home")["document"]);
    assert_eq!(t.get(&one, &a.token).await.json["watching"], true);

    // Rien de nouveau : le document n'est pas renvoyé.
    let known = "/v1/phone-preview?known=1";
    let r = t.get(known, &secret).await;
    assert_eq!(r.status, StatusCode::OK);
    assert!(r.json.get("document").is_none());

    // Un changement pas encore enregistré ; les notes de travail restent ici.
    let mut next = shown("login");
    next["theme"] = json!("dark");
    let root = &mut next["document"]["screens"][1]["root"];
    root["notes"] = json!([{ "text": "secret d'équipe" }]);
    root["children"][0]["notes"] = json!([{ "text": "secret d'équipe" }]);
    let r = put(&t, &a.token, &one, next).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["revision"], 2);
    let r = t.get(known, &secret).await;
    assert_eq!(
        (&r.json["screen_id"], &r.json["theme"]),
        (&json!("login"), &json!("dark"))
    );
    assert_eq!(r.json["document"], shown("home")["document"]);

    // Le design du projet n'a pas bougé.
    let r = t.get(&format!("/v1/projects/{p}/design"), &a.token).await;
    assert_eq!(r.json["error"]["code"], "no_design");

    // Un envoi refusé laisse le téléphone sur la dernière version juste.
    let mut bad = shown("home");
    bad["document"]["screens"][0]["root"]["type"] = json!("nope");
    let r = put(&t, &a.token, &one, bad).await;
    assert_eq!(r.json["error"]["code"], "invalid_design");
    for (key, value) in [("screen_id", "nope"), ("theme", "blue")] {
        let mut bad = shown("home");
        bad[key] = json!(value);
        let r = put(&t, &a.token, &one, bad).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST);
    }
    assert_eq!(watch(&t, &secret).await.json["revision"], 2);

    // Arrêté : le lien ne donne plus rien, et l'éditeur le sait.
    let r = t.call(Method::DELETE, &one, Some(&a.token), None).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert_ended(&watch(&t, &secret).await, StatusCode::UNAUTHORIZED);
    assert_ended(
        &put(&t, &a.token, &one, shown("home")).await,
        StatusCode::NOT_FOUND,
    );
    let actions: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM audit_log WHERE action LIKE 'phone_preview.%' ORDER BY id",
    )
    .fetch_all(&t.db)
    .await
    .unwrap();
    assert_eq!(actions, ["phone_preview.opened", "phone_preview.stopped"]);
    t.cleanup().await;
}

#[tokio::test]
async fn a_link_is_short_lived_and_replaced_by_the_next_one() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let p = t.project(&a, "P").await;
    let (old, first) = open(&t, &a.token, p).await;
    let (one, second) = open(&t, &a.token, p).await;
    assert_ended(&watch(&t, &first).await, StatusCode::UNAUTHORIZED);
    assert_ended(&t.get(&old, &a.token).await, StatusCode::NOT_FOUND);
    assert_eq!(watch(&t, &second).await.status, StatusCode::OK);

    sqlx::query(
        "UPDATE phone_previews SET created_at = now() - interval '3 hours',
                expires_at = now() - interval '1 hour'",
    )
    .execute(&t.db)
    .await
    .unwrap();
    assert_ended(&watch(&t, &second).await, StatusCode::UNAUTHORIZED);
    assert_ended(
        &put(&t, &a.token, &one, shown("home")).await,
        StatusCode::NOT_FOUND,
    );

    // Le brouillon expiré est effacé dès que quelqu'un ouvre un aperçu.
    let b = t.user("B").await;
    let q = t.project(&b, "Q").await;
    open(&t, &b.token, q).await;
    let left: Vec<Uuid> = sqlx::query_scalar("SELECT project_id FROM phone_previews")
        .fetch_all(&t.db)
        .await
        .unwrap();
    assert_eq!(left, [q]);
    t.cleanup().await;
}

#[tokio::test]
async fn only_an_editor_opens_a_preview_and_the_secret_opens_nothing_else() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = t.project(&a, "P").await;
    let (one, secret) = open(&t, &a.token, p).await;

    // Autre équipe : introuvable. Lecteur : ne partage pas hors de l'équipe.
    let r = t.post(&base(p), &b.token, shown("home")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    t.add_member(a.org, b.id, "viewer").await;
    let r = t.post(&base(p), &b.token, shown("home")).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    // Éditeur : son aperçu à lui, pas celui d'un autre.
    sqlx::query("UPDATE memberships SET role = 'editor' WHERE user_id = $1 AND org_id = $2")
        .bind(b.id)
        .bind(a.org)
        .execute(&t.db)
        .await
        .unwrap();
    assert_ended(&t.get(&one, &b.token).await, StatusCode::NOT_FOUND);
    assert_ended(
        &put(&t, &b.token, &one, shown("home")).await,
        StatusCode::NOT_FOUND,
    );
    let (_, theirs) = open(&t, &b.token, p).await;
    assert_eq!(watch(&t, &secret).await.status, StatusCode::OK);

    // Le secret ne sert qu'à lire l'aperçu, et rien d'autre ne le lit.
    for uri in ["/v1/me", one.as_str()] {
        assert_eq!(t.get(uri, &secret).await.status, StatusCode::UNAUTHORIZED);
    }
    assert_ended(&watch(&t, &a.token).await, StatusCode::UNAUTHORIZED);
    let r = t.call(Method::GET, "/v1/phone-preview", None, None).await;
    assert_ended(&r, StatusCode::UNAUTHORIZED);

    // Retirée de l'équipe : le lien de cette personne s'arrête.
    sqlx::query("DELETE FROM memberships WHERE user_id = $1 AND org_id = $2")
        .bind(b.id)
        .bind(a.org)
        .execute(&t.db)
        .await
        .unwrap();
    assert_ended(&watch(&t, &theirs).await, StatusCode::UNAUTHORIZED);
    // Jeton d'API révoqué : pareil.
    sqlx::query("UPDATE api_tokens SET revoked_at = now() WHERE user_id = $1")
        .bind(a.id)
        .execute(&t.db)
        .await
        .unwrap();
    assert_ended(&watch(&t, &secret).await, StatusCode::UNAUTHORIZED);
    t.cleanup().await;
}

#[tokio::test]
async fn logging_out_everywhere_stops_the_link() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let token = idp.token("hadi", |_| {});
    let me = t.get("/v1/orgs", &token).await;
    let who = User {
        id: Uuid::nil(),
        org: me.json[0]["id"].as_str().unwrap().parse().unwrap(),
        token,
    };
    let p = t.project(&who, "P").await;
    let (_, secret) = open(&t, &who.token, p).await;
    assert_eq!(watch(&t, &secret).await.status, StatusCode::OK);
    let r = t.post("/v1/me/logout-all", &who.token, Value::Null).await;
    assert!(r.status.is_success(), "{}", r.json);
    assert_ended(&watch(&t, &secret).await, StatusCode::UNAUTHORIZED);
    t.cleanup().await;
}
