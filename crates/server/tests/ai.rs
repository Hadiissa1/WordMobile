//! Étape 4 : demandes à l'IA, de bout en bout, avec un **faux serveur
//! Claude** local (aucun appel réel, aucune clé réelle).

mod common;

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::http::{HeaderMap, Method, StatusCode};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use common::{TestApp, User};
use serde_json::{json, Value};
use uuid::Uuid;
use wordmobile_server::ai::AiConfig;

/// Ce que le faux serveur répond, dans l'ordre (le dernier se répète).
#[derive(Clone)]
struct Script {
    replies: Arc<Mutex<VecDeque<(u16, Value)>>>,
    seen: Arc<Mutex<Vec<(HeaderMap, Value)>>>,
    delay: Duration,
}

impl Script {
    fn requests(&self) -> Vec<(HeaderMap, Value)> {
        self.seen.lock().unwrap().clone()
    }
}

fn text_reply(text: &str) -> (u16, Value) {
    (
        200,
        json!({
            "id": "msg_test",
            "type": "message",
            "role": "assistant",
            "model": "claude-opus-5-5",
            "stop_reason": "end_turn",
            "content": [{ "type": "thinking", "thinking": "" }, { "type": "text", "text": text }],
            "usage": { "input_tokens": 1200, "cache_read_input_tokens": 3000, "output_tokens": 400 }
        }),
    )
}

async fn fake_claude(replies: Vec<(u16, Value)>, delay: Duration) -> (String, Script) {
    let script = Script {
        replies: Arc::new(Mutex::new(replies.into())),
        seen: Arc::new(Mutex::new(Vec::new())),
        delay,
    };
    let s = script.clone();
    let app = axum::Router::new().route(
        "/v1/messages",
        axum::routing::post(move |headers: HeaderMap, body: axum::Json<Value>| {
            let s = s.clone();
            async move {
                s.seen.lock().unwrap().push((headers, body.0));
                tokio::time::sleep(s.delay).await;
                let (status, body) = {
                    let mut q = s.replies.lock().unwrap();
                    if q.len() > 1 {
                        q.pop_front().unwrap()
                    } else {
                        q.front().cloned().unwrap()
                    }
                };
                (StatusCode::from_u16(status).unwrap(), axum::Json(body))
            }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.ok() });
    (format!("http://{addr}"), script)
}

async fn app_with(url: &str, tune: impl FnOnce(&mut AiConfig)) -> TestApp {
    let mut ai = AiConfig::for_tests(url);
    tune(&mut ai);
    TestApp::with(move |c| c.ai = Some(ai)).await
}

/// Tokens + l'écran d'accueil de l'exemple ShopyLine.
fn context() -> Value {
    let mut d: Value = serde_json::from_str(&common::example()).unwrap();
    let first = d["screens"][0].clone();
    d["screens"] = json!([first]);
    d
}

const GOOD_RESTYLE: &str = r##"```json
{
  "element": {
    "id": "promo-cta", "type": "button", "label": "Voir les offres", "variant": "primary",
    "style": { "radius": "radius.pill", "bg": "color.mint" }
  },
  "tokens": { "color": { "mint": "#10B981" }, "radius": { "pill": 999 } },
  "changes": [{ "id": "promo-cta", "why": "Bouton arrondi vert menthe, plus visible" }]
}
```"##;

async fn ask(t: &TestApp, user: &User, project: Uuid, body: Value) -> common::Res {
    t.post(
        &format!("/v1/projects/{project}/ai/jobs"),
        &user.token,
        body,
    )
    .await
}

fn restyle_cta() -> Value {
    json!({ "kind": "restyle", "prompt": "Rends ce bouton plus visible", "design": context(), "element_id": "promo-cta" })
}

/// Attend la fin d'une demande.
async fn wait(t: &TestApp, user: &User, job: &str) -> Value {
    for _ in 0..300 {
        let r = t.get(&format!("/v1/ai/jobs/{job}"), &user.token).await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.json);
        if r.json["status"] == "done" || r.json["status"] == "failed" {
            return r.json;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    panic!("la demande {job} ne s'est pas terminée");
}

#[tokio::test]
async fn a_zone_restyle_goes_through_the_queue_and_comes_back_checked() {
    let (url, claude) = fake_claude(vec![text_reply(GOOD_RESTYLE)], Duration::ZERO).await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;

    let r = ask(&t, &u, p, restyle_cta()).await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
    assert_eq!(r.json["status"], "queued");
    assert_eq!(r.json["used_today"], 1);
    let job = r.json["id"].as_str().unwrap().to_owned();

    let done = wait(&t, &u, &job).await;
    assert_eq!(done["status"], "done", "{done}");
    let result = &done["result"];
    assert_eq!(result["screen_id"], "home");
    assert_eq!(result["element"]["variant"], "primary");
    assert_eq!(
        result["tokens"],
        json!({ "color": { "mint": "#10B981" }, "radius": { "pill": 999 } })
    );
    assert_eq!(result["changes"][0]["id"], "promo-cta");
    assert_eq!(done["usage"]["input_tokens"], 4200);
    assert_eq!(done["usage"]["output_tokens"], 400);

    // Ce que Claude a reçu : bons en-têtes, modèle, effort, repli, et la
    // demande placée comme donnée.
    let seen = claude.requests();
    assert_eq!(seen.len(), 1);
    let (h, body) = &seen[0];
    assert_eq!(h["x-api-key"], "sk-test");
    assert_eq!(h["anthropic-version"], "2026-10-21");
    assert_eq!(h["anthropic-beta"], "server-side-fallback-2026-07-01");
    assert_eq!(body["model"], "claude-opus-5-5");
    assert_eq!(body["output_config"]["effort"], "medium");
    assert_eq!(body["fallbacks"], "default");
    let msg = body["messages"][0]["content"].as_str().unwrap();
    assert!(msg.contains("<demande>\nRends ce bouton plus visible\n</demande>"));
    assert!(msg.contains("SEULEMENT l'élément \"promo-cta\""));

    // Quota du jour et journal d'audit (sans le texte de la demande).
    let usage = t.get("/v1/ai/usage", &u.token).await;
    assert_eq!(usage.json["enabled"], true);
    assert_eq!(usage.json["used_today"], 1);
    assert_eq!(usage.json["model"], "claude-opus-5-5");
    let log = t
        .get(&format!("/v1/orgs/{}/audit?limit=50", u.org), &u.token)
        .await;
    let entry = log
        .json
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["action"] == "ai.requested")
        .expect("entrée ai.requested");
    assert_eq!(entry["details"]["kind"], "restyle");
    assert!(!entry.to_string().contains("visible"));
    t.cleanup().await;
}

#[tokio::test]
async fn a_wrong_answer_gets_one_correction_round() {
    let bad = r#"{ "element": { "id": "promo-cta", "type": "button", "label": "Voir les offres", "style": { "bg": "color.inconnue" } } }"#;
    let (url, claude) = fake_claude(
        vec![text_reply(bad), text_reply(GOOD_RESTYLE)],
        Duration::ZERO,
    )
    .await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let job = ask(&t, &u, p, restyle_cta()).await.json["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let done = wait(&t, &u, &job).await;
    assert_eq!(done["status"], "done", "{done}");
    let seen = claude.requests();
    assert_eq!(seen.len(), 2);
    let fix = seen[1].1["messages"][0]["content"].as_str().unwrap();
    assert!(fix.contains("<reponse_refusee>"), "{fix}");
    assert!(fix.contains("unknown_token"), "{fix}");
    // Les jetons des deux tours sont comptés.
    assert_eq!(done["usage"]["output_tokens"], 800);
    t.cleanup().await;
}

#[tokio::test]
async fn two_wrong_answers_fail_with_the_problems() {
    let changed_text =
        r#"{ "element": { "id": "promo-cta", "type": "button", "label": "Autre texte" } }"#;
    let (url, _) = fake_claude(vec![text_reply(changed_text)], Duration::ZERO).await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let job = ask(&t, &u, p, restyle_cta()).await.json["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let done = wait(&t, &u, &job).await;
    assert_eq!(done["status"], "failed");
    assert_eq!(done["error"]["code"], "ai_invalid_output");
    assert!(done["error"]["message"]
        .as_str()
        .unwrap()
        .contains("design valide"));
    assert_eq!(done["error"]["issues"][0]["code"], "text_changed");
    assert!(done.get("result").is_none());
    t.cleanup().await;
}

#[tokio::test]
async fn a_new_screen_is_generated_with_a_free_id() {
    let screen = r##"{
      "screen": { "id": "home", "name": "Profil", "device": "iphone-15",
        "root": { "id": "page", "type": "column", "style": { "bg": "color.background", "height": "fill" }, "children": [
          { "id": "top", "type": "header", "title": "Mon profil", "back": true },
          { "id": "save", "type": "button", "label": "Enregistrer", "variant": "primary",
            "motion": { "press": { "effect": "pressScale", "timing": "motion.fast" } } }
        ]}},
      "tokens": {},
      "changes": [{ "id": "save", "why": "Action principale en bas, à portée du pouce" }]
    }"##;
    let (url, _) = fake_claude(vec![text_reply(screen)], Duration::ZERO).await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let body = json!({ "kind": "generate", "prompt": "Un écran de profil", "design": context(), "other_screen_ids": ["home-2"] });
    let r = ask(&t, &u, p, body).await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
    let done = wait(&t, &u, r.json["id"].as_str().unwrap()).await;
    assert_eq!(done["status"], "done", "{done}");
    // `home` et `home-2` sont pris : l'écran devient `home-3`.
    assert_eq!(done["result"]["screen"]["id"], "home-3");
    assert_eq!(done["result"]["tokens"], json!({}));
    t.cleanup().await;
}

#[tokio::test]
async fn claude_failures_are_reported_cleanly() {
    // Refus du modèle : pas de nouvel essai, message clair.
    let refusal = (
        200,
        json!({ "model": "claude-opus-5-5", "stop_reason": "refusal", "stop_details": { "category": "cyber" }, "content": [], "usage": { "input_tokens": 5, "output_tokens": 0 } }),
    );
    let (url, claude) = fake_claude(vec![refusal], Duration::ZERO).await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let job = ask(&t, &u, p, restyle_cta()).await.json["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let done = wait(&t, &u, &job).await;
    assert_eq!(done["error"]["code"], "ai_refused");
    assert_eq!(claude.requests().len(), 1);
    t.cleanup().await;

    // Surcharge passagère (529) puis succès : nouvel essai automatique.
    let overloaded = (
        529,
        json!({ "type": "error", "error": { "type": "overloaded_error", "message": "Overloaded" } }),
    );
    let (url, claude) =
        fake_claude(vec![overloaded, text_reply(GOOD_RESTYLE)], Duration::ZERO).await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let job = ask(&t, &u, p, restyle_cta()).await.json["id"]
        .as_str()
        .unwrap()
        .to_owned();
    assert_eq!(wait(&t, &u, &job).await["status"], "done");
    assert_eq!(claude.requests().len(), 2);
    t.cleanup().await;

    // Clé refusée : échec net, et la demande ne compte pas dans le quota.
    let unauthorized = (
        401,
        json!({ "type": "error", "error": { "type": "authentication_error", "message": "invalid x-api-key" } }),
    );
    let (url, claude) = fake_claude(vec![unauthorized], Duration::ZERO).await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let job = ask(&t, &u, p, restyle_cta()).await.json["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let done = wait(&t, &u, &job).await;
    assert_eq!(done["error"]["code"], "ai_misconfigured");
    assert_eq!(claude.requests().len(), 1);
    assert_eq!(t.get("/v1/ai/usage", &u.token).await.json["used_today"], 0);
    t.cleanup().await;
}

#[tokio::test]
async fn quotas_per_person_and_pending_requests() {
    let (url, _) = fake_claude(vec![text_reply(GOOD_RESTYLE)], Duration::ZERO).await;
    let t = app_with(&url, |c| c.daily_per_user = 2).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    for _ in 0..2 {
        let r = ask(&t, &u, p, restyle_cta()).await;
        assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
        wait(&t, &u, r.json["id"].as_str().unwrap()).await;
    }
    let r = ask(&t, &u, p, restyle_cta()).await;
    assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(r.json["error"]["code"], "ai_quota");
    assert!(r.headers.contains_key("retry-after"));
    t.cleanup().await;

    // Une demande lente en cours : la suivante attend son tour.
    let (url, _) = fake_claude(vec![text_reply(GOOD_RESTYLE)], Duration::from_millis(1500)).await;
    let t = app_with(&url, |c| c.max_pending = 1).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let first = ask(&t, &u, p, restyle_cta()).await;
    assert_eq!(first.status, StatusCode::ACCEPTED);
    let second = ask(&t, &u, p, restyle_cta()).await;
    assert_eq!(second.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(second.json["error"]["code"], "ai_busy");
    wait(&t, &u, first.json["id"].as_str().unwrap()).await;
    assert_eq!(
        ask(&t, &u, p, restyle_cta()).await.status,
        StatusCode::ACCEPTED
    );
    t.cleanup().await;
}

#[tokio::test]
async fn only_editors_ask_and_only_the_author_reads() {
    let (url, _) = fake_claude(vec![text_reply(GOOD_RESTYLE)], Duration::ZERO).await;
    let t = app_with(&url, |_| {}).await;
    let owner = t.user("owner").await;
    let viewer = t.user("viewer").await;
    let editor = t.user("editor").await;
    let stranger = t.user("stranger").await;
    let p = t.project(&owner, "ShopyLine").await;
    t.add_member(owner.org, viewer.id, "viewer").await;
    t.add_member(owner.org, editor.id, "editor").await;

    let r = ask(&t, &viewer, p, restyle_cta()).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.json);
    let r = ask(&t, &stranger, p, restyle_cta()).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.json);

    let r = ask(&t, &editor, p, restyle_cta()).await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
    let job = r.json["id"].as_str().unwrap().to_owned();
    wait(&t, &editor, &job).await;
    // Ni le propriétaire de l'équipe, ni un inconnu ne lisent la demande.
    for other in [&owner, &stranger] {
        let r = t.get(&format!("/v1/ai/jobs/{job}"), &other.token).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND);
    }
    t.cleanup().await;
}

#[tokio::test]
async fn bad_requests_are_refused_before_the_queue() {
    let (url, claude) = fake_claude(vec![text_reply(GOOD_RESTYLE)], Duration::ZERO).await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let mut two_screens: Value = serde_json::from_str(&common::example()).unwrap();
    two_screens["screens"][1] = two_screens["screens"][0].clone();
    two_screens["screens"][1]["id"] = json!("copy");
    let mut broken = context();
    broken["screens"][0]["root"]["style"]["bg"] = json!("color.nope");
    let cases = [
        (
            json!({ "kind": "paint", "prompt": "x", "design": context() }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "kind": "restyle", "prompt": "   ", "design": context() }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "kind": "restyle", "prompt": "a".repeat(2001), "design": context() }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "kind": "restyle", "prompt": "x\u{0007}", "design": context() }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "kind": "restyle", "prompt": "x", "design": context(), "element_id": "absent" }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "kind": "generate", "prompt": "x", "design": context(), "element_id": "promo-cta" }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "kind": "restyle", "prompt": "x", "design": two_screens }),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({ "kind": "restyle", "prompt": "x", "design": broken }),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            json!({ "kind": "restyle", "prompt": "x", "design": context(), "model": "autre" }),
            StatusCode::BAD_REQUEST,
        ),
    ];
    for (body, expected) in cases {
        let r = ask(&t, &u, p, body.clone()).await;
        assert_eq!(r.status, expected, "{body} -> {}", r.json);
    }
    assert!(claude.requests().is_empty());
    assert_eq!(t.get("/v1/ai/usage", &u.token).await.json["used_today"], 0);
    t.cleanup().await;
}

#[tokio::test]
async fn without_a_key_the_ai_is_off() {
    let t = TestApp::new().await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let r = ask(&t, &u, p, restyle_cta()).await;
    assert_eq!(r.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(r.json["error"]["code"], "ai_disabled");
    assert_eq!(
        t.get("/v1/ai/usage", &u.token).await.json,
        json!({ "enabled": false })
    );
    t.cleanup().await;
}

#[tokio::test]
async fn worker_functions_refuse_to_run_for_a_person() {
    let t = TestApp::new().await;
    let u = t.user("hadi").await;
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, u.id)
        .await
        .unwrap();
    let err = sqlx::query("SELECT * FROM wm_ai_claim(60, 2)")
        .execute(&mut *tx)
        .await
        .unwrap_err();
    assert!(err.to_string().contains("workers"), "{err}");
    drop(tx);
    // Et personne n'écrit directement dans la table.
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, u.id)
        .await
        .unwrap();
    let r = sqlx::query("INSERT INTO ai_jobs (project_id, org_id, user_id, kind, request) VALUES (gen_random_uuid(), $1, $2, 'restyle', '{}')")
        .bind(u.org)
        .bind(u.id)
        .execute(&mut *tx)
        .await;
    assert!(r.is_err());
    drop(tx);
    t.cleanup().await;
}

/// Étape « zone » : modifier un élément, ajouter à une place choisie.
#[tokio::test]
async fn edits_a_zone_then_inserts_at_a_place() {
    let edit = json!({ "element": { "id": "promo-cta", "type": "button", "label": "J'en profite" },
        "changes": [{ "id": "promo-cta", "why": "Texte plus direct" }] });
    let insert = json!({ "element": { "id": "promo-cta", "type": "table", "columns": ["Taille", "Stock"], "rows": [["M", "3"]] } });
    let (url, claude) = fake_claude(
        vec![
            text_reply(&edit.to_string()),
            text_reply(&insert.to_string()),
        ],
        Duration::ZERO,
    )
    .await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let root = context()["screens"][0]["root"].clone();
    let first = root["children"][0]["id"].clone();

    let body = json!({ "kind": "edit", "prompt": "Change le texte", "design": context(), "element_id": "promo-cta" });
    let r = ask(&t, &u, p, body).await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
    let done = wait(&t, &u, r.json["id"].as_str().unwrap()).await;
    assert_eq!(done["result"]["element"]["label"], "J'en profite", "{done}");

    let place = json!({ "parent_id": root["id"], "after_id": first, "width": 300, "height": 120 });
    let body = json!({ "kind": "insert", "prompt": "Un tableau des stocks", "design": context(), "place": place });
    let r = ask(&t, &u, p, body).await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
    let done = wait(&t, &u, r.json["id"].as_str().unwrap()).await;
    assert_eq!(done["result"]["element"]["id"], "promo-cta-2", "{done}");
    assert_eq!(done["result"]["place"], place);
    assert_eq!(claude.requests().len(), 2, "aucune correction demandée");

    // Zone ou place manquante, inconnue, ou de trop : refusées avant la file.
    for (kind, extra) in [
        ("edit", json!({})),
        ("edit", json!({ "element_id": "nope" })),
        ("insert", json!({})),
        ("insert", json!({ "place": { "parent_id": "nope" } })),
        (
            "insert",
            json!({ "place": { "parent_id": root["id"], "after_id": "promo-cta" } }),
        ),
        (
            "insert",
            json!({ "place": { "parent_id": root["id"], "width": 0 } }),
        ),
        ("restyle", json!({ "place": { "parent_id": root["id"] } })),
    ] {
        let mut body = json!({ "kind": kind, "prompt": "x", "design": context() });
        body.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        let r = ask(&t, &u, p, body).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{kind} {extra}");
    }
}

/// Étape 15 : les goûts de la personne accompagnent sa demande, et elle seule.
#[tokio::test]
async fn the_style_memory_reaches_the_ai_unless_turned_off() {
    let (url, claude) = fake_claude(vec![text_reply(GOOD_RESTYLE)], Duration::ZERO).await;
    let t = app_with(&url, |_| {}).await;
    let (ada, bob) = (t.user("ada").await, t.user("bob").await);
    t.add_member(ada.org, bob.id, "editor").await;
    let p = t.project(&ada, "Boutique").await;
    for _ in 0..2 {
        let r = t
            .call(
                Method::PUT,
                &format!("/v1/me/style/decisions/{}", Uuid::new_v4()),
                Some(&ada.token),
                Some(json!({ "review_id": Uuid::new_v4(), "lessons": [
                    { "family": "button", "trait": "radius-pill", "accepted": true },
                    { "family": "card", "trait": "shadow-strong", "accepted": false }
                ] })),
            )
            .await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    }

    let mut off = restyle_cta();
    off["style_memory"] = json!(false);
    for (user, body) in [(&ada, restyle_cta()), (&ada, off), (&bob, restyle_cta())] {
        let r = ask(&t, user, p, body).await;
        assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
        wait(&t, user, r.json["id"].as_str().unwrap()).await;
    }
    let seen = claude.requests();
    let message = |i: usize| seen[i].1["messages"][0]["content"].as_str().unwrap();
    assert!(message(0).contains("- aime : Boutons : coins en pilule"));
    assert!(message(0).contains("- évite : Cartes : ombre marquée"));
    assert!(!message(1).contains("<gouts>"), "mémoire coupée");
    assert!(
        !message(2).contains("<gouts>"),
        "les goûts d'Ada restent à Ada"
    );
    t.cleanup().await;
}

/// Étape 16 : une capture part à l'IA avec la demande, puis s'efface.
#[tokio::test]
async fn a_capture_is_recreated_then_forgotten() {
    const CAPTURE: &[u8] = include_bytes!("../../../demos/react-native/captures/accueil-clair.png");
    let screen = json!({ "screen": { "id": "home", "name": "Fil d'actualité", "device": "iphone-15",
        "root": { "id": "page", "type": "column", "children": [
            { "id": "top", "type": "header", "title": "Pour vous" }
        ] } },
        "changes": [{ "id": "top", "why": "Couleurs du projet à la place du bleu" }] });
    let (url, claude) = fake_claude(
        vec![
            text_reply(&json!({ "screen": {} }).to_string()),
            text_reply(&screen.to_string()),
            text_reply(r#"{ "not_a_screen": true }"#),
        ],
        Duration::ZERO,
    )
    .await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let encoded = BASE64.encode(CAPTURE);
    // Sans texte : la capture dit déjà tout.
    let recreate = json!({ "kind": "recreate", "design": context(), "image": encoded });

    let r = ask(&t, &u, p, recreate.clone()).await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
    let done = wait(&t, &u, r.json["id"].as_str().unwrap()).await;
    assert_eq!(done["result"]["screen"]["id"], "home-2", "{done}");
    let r = ask(&t, &u, p, recreate).await;
    let failed = wait(&t, &u, r.json["id"].as_str().unwrap()).await;
    assert_eq!(failed["error"]["code"], "ai_not_a_screen", "{failed}");

    // L'image accompagne aussi le tour de correction, avant le texte.
    let seen = claude.requests();
    assert_eq!(seen.len(), 3);
    for (_, body) in &seen {
        let content = &body["messages"][0]["content"];
        assert_eq!(content[0]["source"]["media_type"], "image/png");
        let sent = content[0]["source"]["data"].as_str().unwrap();
        assert!(BASE64.decode(sent).unwrap().starts_with(b"\x89PNG"));
        assert!(content[1]["text"]
            .as_str()
            .unwrap()
            .contains("L'image jointe"));
    }
    // Réussie ou non, une demande terminée ne garde pas l'image.
    let (jobs, kept): (i64, i64) = sqlx::query_as("SELECT count(*), count(image) FROM ai_jobs")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!((jobs, kept), (2, 0));

    // Refusées avant la file.
    let not_png = BASE64.encode(b"\xff\xd8\xff\xe0 JPEG");
    let heavy = "A".repeat(4 * 1024 * 1024 + 4);
    for (kind, image, expected) in [
        ("recreate", None, StatusCode::BAD_REQUEST),
        ("recreate", Some("pas du base64 !"), StatusCode::BAD_REQUEST),
        (
            "recreate",
            Some(not_png.as_str()),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            "recreate",
            Some(heavy.as_str()),
            StatusCode::PAYLOAD_TOO_LARGE,
        ),
        ("generate", Some(encoded.as_str()), StatusCode::BAD_REQUEST),
    ] {
        let mut body = json!({ "kind": kind, "prompt": "x", "design": context() });
        if let Some(image) = image {
            body["image"] = json!(image);
        }
        let r = ask(&t, &u, p, body).await;
        assert_eq!(r.status, expected, "{kind} {}", r.json);
    }
    assert_eq!(claude.requests().len(), 3);
    t.cleanup().await;
}

/// Personne ne lit ni ne change la capture d'un autre par les fonctions.
#[tokio::test]
async fn a_capture_belongs_to_its_request() {
    let t = TestApp::new().await;
    let (ada, bob) = (t.user("ada").await, t.user("bob").await);
    let p = t.project(&ada, "Boutique").await;
    let job: Uuid = sqlx::query_scalar(
        "INSERT INTO ai_jobs (project_id, org_id, user_id, kind, request)
         VALUES ($1, $2, $3, 'recreate', '{}') RETURNING id",
    )
    .bind(p)
    .bind(ada.org)
    .bind(ada.id)
    .fetch_one(&t.db)
    .await
    .unwrap();
    for (who, expected) in [(&bob, false), (&ada, true), (&ada, false)] {
        let mut tx = wordmobile_server::db::begin_as(&t.app_db, who.id)
            .await
            .unwrap();
        let done: bool = sqlx::query_scalar("SELECT wm_ai_attach_image($1, 'x')")
            .bind(job)
            .fetch_one(&mut *tx)
            .await
            .unwrap();
        assert_eq!(done, expected);
        tx.commit().await.unwrap();
    }
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, bob.id)
        .await
        .unwrap();
    let err = sqlx::query("SELECT wm_ai_image($1)")
        .bind(job)
        .execute(&mut *tx)
        .await
        .unwrap_err();
    assert!(err.to_string().contains("workers"), "{err}");
    drop(tx);
    // Une demande qui a trop attendu perd aussi son image.
    sqlx::query("UPDATE ai_jobs SET created_at = now() - interval '1 hour'")
        .execute(&t.db)
        .await
        .unwrap();
    sqlx::query("SELECT wm_ai_maintenance(600, 2, 7)")
        .execute(&t.app_db)
        .await
        .unwrap();
    let (status, kept): (String, bool) =
        sqlx::query_as("SELECT status, image IS NOT NULL FROM ai_jobs")
            .fetch_one(&t.db)
            .await
            .unwrap();
    assert_eq!((status.as_str(), kept), ("failed", false));
    t.cleanup().await;
}

/// Étape 17 : un prompt trouvé ailleurs part comme une description, à part de
/// la demande, sans ce qu'il cache.
#[tokio::test]
async fn an_imported_prompt_becomes_a_screen() {
    let screen = json!({ "screen": { "id": "home", "name": "Studio", "device": "iphone-15",
        "root": { "id": "page", "type": "column", "children": [
            { "id": "top", "type": "header", "title": "Nos séances" }
        ] } },
        "changes": [{ "id": "top", "why": "Adapté : le menu du site devient une barre de titre" },
                    { "why": "Ignoré : la vidéo de fond" }] });
    let (url, claude) = fake_claude(
        vec![
            text_reply(&json!({ "screen": {} }).to_string()),
            text_reply(&screen.to_string()),
            text_reply(r#"{ "not_a_design": true }"#),
        ],
        Duration::ZERO,
    )
    .await;
    let t = app_with(&url, |_| {}).await;
    let u = t.user("hadi").await;
    let p = t.project(&u, "ShopyLine").await;
    let import = json!({ "kind": "import", "design": context(),
        "imported": "Hero sombre\r\navec une vidéo\u{200B} de fond\u{0}" });

    let r = ask(&t, &u, p, import.clone()).await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
    let done = wait(&t, &u, r.json["id"].as_str().unwrap()).await;
    assert_eq!(done["result"]["screen"]["id"], "home-2", "{done}");
    assert_eq!(
        done["result"]["changes"][1]["why"],
        "Ignoré : la vidéo de fond"
    );
    let r = ask(&t, &u, p, import).await;
    let failed = wait(&t, &u, r.json["id"].as_str().unwrap()).await;
    assert_eq!(failed["error"]["code"], "ai_not_a_design", "{failed}");

    // Le tour de correction porte aussi le texte ; les consignes système, jamais.
    let seen = claude.requests();
    assert_eq!(seen.len(), 3);
    for (_, body) in &seen {
        let text = body["messages"][0]["content"].as_str().unwrap();
        assert!(text.contains(
            "<description_importee>\nHero sombre\navec une vidéo de fond\n</description_importee>"
        ));
        assert!(!body["system"].to_string().contains("Hero sombre"));
    }

    // Refusées avant la file.
    let long = "é".repeat(30_001);
    for (kind, imported) in [
        ("import", None),
        ("import", Some("\u{200B} \n")),
        ("import", Some(long.as_str())),
        ("generate", Some("Hero sombre")),
    ] {
        let mut body = json!({ "kind": kind, "prompt": "x", "design": context() });
        if let Some(text) = imported {
            body["imported"] = json!(text);
        }
        let r = ask(&t, &u, p, body).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{kind} {}", r.json);
    }
    assert_eq!(claude.requests().len(), 3);
    // La plus longue permise passe, écran compris.
    let body = json!({ "kind": "import", "design": context(), "imported": "é".repeat(30_000) });
    let r = ask(&t, &u, p, body).await;
    assert_eq!(r.status, StatusCode::ACCEPTED, "{}", r.json);
    t.cleanup().await;
}
