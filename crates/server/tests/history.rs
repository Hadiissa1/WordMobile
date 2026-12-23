//! Étape 8 : versions nommées et variantes d'un écran.

mod common;

use axum::http::{Method, StatusCode};
use common::{example, Res, TestApp};
use serde_json::{json, Value};
use uuid::Uuid;

/// Les tokens et l'écran d'accueil de l'exemple : un design à un seul écran.
fn home() -> Value {
    let mut d: Value = serde_json::from_str(&example()).unwrap();
    d["screens"].as_array_mut().unwrap().truncate(1);
    d
}

async fn project_with_design(t: &TestApp, user: &common::User) -> Uuid {
    let p = t.project(user, "ShopyLine").await;
    let r = t.put_design(p, &user.token, &example(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    p
}

async fn save(t: &TestApp, p: Uuid, token: &str, revision: i64) {
    let r = t
        .put_design(p, token, &example(), Some(&format!("\"{revision}\"")))
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
}

async fn label(t: &TestApp, p: Uuid, token: &str, revision: i64, label: Value) -> Res {
    t.call(
        Method::PATCH,
        &format!("/v1/projects/{p}/design/versions/{revision}"),
        Some(token),
        Some(json!({ "label": label })),
    )
    .await
}

async fn revisions(t: &TestApp, p: Uuid, token: &str, query: &str) -> Vec<i64> {
    let r = t
        .get(
            &format!("/v1/projects/{p}/design/versions?limit=100{query}"),
            token,
        )
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    r.json
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v["revision"].as_i64().unwrap())
        .collect()
}

#[tokio::test]
async fn a_named_version_survives_pruning_until_its_name_is_removed() {
    let t = TestApp::with(|c| c.keep_versions = 2).await;
    let a = t.user("Hadi").await;
    let p = project_with_design(&t, &a).await;

    let r = label(&t, p, &a.token, 1, json!("  Avant la refonte ")).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.json);
    for rev in 1..=3 {
        save(&t, p, &a.token, rev).await;
    }
    // La 2 est élaguée, la 1 est gardée grâce à son nom.
    assert_eq!(revisions(&t, p, &a.token, "").await, [4, 3, 1]);
    assert_eq!(revisions(&t, p, &a.token, "&named=true").await, [1]);
    let r = t
        .get(&format!("/v1/projects/{p}/design/versions"), &a.token)
        .await;
    assert_eq!(r.json[2]["label"], "Avant la refonte");
    assert_eq!(r.json[2]["author"], "Hadi");
    assert_eq!(r.json[0]["label"], Value::Null);
    let r = t
        .get(&format!("/v1/projects/{p}/design/versions/1"), &a.token)
        .await;
    assert_eq!(r.json["label"], "Avant la refonte");
    assert_eq!(r.json["document"]["screens"][0]["id"], "home");

    // Sans nom, elle part au prochain enregistrement.
    let r = label(&t, p, &a.token, 1, Value::Null).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    save(&t, p, &a.token, 4).await;
    assert_eq!(revisions(&t, p, &a.token, "").await, [5, 4]);

    // Nom refusé, révision inconnue.
    let r = label(&t, p, &a.token, 5, json!("  ")).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    let r = label(&t, p, &a.token, 1, json!("x")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    t.cleanup().await;
}

#[tokio::test]
async fn named_versions_are_bounded() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project_with_design(&t, &a).await;
    sqlx::query(
        "INSERT INTO design_versions (design_id, revision, document, schema_version, size_bytes, label)
         SELECT id, n, document, schema_version, size_bytes, 'v' || n
           FROM designs, generate_series(2, 51) AS n",
    )
    .execute(&t.db)
    .await
    .unwrap();
    let r = label(&t, p, &a.token, 1, json!("de trop")).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "too_many_named_versions");
    // Renommer une version déjà nommée reste possible.
    let r = label(&t, p, &a.token, 2, json!("autre nom")).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.json);
    t.cleanup().await;
}

#[tokio::test]
async fn variants_are_kept_beside_the_design() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project_with_design(&t, &a).await;
    let url = format!("/v1/projects/{p}/variants");

    let mut doc = home();
    doc["screens"][0]["name"] = json!("Accueil dense");
    let r = t
        .post(&url, &a.token, json!({ "name": "Dense", "document": doc }))
        .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    assert_eq!(r.json["screen_id"], "home");
    assert_eq!(r.json["author"], "Hadi");
    let id = r.json["id"].as_str().unwrap().to_owned();

    let r = t.get(&url, &a.token).await;
    assert_eq!(r.json["items"].as_array().unwrap().len(), 1);
    assert_eq!(r.json["items"][0]["name"], "Dense");
    assert!(r.json["items"][0].get("document").is_none());
    let r = t.get(&format!("{url}/{id}"), &a.token).await;
    assert_eq!(r.json["document"], doc);

    // Le design n'a pas bougé : Claude Code lit toujours l'écran retenu.
    let r = t.get(&format!("/v1/projects/{p}/design"), &a.token).await;
    assert_eq!(r.json["revision"], 1);
    assert_ne!(r.json["document"]["screens"][0]["name"], "Accueil dense");

    let del = |id: String| {
        let uri = format!("{url}/{id}");
        let (t, token) = (&t, &a.token);
        async move { t.call(Method::DELETE, &uri, Some(token), None).await.status }
    };
    assert_eq!(del(id.clone()).await, StatusCode::NO_CONTENT);
    assert_eq!(del(id).await, StatusCode::NOT_FOUND);
    let traced: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM audit_log WHERE action = 'screen_variant.deleted'",
    )
    .fetch_one(&t.db)
    .await
    .unwrap();
    assert_eq!(traced, 1);
    t.cleanup().await;
}

#[tokio::test]
async fn bad_variants_are_refused() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = project_with_design(&t, &a).await;
    let url = format!("/v1/projects/{p}/variants");
    let send = |name: &str, document: Value| {
        let body = json!({ "name": name, "document": document });
        let (t, url, token) = (&t, &url, &a.token);
        async move { t.post(url, token, body).await }
    };

    assert_eq!(send(" ", home()).await.status, StatusCode::BAD_REQUEST);

    let mut two = home();
    let mut second = two["screens"][0].clone();
    second["id"] = json!("home-2");
    two["screens"].as_array_mut().unwrap().push(second);
    assert_eq!(send("Deux", two).await.status, StatusCode::BAD_REQUEST);

    let mut broken = home();
    broken["screens"][0]["root"]["style"] = json!({ "bg": "color.absente" });
    let r = send("Cassée", broken).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(r.json["error"]["code"], "invalid_design");

    let mut big = home();
    big["brief"] = json!("x".repeat(19_000));
    let texts: Vec<Value> = (0..30)
        .map(|i| json!({ "id": format!("t{i}"), "type": "text", "content": "x".repeat(19_000) }))
        .collect();
    big["screens"][0]["root"] = json!({ "id": "page", "type": "column", "children": texts });
    let r = send("Énorme", big).await;
    assert_eq!(r.status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(r.json["error"]["code"], "variant_too_large");

    // Borne par projet.
    sqlx::query(
        "INSERT INTO screen_variants (project_id, screen_id, name, document, size_bytes)
         SELECT $1, 'home', 'v' || n, '{}'::jsonb, 2 FROM generate_series(1, 50) AS n",
    )
    .bind(p)
    .execute(&t.db)
    .await
    .unwrap();
    let r = send("De trop", home()).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.json["error"]["code"], "too_many_variants");
    t.cleanup().await;
}

#[tokio::test]
async fn roles_and_teams_are_respected() {
    let t = TestApp::new().await;
    let (a, reader, stranger) = (
        t.user("Hadi").await,
        t.user("Lecteur").await,
        t.user("Autre").await,
    );
    t.add_member(a.org, reader.id, "viewer").await;
    let p = project_with_design(&t, &a).await;
    let url = format!("/v1/projects/{p}/variants");
    let body = json!({ "name": "Dense", "document": home() });
    let r = t.post(&url, &a.token, body.clone()).await;
    let one = format!("{url}/{}", r.json["id"].as_str().unwrap());

    // Un lecteur lit tout et ne change rien.
    assert_eq!(t.get(&one, &reader.token).await.status, StatusCode::OK);
    let refused = [
        t.post(&url, &reader.token, body.clone()).await.status,
        t.call(Method::DELETE, &one, Some(&reader.token), None)
            .await
            .status,
        label(&t, p, &reader.token, 1, json!("x")).await.status,
    ];
    assert_eq!(refused, [StatusCode::FORBIDDEN; 3]);

    // Une autre équipe ne voit rien.
    let hidden = [
        t.get(&url, &stranger.token).await.status,
        t.get(&one, &stranger.token).await.status,
        t.post(&url, &stranger.token, body).await.status,
        t.call(Method::DELETE, &one, Some(&stranger.token), None)
            .await
            .status,
        label(&t, p, &stranger.token, 1, json!("x")).await.status,
    ];
    assert_eq!(hidden, [StatusCode::NOT_FOUND; 5]);
    // Ni la variante d'un projet à travers un autre projet.
    let other = t.project(&stranger, "Ailleurs").await;
    let through = one.replace(&p.to_string(), &other.to_string());
    assert_eq!(
        t.get(&through, &stranger.token).await.status,
        StatusCode::NOT_FOUND
    );
    t.cleanup().await;
}

#[tokio::test]
async fn the_database_enforces_the_same_rules() {
    let t = TestApp::new().await;
    let (a, reader, stranger) = (
        t.user("Hadi").await,
        t.user("Lecteur").await,
        t.user("Autre").await,
    );
    t.add_member(a.org, reader.id, "viewer").await;
    let p = project_with_design(&t, &a).await;
    let r = t
        .post(
            &format!("/v1/projects/{p}/variants"),
            &a.token,
            json!({ "name": "Dense", "document": home() }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED);

    let begin = |user: Uuid| wordmobile_server::db::begin_as(&t.app_db, user);
    for (user, visible) in [(a.id, 1i64), (reader.id, 1), (stranger.id, 0)] {
        let mut tx = begin(user).await.unwrap();
        let n: i64 = sqlx::query_scalar("SELECT count(*) FROM screen_variants")
            .fetch_one(&mut *tx)
            .await
            .unwrap();
        assert_eq!(n, visible);
    }
    for user in [reader.id, stranger.id] {
        let mut tx = begin(user).await.unwrap();
        for sql in [
            "DELETE FROM screen_variants",
            "UPDATE design_versions SET label = 'x'",
        ] {
            let done = sqlx::query(sql).execute(&mut *tx).await.unwrap();
            assert_eq!(done.rows_affected(), 0, "{sql}");
        }
        let e = sqlx::query(
            "INSERT INTO screen_variants (project_id, screen_id, name, document, size_bytes, created_by)
             VALUES ($1, 'home', 'x', '{}', 2, $2)",
        )
        .bind(p)
        .bind(user)
        .execute(&mut *tx)
        .await;
        assert!(e.is_err());
    }
    // Même un éditeur ne réécrit pas une révision ni une variante.
    for sql in [
        "UPDATE design_versions SET document = '{}'",
        "UPDATE screen_variants SET name = 'x'",
    ] {
        let mut tx = begin(a.id).await.unwrap();
        assert!(sqlx::query(sql).execute(&mut *tx).await.is_err(), "{sql}");
    }
    t.cleanup().await;
}
