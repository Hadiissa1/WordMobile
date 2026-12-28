//! F3 : connexion OIDC, invitations, membres et équipes.

mod common;

use axum::http::{Method, StatusCode};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use common::{TestApp, TestIdp, AUDIENCE, ISSUER};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use uuid::Uuid;
use wordmobile_server::oidc::JwksSource;

// ---------- Connexion OIDC ----------

#[tokio::test]
async fn first_oidc_login_creates_the_account_and_a_personal_team() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let tok = idp.token("alice", |_| {});

    let r = t.get("/v1/me", &tok).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["display_name"], "Personne alice");
    assert_eq!(r.json["email"], "alice@example.com");
    assert_eq!(r.json["auth"], "oidc");
    let id = r.json["id"].as_str().unwrap().to_owned();

    // Deuxième requête : même compte, pas de doublon.
    let r = t.get("/v1/me", &idp.token("alice", |_| {})).await;
    assert_eq!(r.json["id"], id.as_str());
    let orgs = t.get("/v1/orgs", &tok).await;
    assert_eq!(orgs.json.as_array().unwrap().len(), 1);
    assert_eq!(orgs.json[0]["role"], "owner");
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM users")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(n, 1);
    // Le compte stocke l'émetteur et le sujet, jamais de mot de passe.
    let (iss, sub): (String, String) = sqlx::query_as("SELECT idp_issuer, idp_subject FROM users")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!((iss.as_str(), sub.as_str()), (ISSUER, "alice"));

    // Il peut créer un jeton d'API pour Claude Code.
    let r = t
        .post("/v1/tokens", &tok, json!({ "name": "claude" }))
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    let api = r.json["token"].as_str().unwrap().to_owned();
    let r = t.get("/v1/me", &api).await;
    assert_eq!(r.json["id"], id.as_str());
    assert_eq!(r.json["auth"], "api_token");
    t.cleanup().await;
}

#[tokio::test]
async fn concurrent_first_logins_create_a_single_account() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let futs = (0..8).map(|_| {
        let tok = idp.token("bob", |_| {});
        let t = &t;
        async move { t.get("/v1/me", &tok).await.status }
    });
    for s in futures::future::join_all(futs).await {
        assert_eq!(s, StatusCode::OK);
    }
    let (users, orgs): (i64, i64) =
        sqlx::query_as("SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM organizations)")
            .fetch_one(&t.db)
            .await
            .unwrap();
    assert_eq!((users, orgs), (1, 1));
    t.cleanup().await;
}

fn forge(header: Value, claims: Value, sig: &str) -> String {
    format!(
        "{}.{}.{}",
        URL_SAFE_NO_PAD.encode(header.to_string()),
        URL_SAFE_NO_PAD.encode(claims.to_string()),
        sig
    )
}

#[tokio::test]
async fn bad_oidc_tokens_are_refused() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let now = chrono::Utc::now().timestamp();
    let impostor = TestIdp::new("k1"); // même kid, autre clé
    let stranger = TestIdp::new("k2"); // clé inconnue

    let mut bad: Vec<(&str, String)> = vec![
        ("expiré", idp.token("a", |c| c["exp"] = json!(now - 120))),
        (
            "pas encore valide",
            idp.token("a", |c| c["nbf"] = json!(now + 600)),
        ),
        (
            "mauvais émetteur",
            idp.token("a", |c| c["iss"] = json!("https://evil.test")),
        ),
        (
            "mauvais public",
            idp.token("a", |c| c["aud"] = json!("autre")),
        ),
        (
            "sans sujet",
            idp.token("a", |c| {
                c.as_object_mut().unwrap().remove("sub");
            }),
        ),
        ("sujet vide", idp.token("", |_| {})),
        (
            "sans expiration",
            idp.token("a", |c| {
                c.as_object_mut().unwrap().remove("exp");
            }),
        ),
        ("signé par une autre clé", impostor.token("a", |_| {})),
        ("clé inconnue", stranger.token("a", |_| {})),
        ("n'importe quoi", "a.b.c".into()),
        (
            "trop long",
            format!("{}.{}.{}", "a".repeat(5000), "b".repeat(5000), "c"),
        ),
    ];
    // Signature retirée, algorithme « none », secret partagé HS256.
    let good = idp.token("a", |_| {});
    let parts: Vec<&str> = good.split('.').collect();
    bad.push(("sans signature", format!("{}.{}.", parts[0], parts[1])));
    let claims = json!({ "iss": ISSUER, "aud": AUDIENCE, "sub": "a", "exp": now + 600 });
    bad.push((
        "alg none",
        forge(json!({ "alg": "none", "kid": "k1" }), claims.clone(), ""),
    ));
    let hs = jsonwebtoken::encode(
        &jsonwebtoken::Header {
            kid: Some("k1".into()),
            ..jsonwebtoken::Header::new(jsonwebtoken::Algorithm::HS256)
        },
        &claims,
        &jsonwebtoken::EncodingKey::from_secret(idp.jwk["x"].as_str().unwrap().as_bytes()),
    )
    .unwrap();
    bad.push(("HS256 avec la clé publique comme secret", hs));
    // Jeton valide d'un autre algorithme que celui de la clé.
    bad.push((
        "algorithme changé",
        forge(
            json!({ "alg": "RS256", "kid": "k1" }),
            claims.clone(),
            parts[2],
        ),
    ));

    for (why, tok) in bad {
        let r = t.get("/v1/me", &tok).await;
        assert_eq!(r.status, StatusCode::UNAUTHORIZED, "{why}");
        assert_eq!(r.json["error"]["code"], "unauthorized", "{why}");
    }
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM users")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(n, 0, "aucun compte créé par un jeton refusé");
    // Le bon jeton passe toujours.
    assert_eq!(t.get("/v1/me", &good).await.status, StatusCode::OK);
    t.cleanup().await;
}

#[tokio::test]
async fn without_oidc_settings_only_api_tokens_work() {
    let idp = TestIdp::new("k1");
    let t = TestApp::new().await;
    let r = t.get("/v1/me", &idp.token("a", |_| {})).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    t.cleanup().await;
}

#[tokio::test]
async fn unverified_emails_are_not_trusted() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let tok = idp.token("a", |c| c["email_verified"] = json!(false));
    let r = t.get("/v1/me", &tok).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.json["email"], Value::Null);
    // Le nom vient de `name`, nettoyé.
    let tok = idp.token("b", |c| c["name"] = json!("  Zoé\u{0007}  "));
    assert_eq!(t.get("/v1/me", &tok).await.json["display_name"], "Zoé");
    t.cleanup().await;
}

#[tokio::test]
async fn disabled_accounts_and_logout_all() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let now = chrono::Utc::now().timestamp();
    let old = idp.token("a", |c| c["iat"] = json!(now - 10));
    assert_eq!(t.get("/v1/me", &old).await.status, StatusCode::OK);

    // Déconnecter partout : les jetons déjà émis ne passent plus.
    let r = t
        .call(Method::POST, "/v1/me/logout-all", Some(&old), None)
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert_eq!(t.get("/v1/me", &old).await.status, StatusCode::UNAUTHORIZED);
    let fresh = idp.token("a", |c| c["iat"] = json!(now + 2));
    assert_eq!(t.get("/v1/me", &fresh).await.status, StatusCode::OK);
    let no_iat = idp.token("a", |c| {
        c.as_object_mut().unwrap().remove("iat");
    });
    assert_eq!(
        t.get("/v1/me", &no_iat).await.status,
        StatusCode::UNAUTHORIZED
    );

    // Compte désactivé : refusé.
    sqlx::query("UPDATE users SET disabled_at = now()")
        .execute(&t.db)
        .await
        .unwrap();
    assert_eq!(
        t.get("/v1/me", &fresh).await.status,
        StatusCode::UNAUTHORIZED
    );
    t.cleanup().await;
}

#[tokio::test]
async fn display_name_can_be_changed() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let r = t
        .call(
            Method::PATCH,
            "/v1/me",
            Some(&u.token),
            Some(json!({ "display_name": " Ada L. " })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["display_name"], "Ada L.");
    let r = t
        .call(
            Method::PATCH,
            "/v1/me",
            Some(&u.token),
            Some(json!({ "display_name": "" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    t.cleanup().await;
}

/// Petit serveur de clés local, qui compte ses téléchargements.
async fn jwks_server(body: Value, ok: bool) -> (String, Arc<AtomicUsize>) {
    let hits = Arc::new(AtomicUsize::new(0));
    let h = hits.clone();
    let app = axum::Router::new().route(
        "/jwks.json",
        axum::routing::get(move || {
            let h = h.clone();
            let body = body.clone();
            async move {
                h.fetch_add(1, Ordering::SeqCst);
                if ok {
                    (StatusCode::OK, axum::Json(body))
                } else {
                    (StatusCode::INTERNAL_SERVER_ERROR, axum::Json(json!({})))
                }
            }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.ok() });
    (format!("http://{addr}/jwks.json"), hits)
}

#[tokio::test]
async fn keys_are_downloaded_once_and_unknown_keys_cannot_flood_the_provider() {
    let idp = TestIdp::new("k1");
    let jwks = serde_json::to_value(TestIdp::jwks(&[&idp])).unwrap();
    let (url, hits) = jwks_server(jwks, true).await;
    let cfg = idp.config(JwksSource::Url(url));
    let t = TestApp::with(move |c| c.oidc = Some(cfg)).await;

    for _ in 0..5 {
        let r = t.get("/v1/me", &idp.token("a", |_| {})).await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    }
    assert_eq!(hits.load(Ordering::SeqCst), 1, "clés gardées en mémoire");

    // 30 jetons à clé inconnue : au plus un nouveau téléchargement.
    let stranger = TestIdp::new("k9");
    for _ in 0..30 {
        let r = t.get("/v1/me", &stranger.token("a", |_| {})).await;
        assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    }
    assert!(
        hits.load(Ordering::SeqCst) <= 2,
        "{}",
        hits.load(Ordering::SeqCst)
    );
    t.cleanup().await;
}

#[tokio::test]
async fn provider_down_answers_503_not_401() {
    let idp = TestIdp::new("k1");
    let (url, _) = jwks_server(json!({}), false).await;
    let cfg = idp.config(JwksSource::Url(url));
    let t = TestApp::with(move |c| c.oidc = Some(cfg)).await;
    let r = t.get("/v1/me", &idp.token("a", |_| {})).await;
    assert_eq!(r.status, StatusCode::SERVICE_UNAVAILABLE, "{}", r.json);
    t.cleanup().await;
}

// ---------- Invitations ----------

async fn invite(t: &TestApp, org: Uuid, token: &str, body: Value) -> common::Res {
    t.post(&format!("/v1/orgs/{org}/invitations"), token, body)
        .await
}

#[tokio::test]
async fn invite_accept_and_work_together() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let project = t.project(&a, "ShopyLine").await;

    // Bob ne voit rien avant.
    assert_eq!(
        t.get(&format!("/v1/projects/{project}"), &b.token)
            .await
            .status,
        StatusCode::NOT_FOUND
    );

    let r = invite(&t, a.org, &a.token, json!({ "role": "editor" })).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    let secret = r.json["token"].as_str().unwrap().to_owned();
    assert!(secret.starts_with("wmi_"));
    assert!(secret.starts_with(r.json["prefix"].as_str().unwrap()));

    // Seule l'empreinte est en base ; la liste ne montre pas le lien.
    let stored: Vec<u8> = sqlx::query_scalar("SELECT token_hash FROM invitations")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(stored.len(), 32);
    let list = t
        .get(&format!("/v1/orgs/{}/invitations", a.org), &a.token)
        .await;
    assert_eq!(list.json.as_array().unwrap().len(), 1);
    assert!(!list.json.to_string().contains(&secret));

    let r = t
        .post(
            "/v1/invitations/accept",
            &b.token,
            json!({ "token": secret }),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["org_id"], a.org.to_string());
    assert_eq!(r.json["role"], "editor");

    // Bob travaille maintenant dans l'équipe d'Ada.
    assert_eq!(
        t.get(&format!("/v1/projects/{project}"), &b.token)
            .await
            .status,
        StatusCode::OK
    );
    let r = t
        .post(
            &format!("/v1/orgs/{}/projects", a.org),
            &b.token,
            json!({ "name": "Nouveau" }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    let members = t
        .get(&format!("/v1/orgs/{}/members", a.org), &b.token)
        .await;
    assert_eq!(members.json.as_array().unwrap().len(), 2);

    // Usage unique : personne d'autre ne peut la réutiliser.
    let c = t.user("Cleo").await;
    let r = t
        .post(
            "/v1/invitations/accept",
            &c.token,
            json!({ "token": secret }),
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(r.json["error"]["code"], "invalid_invitation");
    let list = t
        .get(&format!("/v1/orgs/{}/invitations", a.org), &a.token)
        .await;
    assert_eq!(list.json.as_array().unwrap().len(), 0);
    t.cleanup().await;
}

#[tokio::test]
async fn only_owners_manage_invitations() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let e = t.user("Eli").await;
    let x = t.user("Xavier").await;
    t.add_member(a.org, e.id, "editor").await;

    let r = invite(&t, a.org, &e.token, json!({ "role": "owner" })).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = invite(&t, a.org, &x.token, json!({ "role": "viewer" })).await;
    assert_eq!(
        r.status,
        StatusCode::NOT_FOUND,
        "un inconnu ne voit pas l'équipe"
    );
    let r = t
        .get(&format!("/v1/orgs/{}/invitations", a.org), &e.token)
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // Entrées refusées.
    for body in [
        json!({ "role": "admin" }),
        json!({ "role": "viewer", "expires_in_days": 0 }),
        json!({ "role": "viewer", "expires_in_days": 31 }),
        json!({ "role": "viewer", "email": "pas une adresse" }),
        json!({ "role": "viewer", "extra": 1 }),
    ] {
        let r = invite(&t, a.org, &a.token, body.clone()).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{body}");
    }
    t.cleanup().await;
}

#[tokio::test]
async fn expired_revoked_and_forged_invitations_are_refused() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;

    let expired = invite(&t, a.org, &a.token, json!({ "role": "viewer" })).await;
    sqlx::query("UPDATE invitations SET created_at = now() - interval '9 days', expires_at = now() - interval '1 second'")
        .execute(&t.db)
        .await
        .unwrap();
    let revoked = invite(&t, a.org, &a.token, json!({ "role": "viewer" })).await;
    let id = revoked.json["id"].as_str().unwrap();
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/orgs/{}/invitations/{id}", a.org),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);

    let forged = format!("wmi_{}", "A".repeat(43));
    for tok in [
        expired.json["token"].as_str().unwrap(),
        revoked.json["token"].as_str().unwrap(),
        forged.as_str(),
        "wmi_court",
        "",
    ] {
        let r = t
            .post("/v1/invitations/accept", &b.token, json!({ "token": tok }))
            .await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{tok}");
        assert_eq!(r.json["error"]["code"], "invalid_invitation");
    }
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM memberships WHERE org_id = $1")
        .bind(a.org)
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(n, 1);
    t.cleanup().await;
}

#[tokio::test]
async fn email_bound_invitations_need_the_verified_address() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let a = t.user("Ada").await;
    let r = invite(
        &t,
        a.org,
        &a.token,
        json!({ "role": "viewer", "email": "  Zoe@Example.com " }),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    assert_eq!(r.json["email"], "zoe@example.com");
    let secret = r.json["token"].as_str().unwrap().to_owned();
    let accept = json!({ "token": secret });

    // Autre adresse, adresse non vérifiée, ou compte sans adresse : refusé.
    let other = idp.token("yann", |_| {});
    let unverified = idp.token("zoe", |c| c["email_verified"] = json!(false));
    let b = t.user("Bob").await;
    for tok in [other.as_str(), unverified.as_str(), b.token.as_str()] {
        let r = t.post("/v1/invitations/accept", tok, accept.clone()).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.json);
        assert_eq!(r.json["error"]["code"], "email_mismatch");
    }
    // La bonne personne : acceptée (l'invitation n'a pas été consommée).
    let zoe = idp.token("zoe2", |c| c["email"] = json!("ZOE@example.com"));
    let r = t.post("/v1/invitations/accept", &zoe, accept.clone()).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["role"], "viewer");
    t.cleanup().await;
}

#[tokio::test]
async fn already_member_and_pending_quota() {
    let t = TestApp::with(|c| c.max_pending_invitations = 2).await;
    let a = t.user("Ada").await;
    let r = invite(&t, a.org, &a.token, json!({ "role": "viewer" })).await;
    let secret = r.json["token"].as_str().unwrap().to_owned();
    let r = t
        .post(
            "/v1/invitations/accept",
            &a.token,
            json!({ "token": secret }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "already_member");

    assert_eq!(
        invite(&t, a.org, &a.token, json!({ "role": "viewer" }))
            .await
            .status,
        StatusCode::CREATED
    );
    let r = invite(&t, a.org, &a.token, json!({ "role": "viewer" })).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "quota_exceeded");
    t.cleanup().await;
}

#[tokio::test]
async fn team_member_limit_is_enforced() {
    let t = TestApp::with(|c| c.max_members_per_org = 2).await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let c = t.user("Cleo").await;
    let s1 = invite(&t, a.org, &a.token, json!({ "role": "viewer" }))
        .await
        .json["token"]
        .as_str()
        .unwrap()
        .to_owned();
    let s2 = invite(&t, a.org, &a.token, json!({ "role": "viewer" }))
        .await
        .json["token"]
        .as_str()
        .unwrap()
        .to_owned();
    let r = t
        .post("/v1/invitations/accept", &b.token, json!({ "token": s1 }))
        .await;
    assert_eq!(r.status, StatusCode::OK);
    let r = t
        .post("/v1/invitations/accept", &c.token, json!({ "token": s2 }))
        .await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "quota_exceeded");
    t.cleanup().await;
}

// ---------- Membres ----------

async fn set_role(t: &TestApp, org: Uuid, member: Uuid, token: &str, role: &str) -> common::Res {
    t.call(
        Method::PATCH,
        &format!("/v1/orgs/{org}/members/{member}"),
        Some(token),
        Some(json!({ "role": role })),
    )
    .await
}

async fn remove(t: &TestApp, org: Uuid, member: Uuid, token: &str) -> common::Res {
    t.call(
        Method::DELETE,
        &format!("/v1/orgs/{org}/members/{member}"),
        Some(token),
        None,
    )
    .await
}

#[tokio::test]
async fn owners_manage_roles_and_removal_cuts_access_at_once() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let x = t.user("Xavier").await;
    t.add_member(a.org, b.id, "viewer").await;
    let project = t.project(&a, "P").await;

    // Lecteur : voit les membres, ne change rien.
    let r = t
        .get(&format!("/v1/orgs/{}/members", a.org), &b.token)
        .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(
        set_role(&t, a.org, b.id, &b.token, "owner").await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        remove(&t, a.org, a.id, &b.token).await.status,
        StatusCode::FORBIDDEN
    );
    // Inconnu : rien.
    assert_eq!(
        t.get(&format!("/v1/orgs/{}/members", a.org), &x.token)
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        set_role(&t, a.org, b.id, &x.token, "owner").await.status,
        StatusCode::NOT_FOUND
    );

    // Propriétaire : promeut, puis retire.
    let r = set_role(&t, a.org, b.id, &a.token, "editor").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["role"], "editor");
    assert_eq!(
        set_role(&t, a.org, b.id, &a.token, "chef").await.status,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        set_role(&t, a.org, x.id, &a.token, "viewer").await.status,
        StatusCode::NOT_FOUND
    );
    let r = t
        .call(
            Method::PATCH,
            &format!("/v1/projects/{project}"),
            Some(&b.token),
            Some(json!({ "name": "par Bob" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);

    assert_eq!(
        remove(&t, a.org, b.id, &a.token).await.status,
        StatusCode::NO_CONTENT
    );
    // L'accès cesse tout de suite, même avec un jeton encore valide.
    assert_eq!(
        t.get(&format!("/v1/projects/{project}"), &b.token)
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        remove(&t, a.org, b.id, &a.token).await.status,
        StatusCode::NOT_FOUND
    );
    t.cleanup().await;
}

#[tokio::test]
async fn a_team_always_keeps_an_owner() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    t.add_member(a.org, b.id, "viewer").await;

    // Seule propriétaire : ne peut ni se rétrograder ni partir.
    let r = set_role(&t, a.org, a.id, &a.token, "editor").await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "last_owner");
    let r = remove(&t, a.org, a.id, &a.token).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "last_owner");

    // Un lecteur peut partir de lui-même.
    assert_eq!(
        remove(&t, a.org, b.id, &b.token).await.status,
        StatusCode::NO_CONTENT
    );

    // Avec deux propriétaires qui se rétrogradent en même temps : un seul gagne.
    t.add_member(a.org, b.id, "owner").await;
    for _ in 0..5 {
        let (r1, r2) = tokio::join!(
            set_role(&t, a.org, b.id, &a.token, "editor"),
            set_role(&t, a.org, a.id, &b.token, "editor"),
        );
        let owners: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM memberships WHERE org_id = $1 AND role = 'owner'",
        )
        .bind(a.org)
        .fetch_one(&t.db)
        .await
        .unwrap();
        assert_eq!(owners, 1, "{} / {}", r1.status, r2.status);
        // On remet deux propriétaires pour le tour suivant.
        sqlx::query("UPDATE memberships SET role = 'owner' WHERE org_id = $1")
            .bind(a.org)
            .execute(&t.db)
            .await
            .unwrap();
    }
    // Avec un autre propriétaire, on peut partir.
    assert_eq!(
        remove(&t, a.org, a.id, &a.token).await.status,
        StatusCode::NO_CONTENT
    );
    t.cleanup().await;
}

// ---------- Partager un projet ----------

async fn move_to(t: &TestApp, project: Uuid, token: &str, body: Value) -> common::Res {
    t.post(&format!("/v1/projects/{project}/move"), token, body)
        .await
}

#[tokio::test]
async fn sharing_one_project_keeps_the_others_private() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let shared = t.project(&a, "Boutique").await;
    let private = t.project(&a, "Secret").await;
    t.put_design(shared, &a.token, &common::example(), None)
        .await;

    // Le projet part dans sa propre équipe, avec son design.
    let r = move_to(&t, shared, &a.token, json!({})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["design_revision"], 1);
    let team: Uuid = r.json["org_id"].as_str().unwrap().parse().unwrap();
    assert_ne!(team, a.org);

    let r = invite(&t, team, &a.token, json!({ "role": "viewer" })).await;
    let link = json!({ "token": r.json["token"] });
    // Regarder l'invitation ne la consomme pas.
    for _ in 0..2 {
        let r = t.post("/v1/invitations/look", &b.token, link.clone()).await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.json);
        assert_eq!(r.json["invited_by"], "Ada");
        assert_eq!(r.json["team"], "Boutique");
        assert_eq!(r.json["role"], "viewer");
        assert_eq!(r.json["projects"], json!(["Boutique"]));
        assert_eq!(r.json["already_member"], false);
    }
    let r = t
        .post("/v1/invitations/accept", &b.token, link.clone())
        .await;
    assert_eq!(r.status, StatusCode::OK);
    // Son lien rouvert le dit ; pour une autre personne, il n'existe plus.
    let r = t.post("/v1/invitations/look", &b.token, link.clone()).await;
    assert_eq!(r.json["already_member"], true);
    let c = t.user("Cleo").await;
    let r = t.post("/v1/invitations/look", &c.token, link).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    let design = |p: Uuid| format!("/v1/projects/{p}/design");
    assert_eq!(
        t.get(&design(shared), &b.token).await.status,
        StatusCode::OK
    );
    assert_eq!(
        t.get(&design(private), &b.token).await.status,
        StatusCode::NOT_FOUND
    );
    // Un lecteur regarde seulement.
    let r = t
        .put_design(shared, &b.token, &common::example(), Some("\"1\""))
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // Son équipe personnelle reste la première, même plus récente.
    let orgs = t.get("/v1/orgs", &b.token).await;
    assert_eq!(orgs.json[0]["id"], b.org.to_string());
    assert_eq!(orgs.json[0]["members"], 1);
    assert_eq!(orgs.json[1]["members"], 2);

    // Repris chez soi : l'accès cesse tout de suite.
    let r = move_to(&t, shared, &a.token, json!({ "org_id": a.org })).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(
        t.get(&design(shared), &b.token).await.status,
        StatusCode::NOT_FOUND
    );
    let ways: Vec<(Uuid, String)> = sqlx::query_as(
        "SELECT org_id, details->>'way' FROM audit_log WHERE action = 'project.moved' ORDER BY id",
    )
    .fetch_all(&t.db)
    .await
    .unwrap();
    let ways: Vec<(Uuid, &str)> = ways.iter().map(|(o, w)| (*o, w.as_str())).collect();
    assert_eq!(
        ways,
        [(a.org, "out"), (team, "in"), (team, "out"), (a.org, "in")]
    );
    t.cleanup().await;
}

#[tokio::test]
async fn only_an_owner_of_both_teams_moves_a_project() {
    let t = TestApp::with(|c| c.max_projects_per_org = 1).await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let project = t.project(&a, "P").await;
    let to_b = json!({ "org_id": b.org });

    // Une équipe étrangère n'existe pas, un projet étranger non plus.
    let r = move_to(&t, project, &a.token, to_b.clone()).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = move_to(&t, project, &b.token, to_b.clone()).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    // Un éditeur ne peut ni prendre le projet ni le partager.
    t.add_member(a.org, b.id, "editor").await;
    for body in [to_b.clone(), json!({})] {
        let r = move_to(&t, project, &b.token, body).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN);
    }
    // La base le refuse aussi, sans le code des routes.
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, b.id)
        .await
        .unwrap();
    let status: String = sqlx::query_scalar("SELECT status FROM wm_move_project($1, $2, 10)")
        .bind(project)
        .bind(b.org)
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(status, "forbidden");
    tx.rollback().await.unwrap();

    // Le quota de l'équipe d'arrivée compte.
    t.add_member(b.org, a.id, "owner").await;
    t.project(&b, "Déjà là").await;
    let r = move_to(&t, project, &a.token, to_b).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "quota_exceeded");
    let org: Uuid = sqlx::query_scalar("SELECT org_id FROM projects WHERE id = $1")
        .bind(project)
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(org, a.org);
    t.cleanup().await;
}

#[tokio::test]
async fn an_invitation_for_someone_else_says_nothing() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let a = t.user("Ada").await;
    let r = invite(
        &t,
        a.org,
        &a.token,
        json!({ "role": "editor", "email": "bob@exemple.fr" }),
    )
    .await;
    let link = json!({ "token": r.json["token"] });
    let c = t.user("Cleo").await;
    let r = t.post("/v1/invitations/look", &c.token, link).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(r.json["error"]["code"], "email_mismatch");
    assert!(!r.json.to_string().contains("Ada"));
    let r = t
        .post(
            "/v1/invitations/look",
            &c.token,
            json!({ "token": "wmi_non" }),
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    t.cleanup().await;
}

// ---------- Équipes ----------

#[tokio::test]
async fn owners_rename_and_delete_teams() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let e = t.user("Eli").await;
    t.add_member(a.org, e.id, "editor").await;
    let project = t.project(&a, "P").await;
    let r = t
        .put_design(project, &a.token, &common::example(), None)
        .await;
    assert_eq!(r.status, StatusCode::CREATED);

    let uri = format!("/v1/orgs/{}", a.org);
    let r = t.get(&uri, &e.token).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.json["role"], "editor");
    let body = Some(json!({ "name": "Studio" }));
    let r = t
        .call(Method::PATCH, &uri, Some(&e.token), body.clone())
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = t.call(Method::PATCH, &uri, Some(&a.token), body).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.json["name"], "Studio");

    let r = t.call(Method::DELETE, &uri, Some(&e.token), None).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = t.call(Method::DELETE, &uri, Some(&a.token), None).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    // Tout est parti : projets, designs, historique, adhésions.
    let left: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM projects) + (SELECT count(*) FROM designs)
              + (SELECT count(*) FROM design_versions)
              + (SELECT count(*) FROM memberships WHERE org_id = $1)",
    )
    .bind(a.org)
    .fetch_one(&t.db)
    .await
    .unwrap();
    assert_eq!(left, 0);
    assert_eq!(t.get(&uri, &a.token).await.status, StatusCode::NOT_FOUND);
    t.cleanup().await;
}
