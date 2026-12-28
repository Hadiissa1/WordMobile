//! Tests d'intégration de l'API, contre un vrai PostgreSQL.

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::{example, minimal, TestApp};
use serde_json::{json, Value};

// ---------- Santé ----------

#[tokio::test]
async fn health_and_ready() {
    let t = TestApp::new().await;
    let r = t.call(Method::GET, "/health", None, None).await;
    assert_eq!(r.status, StatusCode::OK);
    let r = t.call(Method::GET, "/ready", None, None).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.json["status"], "ready");
    t.cleanup().await;
}

#[tokio::test]
async fn security_headers_and_request_id_on_every_response() {
    let t = TestApp::new().await;
    for uri in ["/health", "/v1/me", "/nope"] {
        let r = t.call(Method::GET, uri, None, None).await;
        assert_eq!(
            r.headers[header::X_CONTENT_TYPE_OPTIONS],
            "nosniff",
            "{uri}"
        );
        assert_eq!(r.headers[header::CACHE_CONTROL], "no-store", "{uri}");
        assert_eq!(r.headers[header::X_FRAME_OPTIONS], "DENY", "{uri}");
        assert!(r.headers[header::CONTENT_SECURITY_POLICY]
            .to_str()
            .unwrap()
            .contains("default-src 'none'"));
        assert!(r.headers.contains_key("x-request-id"), "{uri}");
    }
    let r = t.call(Method::GET, "/nope", None, None).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(r.json["error"]["code"], "not_found");
    t.cleanup().await;
}

// ---------- Authentification ----------

#[tokio::test]
async fn requests_without_valid_token_are_refused() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let bad = [
        None,
        Some("wm_".to_string() + &"A".repeat(43)), // bonne forme, inconnu
        Some("pas-un-jeton".into()),
        Some(u.token.clone() + "x"),
        Some(u.token[..u.token.len() - 1].to_string()),
    ];
    for tok in bad {
        let r = t.call(Method::GET, "/v1/me", tok.as_deref(), None).await;
        assert_eq!(r.status, StatusCode::UNAUTHORIZED, "{tok:?}");
        assert_eq!(r.json["error"]["code"], "unauthorized");
        assert!(r.headers.contains_key(header::WWW_AUTHENTICATE));
    }
    // Mauvais schéma d'authentification.
    let req = Request::get("/v1/me")
        .header(header::AUTHORIZATION, format!("Basic {}", u.token))
        .body(Body::empty())
        .unwrap();
    assert_eq!(t.send(req).await.status, StatusCode::UNAUTHORIZED);

    let r = t.get("/v1/me", &u.token).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.json["display_name"], "Ada");
    t.cleanup().await;
}

#[tokio::test]
async fn tokens_are_stored_hashed_and_can_expire_or_be_revoked() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;

    // Le jeton en clair n'est nulle part dans la base.
    let stored: Vec<Vec<u8>> = sqlx::query_scalar("SELECT token_hash FROM api_tokens")
        .fetch_all(&t.db)
        .await
        .unwrap();
    assert!(stored
        .iter()
        .all(|h| h.len() == 32 && h != u.token.as_bytes()));

    // Nouveau jeton, utilisable, puis révoqué.
    let r = t
        .post(
            "/v1/tokens",
            &u.token,
            json!({ "name": "claude code", "expires_in_days": 7 }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    let second = r.json["token"].as_str().unwrap().to_owned();
    let second_id = r.json["id"].as_str().unwrap().to_owned();
    assert!(second.starts_with(r.json["prefix"].as_str().unwrap()));
    assert_eq!(t.get("/v1/me", &second).await.status, StatusCode::OK);

    let list = t.get("/v1/tokens", &u.token).await;
    assert_eq!(list.json.as_array().unwrap().len(), 2);
    assert!(
        list.json.to_string().find(&second).is_none(),
        "la liste ne montre jamais le jeton"
    );

    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/tokens/{second_id}"),
            Some(&u.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert_eq!(
        t.get("/v1/me", &second).await.status,
        StatusCode::UNAUTHORIZED
    );
    // Révoquer deux fois : introuvable.
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/tokens/{second_id}"),
            Some(&u.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // Jeton expiré.
    sqlx::query("UPDATE api_tokens SET created_at = now() - interval '2 days', expires_at = now() - interval '1 second'")
        .execute(&t.db)
        .await
        .unwrap();
    assert_eq!(
        t.get("/v1/me", &u.token).await.status,
        StatusCode::UNAUTHORIZED
    );
    t.cleanup().await;
}

#[tokio::test]
async fn disabled_user_is_refused() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    sqlx::query("UPDATE users SET disabled_at = now() WHERE id = $1")
        .bind(u.id)
        .execute(&t.db)
        .await
        .unwrap();
    assert_eq!(
        t.get("/v1/me", &u.token).await.status,
        StatusCode::UNAUTHORIZED
    );
    t.cleanup().await;
}

#[tokio::test]
async fn cannot_revoke_someone_elses_token() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let b_tokens = t.get("/v1/tokens", &b.token).await;
    let b_id = b_tokens.json[0]["id"].as_str().unwrap();
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/tokens/{b_id}"),
            Some(&a.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(t.get("/v1/me", &b.token).await.status, StatusCode::OK);
    t.cleanup().await;
}

#[tokio::test]
async fn token_creation_is_bounded() {
    let t = TestApp::with(|c| c.max_tokens_per_user = 3).await;
    let u = t.user("Ada").await;
    for days in [0, 366, -1] {
        let r = t
            .post(
                "/v1/tokens",
                &u.token,
                json!({ "name": "x", "expires_in_days": days }),
            )
            .await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{days}");
    }
    for _ in 0..2 {
        let r = t.post("/v1/tokens", &u.token, json!({ "name": "x" })).await;
        assert_eq!(r.status, StatusCode::CREATED);
    }
    let r = t.post("/v1/tokens", &u.token, json!({ "name": "x" })).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "quota_exceeded");
    t.cleanup().await;
}

// ---------- Équipes et projets ----------

#[tokio::test]
async fn project_lifecycle() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;

    let orgs = t.get("/v1/orgs", &u.token).await;
    assert_eq!(orgs.json[0]["role"], "owner");

    let id = t.project(&u, "  ShopyLine  ").await;
    let r = t.get(&format!("/v1/projects/{id}"), &u.token).await;
    assert_eq!(r.json["name"], "ShopyLine", "espaces retirés");
    assert_eq!(r.json["design_revision"], Value::Null);

    let r = t
        .call(
            Method::PATCH,
            &format!("/v1/projects/{id}"),
            Some(&u.token),
            Some(json!({ "name": "Boutique" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.json["name"], "Boutique");

    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/projects/{id}"),
            Some(&u.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert_eq!(
        t.get(&format!("/v1/projects/{id}"), &u.token).await.status,
        StatusCode::NOT_FOUND
    );
    t.cleanup().await;
}

#[tokio::test]
async fn bad_inputs_are_refused_cleanly() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let url = format!("/v1/orgs/{}/projects", u.org);
    let cases = [
        json!({ "name": "" }),
        json!({ "name": "   " }),
        json!({ "name": "x".repeat(101) }),
        json!({ "name": "a\u{0000}b" }),
        json!({ "name": "ok", "org_id": "x" }), // champ inconnu
        json!({ "name": 42 }),
        json!({}),
    ];
    for body in cases {
        let r = t.post(&url, &u.token, body.clone()).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{body}");
        assert_eq!(r.json["error"]["code"], "bad_request");
    }
    // Pas du JSON.
    let req = Request::post(&url)
        .header(header::AUTHORIZATION, format!("Bearer {}", u.token))
        .header(header::CONTENT_TYPE, "text/plain")
        .body(Body::from("{\"name\":\"x\"}"))
        .unwrap();
    let r = t.send(req).await;
    assert_eq!(r.status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    // Identifiant mal formé.
    assert_eq!(
        t.get("/v1/projects/pas-un-uuid", &u.token).await.status,
        StatusCode::NOT_FOUND
    );
    // Pagination hors bornes.
    assert_eq!(
        t.get(&format!("{url}?limit=0"), &u.token).await.status,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        t.get(&format!("{url}?limit=101"), &u.token).await.status,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        t.get(&format!("{url}?oops=1"), &u.token).await.status,
        StatusCode::BAD_REQUEST
    );
    t.cleanup().await;
}

#[tokio::test]
async fn sql_looking_input_is_stored_as_plain_text() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let evil = "x'); DROP TABLE projects; --";
    let id = t.project(&u, evil).await;
    let r = t.get(&format!("/v1/projects/{id}"), &u.token).await;
    assert_eq!(r.json["name"], evil);
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM projects")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert_eq!(n, 1);
    t.cleanup().await;
}

#[tokio::test]
async fn pagination_walks_every_project_once() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    for i in 0..7 {
        t.project(&u, &format!("p{i}")).await;
    }
    let mut seen = Vec::new();
    let mut after: Option<String> = None;
    loop {
        let mut url = format!("/v1/orgs/{}/projects?limit=3", u.org);
        if let Some(a) = &after {
            url.push_str(&format!("&after={a}"));
        }
        let r = t.get(&url, &u.token).await;
        assert_eq!(r.status, StatusCode::OK);
        for p in r.json["items"].as_array().unwrap() {
            seen.push(p["name"].as_str().unwrap().to_owned());
        }
        match r.json["next"].as_str() {
            Some(n) => after = Some(n.to_owned()),
            None => break,
        }
    }
    seen.sort();
    assert_eq!(seen, (0..7).map(|i| format!("p{i}")).collect::<Vec<_>>());
    t.cleanup().await;
}

#[tokio::test]
async fn project_quota_per_org() {
    let t = TestApp::with(|c| c.max_projects_per_org = 2).await;
    let u = t.user("Ada").await;
    t.project(&u, "a").await;
    t.project(&u, "b").await;
    let r = t
        .post(
            &format!("/v1/orgs/{}/projects", u.org),
            &u.token,
            json!({ "name": "c" }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "quota_exceeded");
    t.cleanup().await;
}

#[tokio::test]
async fn create_org_makes_you_owner() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let r = t
        .post("/v1/orgs", &u.token, json!({ "name": "Studio" }))
        .await;
    assert_eq!(r.status, StatusCode::CREATED);
    assert_eq!(r.json["role"], "owner");
    let orgs = t.get("/v1/orgs", &u.token).await;
    assert_eq!(orgs.json.as_array().unwrap().len(), 2);
    t.cleanup().await;
}

// ---------- Isolation entre équipes et rôles ----------

#[tokio::test]
async fn teams_are_isolated() {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let p = t.project(&a, "secret").await;
    t.put_design(p, &a.token, &example(), None).await;

    // Bob ne voit rien et ne peut rien faire ; la réponse ne révèle pas
    // que le projet existe (404, pas 403).
    let paths = [
        format!("/v1/projects/{p}"),
        format!("/v1/projects/{p}/design"),
        format!("/v1/projects/{p}/design/versions"),
        format!("/v1/projects/{p}/design/versions/1"),
        format!("/v1/orgs/{}/projects", a.org),
    ];
    for path in &paths {
        let r = t.get(path, &b.token).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{path}");
    }
    let r = t
        .post(
            &format!("/v1/orgs/{}/projects", a.org),
            &b.token,
            json!({ "name": "x" }),
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = t
        .call(
            Method::PATCH,
            &format!("/v1/projects/{p}"),
            Some(&b.token),
            Some(json!({ "name": "x" })),
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/projects/{p}"),
            Some(&b.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = t.put_design(p, &b.token, &example(), Some("\"1\"")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // Et la liste de Bob est vide.
    let r = t
        .get(&format!("/v1/orgs/{}/projects", b.org), &b.token)
        .await;
    assert_eq!(r.json["items"], json!([]));
    // Rien n'a bougé chez Ada.
    let r = t.get(&format!("/v1/projects/{p}"), &a.token).await;
    assert_eq!(r.json["name"], "secret");
    assert_eq!(r.json["design_revision"], 1);
    t.cleanup().await;
}

#[tokio::test]
async fn roles_are_enforced() {
    let t = TestApp::new().await;
    let owner = t.user("Ada").await;
    let editor = t.user("Eve").await;
    let viewer = t.user("Vic").await;
    t.add_member(owner.org, editor.id, "editor").await;
    t.add_member(owner.org, viewer.id, "viewer").await;
    let p = t.project(&owner, "app").await;
    assert_eq!(
        t.put_design(p, &owner.token, &example(), None).await.status,
        StatusCode::CREATED
    );

    // Lecteur : lit, n'écrit pas.
    assert_eq!(
        t.get(&format!("/v1/projects/{p}/design"), &viewer.token)
            .await
            .status,
        StatusCode::OK
    );
    let r = t
        .put_design(p, &viewer.token, &example(), Some("\"1\""))
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = t
        .post(
            &format!("/v1/orgs/{}/projects", owner.org),
            &viewer.token,
            json!({ "name": "x" }),
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // Éditeur : écrit, ne supprime pas.
    assert_eq!(
        t.put_design(p, &editor.token, &example(), Some("\"1\""))
            .await
            .status,
        StatusCode::OK
    );
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/projects/{p}"),
            Some(&editor.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // Propriétaire : supprime.
    let r = t
        .call(
            Method::DELETE,
            &format!("/v1/projects/{p}"),
            Some(&owner.token),
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    t.cleanup().await;
}

// ---------- Designs ----------

#[tokio::test]
async fn design_roundtrip_with_revisions() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "app").await;

    let r = t.get(&format!("/v1/projects/{p}/design"), &u.token).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(r.json["error"]["code"], "no_design");

    let r = t.put_design(p, &u.token, &example(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    assert_eq!(r.json["revision"], 1);
    assert_eq!(r.headers[header::ETAG], "\"1\"");

    let r = t.get(&format!("/v1/projects/{p}/design"), &u.token).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.headers[header::ETAG], "\"1\"");
    let original: Value = serde_json::from_str(&example()).unwrap();
    assert_eq!(
        r.json["document"], original,
        "le document relu est identique"
    );
    assert_eq!(r.json["schema_version"], "0.2");

    // L'éditeur qui suit le projet ne reçoit le document que s'il a changé.
    let since = |known: i64| format!("/v1/projects/{p}/design?known={known}");
    let r = t.get(&since(1), &u.token).await;
    assert_eq!((r.status, &r.json["revision"]), (StatusCode::OK, &json!(1)));
    assert!(r.json.get("document").is_none());
    let r = t.get(&since(0), &u.token).await;
    assert_eq!(r.json["document"], original);

    // Écrire sans dire quelle révision on remplace : refusé.
    let r = t.put_design(p, &u.token, &example(), None).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED);
    assert_eq!(r.json["error"]["current_revision"], 1);

    // Avec la bonne révision : accepté.
    let mut changed = original.clone();
    changed["project"] = json!("ShopyLine v2");
    let r = t
        .put_design(p, &u.token, &changed.to_string(), Some("\"1\""))
        .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.json["revision"], 2);

    // Avec une révision dépassée : conflit, rien n'est écrasé.
    let r = t.put_design(p, &u.token, &example(), Some("1")).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED);
    assert_eq!(r.json["error"]["code"], "revision_conflict");
    assert_eq!(r.json["error"]["current_revision"], 2);
    let r = t.get(&format!("/v1/projects/{p}/design"), &u.token).await;
    assert_eq!(r.json["document"]["project"], "ShopyLine v2");

    // If-Match invalide.
    let r = t.put_design(p, &u.token, &example(), Some("abc")).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);

    // Historique.
    let r = t
        .get(&format!("/v1/projects/{p}/design/versions"), &u.token)
        .await;
    let revs: Vec<i64> = r
        .json
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v["revision"].as_i64().unwrap())
        .collect();
    assert_eq!(revs, vec![2, 1]);
    let r = t
        .get(&format!("/v1/projects/{p}/design/versions/1"), &u.token)
        .await;
    assert_eq!(r.json["document"], original);
    let r = t
        .get(&format!("/v1/projects/{p}/design/versions/9"), &u.token)
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    t.cleanup().await;
}

#[tokio::test]
async fn if_match_on_missing_design_is_a_conflict() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "app").await;
    let r = t.put_design(p, &u.token, &example(), Some("\"1\"")).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED);
    t.cleanup().await;
}

#[tokio::test]
async fn invalid_designs_are_refused_with_validator_issues() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "app").await;

    let mut bad: Value = serde_json::from_str(&example()).unwrap();
    bad["screens"][0]["root"]["onClick"] = json!("alert(1)");
    let r = t.put_design(p, &u.token, &bad.to_string(), None).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(r.json["error"]["code"], "invalid_design");
    let codes: Vec<&str> = r.json["error"]["issues"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["code"].as_str().unwrap())
        .collect();
    assert!(codes.contains(&"unknown_field"), "{codes:?}");

    for body in ["{", "[]", "null", "\"x\"", "{\"version\":\"0.1\"}"] {
        let r = t.put_design(p, &u.token, body, None).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    }
    // JSON très imbriqué : refusé sans faire tomber le serveur.
    let deep = "[".repeat(100_000) + &"]".repeat(100_000);
    let r = t.put_design(p, &u.token, &deep, None).await;
    assert!(
        r.status == StatusCode::UNPROCESSABLE_ENTITY || r.status == StatusCode::PAYLOAD_TOO_LARGE
    );

    // Rien n'a été enregistré.
    let r = t.get(&format!("/v1/projects/{p}/design"), &u.token).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    t.cleanup().await;
}

#[tokio::test]
async fn oversized_body_is_refused() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "app").await;
    let big = format!(
        "{{\"version\":\"0.1\",\"project\":\"{}\"}}",
        "x".repeat(3 * 1024 * 1024)
    );
    let r = t.put_design(p, &u.token, &big, None).await;
    assert_eq!(r.status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(r.json["error"]["code"], "payload_too_large");
    t.cleanup().await;
}

#[tokio::test]
async fn design_requires_json_content_type() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "app").await;
    let req = Request::put(format!("/v1/projects/{p}/design"))
        .header(header::AUTHORIZATION, format!("Bearer {}", u.token))
        .body(Body::from(example()))
        .unwrap();
    assert_eq!(t.send(req).await.status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    t.cleanup().await;
}

#[tokio::test]
async fn concurrent_writes_on_same_revision_only_one_wins() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "app").await;
    t.put_design(p, &u.token, &example(), None).await;

    let mut futs = Vec::new();
    for i in 0..8 {
        let mut doc: Value = serde_json::from_str(&example()).unwrap();
        doc["project"] = json!(format!("écriture {i}"));
        let body = doc.to_string();
        let t = &t;
        let tok = u.token.clone();
        futs.push(async move { t.put_design(p, &tok, &body, Some("\"1\"")).await.status });
    }
    let results = futures::future::join_all(futs).await;
    let ok = results.iter().filter(|s| **s == StatusCode::OK).count();
    let conflicts = results
        .iter()
        .filter(|s| **s == StatusCode::PRECONDITION_FAILED)
        .count();
    assert_eq!(ok, 1, "{results:?}");
    assert_eq!(conflicts, 7, "{results:?}");
    let r = t.get(&format!("/v1/projects/{p}/design"), &u.token).await;
    assert_eq!(r.json["revision"], 2);
    t.cleanup().await;
}

#[tokio::test]
async fn concurrent_first_writes_only_one_wins() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "app").await;
    let mut futs = Vec::new();
    for _ in 0..6 {
        let t = &t;
        let tok = u.token.clone();
        futs.push(async move { t.put_design(p, &tok, &example(), None).await.status });
    }
    let results = futures::future::join_all(futs).await;
    let created = results
        .iter()
        .filter(|s| **s == StatusCode::CREATED)
        .count();
    assert_eq!(created, 1, "{results:?}");
    assert!(results.iter().all(|s| *s == StatusCode::CREATED
        || *s == StatusCode::PRECONDITION_FAILED
        || *s == StatusCode::PRECONDITION_REQUIRED));
    t.cleanup().await;
}

#[tokio::test]
async fn history_is_capped() {
    let t = TestApp::with(|c| c.keep_versions = 3).await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "app").await;
    let doc = example();
    t.put_design(p, &u.token, &doc, None).await;
    for rev in 1..6 {
        let r = t
            .put_design(p, &u.token, &doc, Some(&format!("\"{rev}\"")))
            .await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    }
    let r = t
        .get(&format!("/v1/projects/{p}/design/versions"), &u.token)
        .await;
    let revs: Vec<i64> = r
        .json
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v["revision"].as_i64().unwrap())
        .collect();
    assert_eq!(revs, vec![6, 5, 4]);
    let r = t
        .get(
            &format!("/v1/projects/{p}/design/versions?before=6&limit=1"),
            &u.token,
        )
        .await;
    assert_eq!(r.json[0]["revision"], 5);
    t.cleanup().await;
}

#[tokio::test]
async fn deleting_a_project_deletes_its_design_and_history() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "app").await;
    t.put_design(p, &u.token, &example(), None).await;
    t.call(
        Method::DELETE,
        &format!("/v1/projects/{p}"),
        Some(&u.token),
        None,
    )
    .await;
    let n: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM designs) + (SELECT count(*) FROM design_versions)",
    )
    .fetch_one(&t.db)
    .await
    .unwrap();
    assert_eq!(n, 0);
    t.cleanup().await;
}

#[tokio::test]
async fn validate_endpoint_reports_without_saving() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let req = |body: String| {
        Request::post("/v1/validate")
            .header(header::AUTHORIZATION, format!("Bearer {}", u.token))
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(body))
            .unwrap()
    };
    let r = t.send(req(example())).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.json, json!({ "ok": true, "issues": [] }));
    let r = t.send(req("{".into())).await;
    assert_eq!(r.json["ok"], false);
    assert_eq!(r.json["issues"][0]["code"], "invalid_json");
    // Réservé aux comptes.
    let r = t
        .call(Method::POST, "/v1/validate", None, Some(minimal()))
        .await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    t.cleanup().await;
}

// ---------- Limites de débit ----------

#[tokio::test]
async fn rate_limit_per_ip() {
    let t = TestApp::with(|c| {
        c.ip_rate_per_sec = 1;
        c.ip_burst = 3;
    })
    .await;
    let mut codes = Vec::new();
    for _ in 0..5 {
        codes.push(t.call(Method::GET, "/health", None, None).await);
    }
    assert!(codes[..3].iter().all(|r| r.status == StatusCode::OK));
    let limited = &codes[4];
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json["error"]["code"], "rate_limited");
    assert!(limited.headers.contains_key(header::RETRY_AFTER));
    t.cleanup().await;
}

#[tokio::test]
async fn rate_limit_per_user() {
    let t = TestApp::with(|c| {
        c.user_rate_per_sec = 1;
        c.user_burst = 2;
    })
    .await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    assert_eq!(t.get("/v1/me", &a.token).await.status, StatusCode::OK);
    assert_eq!(t.get("/v1/me", &a.token).await.status, StatusCode::OK);
    assert_eq!(
        t.get("/v1/me", &a.token).await.status,
        StatusCode::TOO_MANY_REQUESTS
    );
    // Bob n'est pas pénalisé par Ada.
    assert_eq!(t.get("/v1/me", &b.token).await.status, StatusCode::OK);
    t.cleanup().await;
}

// ---------- Base de données ----------

#[tokio::test]
async fn database_constraints_refuse_absurd_data_even_without_the_api() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let bad = [
        format!(
            "INSERT INTO memberships (org_id, user_id, role) VALUES ('{}', '{}', 'admin')",
            u.org, u.id
        ),
        format!(
            "INSERT INTO projects (org_id, name) VALUES ('{}', '')",
            u.org
        ),
        "INSERT INTO users (display_name) VALUES ('')".to_string(),
        format!(
            "INSERT INTO api_tokens (user_id, name, token_hash, prefix, expires_at) \
             VALUES ('{}', 'x', '\\x00', 'wm_', now() + interval '1 day')",
            u.id
        ),
    ];
    for sql in bad {
        assert!(sqlx::query(&sql).execute(&t.db).await.is_err(), "{sql}");
    }
    // Les migrations se rejouent sans effet.
    wordmobile_server::db::migrate(&t.db).await.unwrap();
    t.cleanup().await;
}

/// Un design 0.1 (sans animations) reste accepté tel quel : le serveur ne
/// réécrit pas les documents, et garde leur version.
#[tokio::test]
async fn design_0_1_is_still_accepted() {
    let t = TestApp::new().await;
    let u = t.user("Ada").await;
    let p = t.project(&u, "ancien").await;
    let mut old: Value = serde_json::from_str(&example()).unwrap();
    old["version"] = json!("0.1");
    // Retire toutes les animations : elles n'existent pas en 0.1.
    fn strip(v: &mut Value) {
        if let Value::Object(m) = v {
            m.remove("motion");
            m.values_mut().for_each(strip);
        } else if let Value::Array(a) = v {
            a.iter_mut().for_each(strip);
        }
    }
    strip(&mut old);
    let r = t.put_design(p, &u.token, &old.to_string(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    assert_eq!(r.json["schema_version"], "0.1");

    // Avec des animations, une 0.1 est refusée (champ inconnu).
    let mut mixed: Value = serde_json::from_str(&example()).unwrap();
    mixed["version"] = json!("0.1");
    let r = t
        .put_design(p, &u.token, &mixed.to_string(), Some("\"1\""))
        .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.json);
    assert_eq!(r.json["error"]["code"], "invalid_design");
    assert!(r.json.to_string().contains("unknown_field"));
}
