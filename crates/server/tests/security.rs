//! F4 : journal d'audit, limites de débit partagées dans Redis, en-têtes de
//! sécurité.

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::{redis_url, send_to, wait_for_redis, TestApp, TestIdp};
use serde_json::{json, Value};
use uuid::Uuid;
use wordmobile_server::db::begin_as;
use wordmobile_server::ratelimit::Backend;

fn actions(entries: &Value) -> Vec<&str> {
    entries
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["action"].as_str().unwrap())
        .collect()
}

async fn org_audit(t: &TestApp, org: Uuid, token: &str) -> Value {
    let r = t
        .get(&format!("/v1/orgs/{org}/audit?limit=200"), token)
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    r.json
}

fn is_refusal(e: sqlx::Error) -> bool {
    matches!(&e, sqlx::Error::Database(d) if d.code().as_deref() == Some("42501"))
}

// ---------- Journal d'audit ----------

#[tokio::test]
async fn sensitive_actions_are_written_to_the_audit_log() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;

    // Projet : créer, renommer, supprimer.
    let p = t.project(&a, "Vitrine").await;
    let r = t
        .call(
            Method::PATCH,
            &format!("/v1/projects/{p}"),
            Some(&a.token),
            Some(json!({ "name": "Boutique" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/projects/{p}"),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);

    // Invitation acceptée, rôle changé, membre retiré.
    let r = t
        .post(
            &format!("/v1/orgs/{}/invitations", a.org),
            &a.token,
            json!({ "role": "viewer", "email": "bob@example.com" }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    let invite = r.json["token"].as_str().unwrap().to_owned();
    let invitation_id = r.json["id"].as_str().unwrap().to_owned();
    sqlx::query("UPDATE users SET email = 'bob@example.com' WHERE id = $1")
        .bind(b.id)
        .execute(&t.db)
        .await
        .unwrap();
    let r = t
        .post(
            "/v1/invitations/accept",
            &b.token,
            json!({ "token": invite }),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    let r = t
        .call(
            Method::PATCH,
            &format!("/v1/orgs/{}/members/{}", a.org, b.id),
            Some(&a.token),
            Some(json!({ "role": "editor" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/orgs/{}/members/{}", a.org, b.id),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);

    let log = org_audit(&t, a.org, &a.token).await;
    assert_eq!(
        actions(&log),
        [
            "member.removed",
            "member.role_changed",
            "invitation.accepted",
            "invitation.created",
            "project.deleted",
            "project.renamed",
            "project.created",
            "account.created",
        ]
    );
    // Compte créé en ligne de commande : action du système.
    assert_eq!(log[7]["via"], "system");
    assert_eq!(log[7]["actor_id"], Value::Null);
    assert_eq!(log[7]["target_id"], a.id.to_string());
    let e = &log[5];
    assert_eq!(e["target_type"], "project");
    assert_eq!(e["target_id"], p.to_string());
    assert_eq!(e["details"], json!({ "from": "Vitrine", "to": "Boutique" }));
    assert_eq!(e["actor_id"], a.id.to_string());
    assert_eq!(e["via"], "api_token");
    assert!(e["token_id"].is_string());
    assert!(e["request_id"].is_string());
    // Qui a accepté l'invitation : Bob.
    assert_eq!(log[2]["actor_id"], b.id.to_string());
    assert_eq!(log[2]["target_id"], invitation_id);
    assert_eq!(
        log[1]["details"],
        json!({ "from": "viewer", "to": "editor" })
    );
    assert_eq!(log[0]["details"], json!({ "role": "editor" }));
    // Jamais d'adresse e-mail ni de secret dans le journal.
    let text = log.to_string();
    assert!(!text.contains('@'), "{text}");
    assert!(!text.contains(&invite));
    assert_eq!(log[3]["details"]["email_restricted"], true);
    t.cleanup().await;
}

#[tokio::test]
async fn personal_actions_go_to_my_own_log() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let r = t
        .post("/v1/tokens", &a.token, json!({ "name": "ci" }))
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    let secret = r.json["token"].as_str().unwrap().to_owned();
    let id = r.json["id"].as_str().unwrap().to_owned();
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/tokens/{id}"),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    let r = t
        .call(Method::POST, "/v1/me/logout-all", Some(&a.token), None)
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);

    let r = t.get("/v1/me/audit", &a.token).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(
        actions(&r.json),
        ["session.revoked_all", "token.revoked", "token.created"]
    );
    assert_eq!(r.json[2]["target_id"], id);
    assert!(!r.json.to_string().contains(&secret), "jeton en clair");
    // Bob ne voit rien de tout ça.
    let r = t.get("/v1/me/audit", &b.token).await;
    assert_eq!(r.json, json!([]));
    // Filtre et pagination.
    let r = t.get("/v1/me/audit?action=token.revoked", &a.token).await;
    assert_eq!(actions(&r.json), ["token.revoked"]);
    let first = r.json[0]["id"].as_i64().unwrap();
    let r = t
        .get(&format!("/v1/me/audit?before={first}"), &a.token)
        .await;
    assert_eq!(actions(&r.json), ["token.created"]);
    for bad in ["limit=0", "limit=201", "action=DROP", "action=a.b.c", "x=1"] {
        let r = t.get(&format!("/v1/me/audit?{bad}"), &a.token).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{bad}");
    }
    t.cleanup().await;
}

#[tokio::test]
async fn only_owners_read_the_team_log() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let editor = t.user("Eve").await;
    let outsider = t.user("Oscar").await;
    t.add_member(a.org, editor.id, "editor").await;
    t.project(&a, "P").await;
    let uri = format!("/v1/orgs/{}/audit", a.org);
    assert_eq!(
        t.get(&uri, &editor.token).await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        t.get(&uri, &outsider.token).await.status,
        StatusCode::NOT_FOUND
    );
    let log = t.get(&uri, &a.token).await.json;
    assert_eq!(actions(&log), ["project.created", "account.created"]);
    // Sans authentification.
    let r = t.call(Method::GET, &uri, None, None).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    t.cleanup().await;
}

#[tokio::test]
async fn a_failed_action_leaves_no_trace() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    // Le dernier propriétaire ne peut pas partir : 409, et rien d'écrit.
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/orgs/{}/members/{}", a.org, a.id),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.json);
    // Projet inconnu, membre inconnu, jeton inconnu : 404, rien d'écrit.
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/projects/{}", Uuid::new_v4()),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/orgs/{}/members/{}", a.org, Uuid::new_v4()),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/tokens/{}", Uuid::new_v4()),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    // Seule reste la création du compte (en ligne de commande).
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM audit_log WHERE via <> 'system'")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(n, 0);
    t.cleanup().await;
}

#[tokio::test]
async fn the_log_survives_the_team_and_records_the_client_address() {
    let t = TestApp::with(|c| c.trust_proxy = true).await;
    let a = t.user("Ada").await;
    let r = t
        .post("/v1/orgs", &a.token, json!({ "name": "Éphémère" }))
        .await;
    let org: Uuid = r.json["id"].as_str().unwrap().parse().unwrap();
    let req = Request::builder()
        .method(Method::DELETE)
        .uri(format!("/v1/orgs/{org}"))
        .header(header::AUTHORIZATION, format!("Bearer {}", a.token))
        .header("x-forwarded-for", "198.51.100.1, 203.0.113.9")
        .header("x-request-id", "abc-123")
        .body(Body::empty())
        .unwrap();
    assert_eq!(t.send(req).await.status, StatusCode::NO_CONTENT);
    let rows: Vec<(String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT action, host(ip), request_id FROM audit_log WHERE org_id = $1 ORDER BY id",
    )
    .bind(org)
    .fetch_all(&t.db)
    .await
    .unwrap();
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0].0, "org.created");
    assert_eq!(rows[1].0, "org.deleted");
    // La dernière adresse, celle ajoutée par le proxy de confiance.
    assert_eq!(rows[1].1.as_deref(), Some("203.0.113.9"));
    assert_eq!(rows[1].2.as_deref(), Some("abc-123"));
    // Un identifiant de requête piégé n'est pas recopié.
    let req = Request::builder()
        .method(Method::POST)
        .uri("/v1/me/logout-all")
        .header(header::AUTHORIZATION, format!("Bearer {}", a.token))
        .header("x-request-id", "a\"b; DROP")
        .body(Body::empty())
        .unwrap();
    assert_eq!(t.send(req).await.status, StatusCode::NO_CONTENT);
    let rid: Option<String> =
        sqlx::query_scalar("SELECT request_id FROM audit_log WHERE action = 'session.revoked_all'")
            .fetch_one(&t.db)
            .await
            .unwrap();
    assert_eq!(rid, None);
    t.cleanup().await;
}

#[tokio::test]
async fn the_log_is_append_only_and_cannot_be_forged() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    t.project(&a, "P").await;
    let b_token: Uuid = sqlx::query_scalar("SELECT id FROM api_tokens WHERE user_id = $1")
        .bind(b.id)
        .fetch_one(&t.db)
        .await
        .unwrap();

    // Même le propriétaire des tables ne peut ni modifier ni effacer.
    for sql in [
        "UPDATE audit_log SET action = 'x.y'",
        "DELETE FROM audit_log",
        "TRUNCATE audit_log",
    ] {
        let e = sqlx::query(sql).execute(&t.db).await.unwrap_err();
        assert!(is_refusal(e), "{sql}");
    }

    // L'application n'écrit pas directement dans la table.
    let mut tx = begin_as(&t.app_db, a.id).await.unwrap();
    let e = sqlx::query(
        "INSERT INTO audit_log (actor_id, action, via) VALUES ($1, 'x.y', 'api_token')",
    )
    .bind(b.id)
    .execute(&mut *tx)
    .await
    .unwrap_err();
    assert!(is_refusal(e));
    drop(tx);

    // wm_audit : pas dans l'équipe d'un autre, pas avec le jeton d'un autre,
    // pas en se faisant passer pour le système, pas sans personne.
    let call = "SELECT wm_audit('x.y', $1, NULL, NULL, $2, $3, NULL, NULL, '{}')";
    let cases: [(Option<Uuid>, &str, Option<Uuid>); 3] = [
        (Some(b.org), "api_token", None),
        (None, "api_token", Some(b_token)),
        (None, "system", None),
    ];
    for (org, via, token) in cases {
        let mut tx = begin_as(&t.app_db, a.id).await.unwrap();
        let e = sqlx::query(call)
            .bind(org)
            .bind(via)
            .bind(token)
            .execute(&mut *tx)
            .await
            .unwrap_err();
        assert!(is_refusal(e), "{org:?} {via} {token:?}");
    }
    let mut tx = t.app_db.begin().await.unwrap();
    let e = sqlx::query(call)
        .bind(None::<Uuid>)
        .bind("oidc")
        .bind(None::<Uuid>)
        .execute(&mut *tx)
        .await
        .unwrap_err();
    assert!(is_refusal(e));
    drop(tx);

    // L'auteur est toujours la personne de la transaction.
    let mut tx = begin_as(&t.app_db, a.id).await.unwrap();
    sqlx::query(call)
        .bind(a.org)
        .bind("oidc")
        .bind(None::<Uuid>)
        .execute(&mut *tx)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    let actor: Uuid = sqlx::query_scalar("SELECT actor_id FROM audit_log WHERE action = 'x.y'")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(actor, a.id);

    // La base seule filtre la lecture : Bob ne voit pas le journal d'Ada,
    // même sans condition WHERE.
    let mut tx = begin_as(&t.app_db, b.id).await.unwrap();
    let n: i64 =
        sqlx::query_scalar("SELECT count(*) FROM audit_log WHERE org_id IS DISTINCT FROM $1")
            .bind(b.org)
            .fetch_one(&mut *tx)
            .await
            .unwrap();
    assert_eq!(n, 0);
    // Il voit seulement la création de son propre compte.
    let seen: Vec<String> = sqlx::query_scalar("SELECT action FROM audit_log")
        .fetch_all(&mut *tx)
        .await
        .unwrap();
    assert_eq!(seen, ["account.created"]);
    t.cleanup().await;
}

#[tokio::test]
async fn first_oidc_login_is_recorded() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    let jwt = idp.token("alice", |_| {});
    let me = t.get("/v1/me", &jwt).await;
    assert_eq!(me.status, StatusCode::OK);
    // Une deuxième requête n'ajoute rien.
    t.get("/v1/me", &jwt).await;
    let orgs = t.get("/v1/orgs", &jwt).await;
    let org = orgs.json[0]["id"].as_str().unwrap();
    let log = org_audit(&t, org.parse().unwrap(), &jwt).await;
    assert_eq!(actions(&log), ["account.created"]);
    assert_eq!(log[0]["via"], "oidc");
    assert_eq!(log[0]["actor_id"], me.json["id"]);
    t.cleanup().await;
}

// ---------- En-têtes ----------

#[tokio::test]
async fn hardened_headers_on_every_response() {
    let t = TestApp::new().await;
    for uri in ["/health", "/v1/me", "/nope"] {
        let r = t.call(Method::GET, uri, None, None).await;
        let h = &r.headers;
        assert!(h[header::STRICT_TRANSPORT_SECURITY]
            .to_str()
            .unwrap()
            .starts_with("max-age="));
        assert!(h["permissions-policy"]
            .to_str()
            .unwrap()
            .contains("camera=()"));
        assert_eq!(h["cross-origin-opener-policy"], "same-origin");
        assert_eq!(h["cross-origin-resource-policy"], "same-origin");
        assert_eq!(h["x-permitted-cross-domain-policies"], "none");
        assert_eq!(h[header::REFERRER_POLICY], "no-referrer");
        assert!(!h.contains_key(header::SERVER), "{uri}");
    }
    t.cleanup().await;
}

// ---------- Limites de débit ----------

fn get_health(xff: Option<&str>) -> Request<Body> {
    let mut b = Request::builder().method(Method::GET).uri("/health");
    if let Some(ip) = xff {
        b = b.header("x-forwarded-for", ip);
    }
    b.body(Body::empty()).unwrap()
}

#[tokio::test]
async fn ipv6_addresses_share_a_limit_per_64_block() {
    let t = TestApp::with(|c| {
        c.trust_proxy = true;
        c.ip_rate_per_sec = 1;
        c.ip_burst = 2;
    })
    .await;
    let same_block = ["2001:db8:1:2::1", "2001:db8:1:2::2", "2001:db8:1:2:ffff::3"];
    let codes: Vec<_> =
        futures::future::join_all(same_block.iter().map(|ip| t.send(get_health(Some(ip)))))
            .await
            .into_iter()
            .map(|r| r.status)
            .collect();
    assert_eq!(
        codes
            .iter()
            .filter(|s| **s == StatusCode::TOO_MANY_REQUESTS)
            .count(),
        1,
        "{codes:?}"
    );
    // Un autre bloc n'est pas touché.
    let r = t.send(get_health(Some("2001:db8:1:3::1"))).await;
    assert_eq!(r.status, StatusCode::OK);
    t.cleanup().await;
}

#[tokio::test]
async fn with_two_trusted_proxies_the_client_is_second_from_the_right() {
    // Client -> Cloudflare -> Render : chacun ajoute une adresse.
    let t = TestApp::with(|c| {
        c.trust_proxy = true;
        c.proxy_hops = 2;
        c.ip_rate_per_sec = 1;
        c.ip_burst = 1;
    })
    .await;
    // Même client réel (198.51.100.7), adresse de tête inventée différente
    // et dernier proxy différent : c'est bien la même limite.
    let r1 = t
        .send(get_health(Some("1.1.1.1, 198.51.100.7, 10.0.0.1")))
        .await;
    let r2 = t
        .send(get_health(Some("8.8.8.8, 198.51.100.7, 10.0.0.2")))
        .await;
    assert_eq!(r1.status, StatusCode::OK);
    assert_eq!(r2.status, StatusCode::TOO_MANY_REQUESTS);
    // Un autre client réel n'est pas touché.
    let r3 = t
        .send(get_health(Some("1.1.1.1, 198.51.100.8, 10.0.0.1")))
        .await;
    assert_eq!(r3.status, StatusCode::OK);
    t.cleanup().await;
}

#[tokio::test]
async fn ready_reports_where_counters_live() {
    let t = TestApp::new().await;
    let r = t.call(Method::GET, "/ready", None, None).await;
    assert_eq!(r.json["rate_limits"], "memory");
    t.cleanup().await;
}

#[tokio::test]
async fn redis_down_falls_back_to_memory_limits() {
    // Rien n'écoute sur ce port : Redis est « en panne ».
    let t = TestApp::with(|c| {
        c.redis_url = Some("redis://127.0.0.1:1".into());
        c.ip_rate_per_sec = 1;
        c.ip_burst = 3;
    })
    .await;
    let mut statuses = Vec::new();
    for _ in 0..4 {
        statuses.push(t.call(Method::GET, "/health", None, None).await.status);
    }
    // Le service répond, et la limite tient quand même (en mémoire).
    assert_eq!(statuses[..3], [StatusCode::OK; 3]);
    assert_eq!(statuses[3], StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(t.limits.backend(), Backend::RedisDown);
    t.cleanup().await;
}

#[tokio::test]
async fn redis_limits_are_shared_between_copies() {
    let Some(url) = redis_url() else { return };
    let t = TestApp::with_redis(&url, |c| {
        c.ip_rate_per_sec = 1;
        c.ip_burst = 4;
    })
    .await;
    let (copy2, limits2) = t.second_copy();
    wait_for_redis(&limits2).await;
    let r = t.call(Method::GET, "/ready", None, None).await;
    assert_eq!(r.json["rate_limits"], "redis");
    // Déjà une requête (/ready). Trois de plus passent, réparties sur les
    // deux copies ; la suivante est refusée, quelle que soit la copie.
    // Avec des compteurs séparés, chaque copie en laisserait passer 4.
    let mut ok = 0;
    for i in 0..6 {
        let r = if i % 2 == 0 {
            send_to(&copy2, get_health(None)).await
        } else {
            t.send(get_health(None)).await
        };
        if r.status == StatusCode::OK {
            ok += 1;
        } else {
            assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS);
            let wait: u64 = r.headers[header::RETRY_AFTER]
                .to_str()
                .unwrap()
                .parse()
                .unwrap();
            assert!((1..=2).contains(&wait), "{wait}");
        }
    }
    assert_eq!(ok, 3);
    t.cleanup().await;
}

#[tokio::test]
async fn redis_per_user_limit_is_shared_and_per_user() {
    let Some(url) = redis_url() else { return };
    let t = TestApp::with_redis(&url, |c| {
        c.user_rate_per_sec = 1;
        c.user_burst = 2;
    })
    .await;
    let (copy2, limits2) = t.second_copy();
    wait_for_redis(&limits2).await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let me = |tok: &str| {
        Request::builder()
            .uri("/v1/me")
            .header(header::AUTHORIZATION, format!("Bearer {tok}"))
            .body(Body::empty())
            .unwrap()
    };
    assert_eq!(t.send(me(&a.token)).await.status, StatusCode::OK);
    assert_eq!(send_to(&copy2, me(&a.token)).await.status, StatusCode::OK);
    assert_eq!(
        t.send(me(&a.token)).await.status,
        StatusCode::TOO_MANY_REQUESTS
    );
    assert_eq!(
        send_to(&copy2, me(&a.token)).await.status,
        StatusCode::TOO_MANY_REQUESTS
    );
    // Bob n'est pas pénalisé par Ada.
    assert_eq!(send_to(&copy2, me(&b.token)).await.status, StatusCode::OK);
    t.cleanup().await;
}

#[tokio::test]
async fn redis_many_parallel_requests_never_exceed_the_burst() {
    let Some(url) = redis_url() else { return };
    let t = TestApp::with_redis(&url, |c| {
        c.ip_rate_per_sec = 1;
        c.ip_burst = 10;
    })
    .await;
    let (copy2, limits2) = t.second_copy();
    wait_for_redis(&limits2).await;
    let reqs = (0..40).map(|i| {
        let app = if i % 2 == 0 {
            t.app.clone()
        } else {
            copy2.clone()
        };
        async move { send_to(&app, get_health(None)).await.status }
    });
    let statuses = futures::future::join_all(reqs).await;
    let ok = statuses.iter().filter(|s| **s == StatusCode::OK).count();
    // Le calcul est atomique dans Redis : exactement la rafale (le temps
    // écoulé peut au plus rendre une place).
    assert!((10..=11).contains(&ok), "{ok}");
    t.cleanup().await;
}
