//! Le lien permanent avec GitHub (docs/48), contre un faux GitHub.

mod common;

use std::sync::{Arc, Mutex};

use axum::extract::{Path, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use common::{Res, TestApp, TestIdp};
use serde_json::{json, Value};
use wordmobile_server::github::GitHubConfig;
use wordmobile_server::oidc::JwksSource;

const SECRET: &str = "0123456789abcdef0123456789abcdef01234567";

/// Ce que retient le faux GitHub : chaque renouvellement ne sert qu'une fois.
#[derive(Default)]
struct Hub {
    n: u32,
    challenge: String,
    access: String,
    refresh: String,
    down: bool,
    bad_app: bool,
    refreshes: u32,
}
type Shared = Arc<Mutex<Hub>>;

impl Hub {
    fn give(&mut self) -> Json<Value> {
        self.n += 1;
        self.access = format!("ghu_{}", self.n);
        self.refresh = format!("ghr_{}", self.n);
        Json(
            json!({ "access_token": self.access, "expires_in": 28800, "refresh_token": self.refresh,
                     "refresh_token_expires_in": 15897600, "scope": "", "token_type": "bearer" }),
        )
    }
}

async fn exchange(
    State(hub): State<Shared>,
    Json(b): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    use sha2::{Digest, Sha256};
    let mut h = hub.lock().unwrap();
    if h.down {
        return Err(StatusCode::BAD_GATEWAY);
    }
    if h.bad_app || b["client_secret"] != SECRET || b["client_id"] != "Iv23test" {
        return Ok(Json(json!({ "error": "incorrect_client_credentials" })));
    }
    if b["grant_type"] == "refresh_token" {
        if h.refresh.is_empty() || b["refresh_token"] != h.refresh {
            return Ok(Json(json!({ "error": "bad_refresh_token" })));
        }
        h.refreshes += 1;
        return Ok(h.give());
    }
    let proof = URL_SAFE_NO_PAD.encode(Sha256::digest(b["code_verifier"].as_str().unwrap_or("")));
    if b["code"] != "bon" || proof != h.challenge {
        return Ok(Json(json!({ "error": "bad_verification_code" })));
    }
    Ok(h.give())
}

async fn account(State(hub): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, StatusCode> {
    let want = format!("Bearer {}", hub.lock().unwrap().access);
    match headers.get("authorization") {
        Some(v) if *v == want => Ok(Json(json!({ "login": "ada-dev" }))),
        _ => Err(StatusCode::UNAUTHORIZED),
    }
}

async fn revoke(
    State(hub): State<Shared>,
    Path(id): Path<String>,
    headers: HeaderMap,
    Json(b): Json<Value>,
) -> StatusCode {
    let mut h = hub.lock().unwrap();
    let basic = headers["authorization"]
        .to_str()
        .unwrap()
        .starts_with("Basic ");
    if h.down || id != "Iv23test" || !basic || b["access_token"] != h.access {
        return StatusCode::UNPROCESSABLE_ENTITY;
    }
    h.access.clear();
    h.refresh.clear();
    StatusCode::NO_CONTENT
}

async fn hub() -> (Shared, String) {
    let hub = Shared::default();
    let app = Router::new()
        .route("/login/oauth/access_token", post(exchange))
        .route("/user", get(account))
        .route("/applications/{id}/grant", delete(revoke))
        .with_state(hub.clone());
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", l.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(l, app).await.unwrap() });
    (hub, url)
}

async fn app(idp: &TestIdp, url: &str) -> TestApp {
    let oidc = idp.config(JwksSource::Static(TestIdp::jwks(&[idp])));
    let url = url.to_owned();
    TestApp::with(move |c| {
        c.oidc = Some(oidc);
        c.github = Some(GitHubConfig {
            client_id: "Iv23test".into(),
            client_secret: SECRET.into(),
            slug: "wordmobile".into(),
            web_url: url.clone(),
            api_url: url,
        });
    })
    .await
}

/// Demande l'adresse de GitHub ; rend le `state` et retient la preuve PKCE.
async fn start(t: &TestApp, hub: &Shared, who: &str) -> String {
    let r = t.post("/v1/me/github/start", who, json!({})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    let url = r.json["url"].as_str().unwrap().to_owned();
    let part = |name: &str| {
        let (_, rest) = url.split_once(&format!("{name}=")).unwrap();
        rest.split('&').next().unwrap().to_owned()
    };
    assert!(
        url.contains("client_id=Iv23test") && url.contains("code_challenge_method=S256"),
        "{url}"
    );
    hub.lock().unwrap().challenge = part("code_challenge");
    part("state")
}
async fn finish(t: &TestApp, who: &str, code: &str, state: &str) -> Res {
    t.post(
        "/v1/me/github",
        who,
        json!({ "code": code, "state": state }),
    )
    .await
}
async fn token(t: &TestApp, who: &str, renew: bool) -> Res {
    t.post("/v1/me/github/token", who, json!({ "renew": renew }))
        .await
}
async fn expire(t: &TestApp) {
    sqlx::query("UPDATE github_links SET access_expires_at = now()")
        .execute(&t.db)
        .await
        .unwrap();
}

#[tokio::test]
async fn link_once_then_send_without_a_new_token_until_unlinked() {
    let idp = TestIdp::new("k1");
    let (hub, url) = hub().await;
    let t = app(&idp, &url).await;
    let (ada, bob) = (idp.token("ada", |_| {}), idp.token("bob", |_| {}));

    let r = t.get("/v1/me/github", &ada).await;
    assert_eq!(
        r.json,
        json!({ "available": true, "linked": null, "choose_url": format!("{url}/apps/wordmobile/installations/new") })
    );
    assert_eq!(
        token(&t, &ada, false).await.json["error"]["code"],
        "github_unlinked"
    );

    // Une demande d'Ada ne sert pas à Bob, et un mauvais code est refusé.
    let state = start(&t, &hub, &ada).await;
    for (who, code, st) in [
        (&bob, "bon", state.as_str()),
        (&ada, "faux", state.as_str()),
        (&ada, "bon", "AAAA"),
    ] {
        let r = finish(&t, who, code, st).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST);
        assert_eq!(r.json["error"]["code"], "github_refused");
    }
    let r = finish(&t, &ada, "bon", &state).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["linked"]["login"], "ada-dev");
    assert!(!r.json.to_string().contains("ghu_"), "{}", r.json);

    // Le jeton sert jusqu'à sa fin, puis se renouvelle, une seule fois même
    // demandé par plusieurs onglets ensemble.
    assert_eq!(token(&t, &ada, false).await.json["token"], "ghu_1");
    expire(&t).await;
    let (a, b, c) = tokio::join!(
        token(&t, &ada, false),
        token(&t, &ada, false),
        token(&t, &ada, false)
    );
    for r in [a, b, c] {
        assert_eq!(r.json["token"], "ghu_2", "{}", r.json);
    }
    assert_eq!(hub.lock().unwrap().refreshes, 1);

    // Rien de lisible dans la base, ni pour quelqu'un d'autre.
    let (access, refresh): (Vec<u8>, Vec<u8>) =
        sqlx::query_as("SELECT access_token, refresh_token FROM github_links")
            .fetch_one(&t.db)
            .await
            .unwrap();
    for sealed in [access, refresh] {
        assert!(
            !String::from_utf8_lossy(&sealed).contains("gh"),
            "jeton en clair"
        );
    }
    assert_eq!(
        t.get("/v1/me/github", &bob).await.json["linked"],
        Value::Null
    );
    assert_eq!(token(&t, &bob, false).await.status, StatusCode::CONFLICT);
    let bob_id: uuid::Uuid = t.get("/v1/me", &bob).await.json["id"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, bob_id)
        .await
        .unwrap();
    let seen: i64 = sqlx::query_scalar("SELECT count(*) FROM github_links")
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(seen, 0);
    drop(tx);

    // Défaire : ici et chez GitHub, avec une trace.
    let r = t
        .call(Method::DELETE, "/v1/me/github", Some(&ada), None)
        .await;
    assert_eq!(r.json, json!({ "revoked": true }));
    assert_eq!(hub.lock().unwrap().access, "");
    assert_eq!(
        t.get("/v1/me/github", &ada).await.json["linked"],
        Value::Null
    );
    let log = t.get("/v1/me/audit", &ada).await.json.to_string();
    assert!(
        log.contains("github.linked") && log.contains("github.unlinked"),
        "{log}"
    );
    assert!(!log.contains("ghu_"), "{log}");
    t.cleanup().await;
}

#[tokio::test]
async fn an_outage_keeps_the_link_and_a_withdrawn_access_ends_it() {
    let idp = TestIdp::new("k1");
    let (hub, url) = hub().await;
    let t = app(&idp, &url).await;
    let ada = idp.token("ada", |_| {});
    let state = start(&t, &hub, &ada).await;
    assert_eq!(finish(&t, &ada, "bon", &state).await.status, StatusCode::OK);

    // GitHub en panne, ou secret de l'application refusé : on garde le lien.
    expire(&t).await;
    hub.lock().unwrap().down = true;
    assert_eq!(
        token(&t, &ada, false).await.status,
        StatusCode::SERVICE_UNAVAILABLE
    );
    hub.lock().unwrap().down = false;
    hub.lock().unwrap().bad_app = true;
    assert_eq!(
        token(&t, &ada, false).await.status,
        StatusCode::SERVICE_UNAVAILABLE
    );
    hub.lock().unwrap().bad_app = false;
    assert_eq!(token(&t, &ada, false).await.json["token"], "ghu_2");

    // Accès retiré sur GitHub : l'éditeur le signale, le lien disparaît.
    hub.lock().unwrap().refresh.clear();
    assert_eq!(token(&t, &ada, false).await.json["token"], "ghu_2");
    assert_eq!(
        token(&t, &ada, true).await.json["error"]["code"],
        "github_unlinked"
    );
    assert_eq!(
        t.get("/v1/me/github", &ada).await.json["linked"],
        Value::Null
    );

    // Défaire pendant une panne : parti d'ici, et on le dit.
    let state = start(&t, &hub, &ada).await;
    assert_eq!(finish(&t, &ada, "bon", &state).await.status, StatusCode::OK);
    hub.lock().unwrap().down = true;
    let r = t
        .call(Method::DELETE, "/v1/me/github", Some(&ada), None)
        .await;
    assert_eq!(r.json, json!({ "revoked": false }));
    assert_eq!(
        t.get("/v1/me/github", &ada).await.json["linked"],
        Value::Null
    );
    t.cleanup().await;
}

#[tokio::test]
async fn scripts_and_connected_apps_get_no_github_access() {
    let idp = TestIdp::new("k1");
    let (_hub, url) = hub().await;
    let t = app(&idp, &url).await;
    let script = t.user("script").await.token;
    let claude = idp.token("ada", |c| c["client_id"] = "claude".into());
    for path in ["/v1/me/github/start", "/v1/me/github/token"] {
        for who in [&script, &claude] {
            assert_eq!(
                t.post(path, who, json!({})).await.status,
                StatusCode::FORBIDDEN
            );
        }
    }
    let r = t
        .call(Method::DELETE, "/v1/me/github", Some(&script), None)
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    t.cleanup().await;

    // Sans GitHub App : rien n'est proposé.
    let t = TestApp::with_idp(&idp).await;
    let ada = idp.token("ada", |_| {});
    let r = t.get("/v1/me/github", &ada).await;
    assert_eq!(
        r.json,
        json!({ "available": false, "linked": null, "choose_url": null })
    );
    let r = t.post("/v1/me/github/token", &ada, json!({})).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    t.cleanup().await;
}
