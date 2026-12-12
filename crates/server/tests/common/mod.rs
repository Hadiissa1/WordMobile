//! Banc d'essai : chaque test reçoit sa propre base PostgreSQL neuve,
//! migrée, détruite à la fin. Les tests peuvent donc tourner en parallèle.
//!
//! Il faut une base accessible par `DATABASE_URL` (voir docs/15). Sans elle,
//! les tests d'intégration échouent avec un message clair.

#![allow(dead_code)]

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use axum::Router;
use http_body_util::BodyExt;
use serde_json::Value;
use sqlx::postgres::PgConnectOptions;
use sqlx::{Connection, Executor, PgConnection, PgPool};
use std::str::FromStr;
use tower::ServiceExt;
use uuid::Uuid;
use wordmobile_server::{admin, db, router, AppState, Config};

pub struct TestApp {
    pub app: Router,
    pub db: PgPool,
    admin_url: String,
    db_name: String,
}

pub struct User {
    pub id: Uuid,
    pub org: Uuid,
    pub token: String,
}

pub struct Res {
    pub status: StatusCode,
    pub headers: axum::http::HeaderMap,
    pub json: Value,
}

fn admin_url() -> String {
    std::env::var("DATABASE_URL").expect(
        "DATABASE_URL manquant : lancez PostgreSQL (docker compose up -d) puis \
         export DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres",
    )
}

impl TestApp {
    pub async fn new() -> Self {
        Self::with(|_| {}).await
    }

    pub async fn with(tune: impl FnOnce(&mut Config)) -> Self {
        let admin_url = admin_url();
        let db_name = format!("wm_test_{}", Uuid::new_v4().simple());
        let mut conn = PgConnection::connect(&admin_url)
            .await
            .expect("connexion admin");
        conn.execute(format!("CREATE DATABASE {db_name}").as_str())
            .await
            .expect("création de la base de test");
        conn.close().await.ok();

        let opts = PgConnectOptions::from_str(&admin_url)
            .unwrap()
            .database(&db_name);
        let mut config = Config::with_database_url(String::new());
        // Débits très larges par défaut : seuls les tests de limite les baissent.
        config.ip_rate_per_sec = 10_000;
        config.ip_burst = 10_000;
        config.user_rate_per_sec = 10_000;
        config.user_burst = 10_000;
        config.db_max_connections = 5;
        tune(&mut config);
        let pool = sqlx::postgres::PgPoolOptions::new()
            .max_connections(config.db_max_connections)
            .connect_with(opts)
            .await
            .expect("connexion à la base de test");
        db::migrate(&pool).await.expect("migrations");
        let app = router(AppState::new(pool.clone(), config));
        TestApp {
            app,
            db: pool,
            admin_url,
            db_name,
        }
    }

    pub async fn user(&self, name: &str) -> User {
        let b = admin::create_user(&self.db, name, 30).await.unwrap();
        User {
            id: b.user_id,
            org: b.org_id,
            token: b.token,
        }
    }

    pub async fn send(&self, req: Request<Body>) -> Res {
        let res = self.app.clone().oneshot(req).await.unwrap();
        let status = res.status();
        let headers = res.headers().clone();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let json = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes).unwrap_or_else(|_| {
                panic!(
                    "réponse non JSON ({status}) : {}",
                    String::from_utf8_lossy(&bytes)
                )
            })
        };
        Res {
            status,
            headers,
            json,
        }
    }

    pub async fn call(
        &self,
        method: Method,
        uri: &str,
        token: Option<&str>,
        body: Option<Value>,
    ) -> Res {
        let mut b = Request::builder().method(method).uri(uri);
        if let Some(t) = token {
            b = b.header(header::AUTHORIZATION, format!("Bearer {t}"));
        }
        let req = match body {
            Some(v) => b
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(v.to_string()))
                .unwrap(),
            None => b.body(Body::empty()).unwrap(),
        };
        self.send(req).await
    }

    pub async fn get(&self, uri: &str, token: &str) -> Res {
        self.call(Method::GET, uri, Some(token), None).await
    }

    pub async fn post(&self, uri: &str, token: &str, body: Value) -> Res {
        self.call(Method::POST, uri, Some(token), Some(body)).await
    }

    /// Enregistre un design (texte brut), avec `If-Match` facultatif.
    pub async fn put_design(
        &self,
        project: Uuid,
        token: &str,
        body: &str,
        if_match: Option<&str>,
    ) -> Res {
        let mut b = Request::builder()
            .method(Method::PUT)
            .uri(format!("/v1/projects/{project}/design"))
            .header(header::AUTHORIZATION, format!("Bearer {token}"))
            .header(header::CONTENT_TYPE, "application/json");
        if let Some(m) = if_match {
            b = b.header(header::IF_MATCH, m);
        }
        self.send(b.body(Body::from(body.to_owned())).unwrap())
            .await
    }

    pub async fn project(&self, user: &User, name: &str) -> Uuid {
        let r = self
            .post(
                &format!("/v1/orgs/{}/projects", user.org),
                &user.token,
                serde_json::json!({ "name": name }),
            )
            .await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
        r.json["id"].as_str().unwrap().parse().unwrap()
    }

    /// Ajoute une personne à une équipe (les invitations arrivent en F3).
    pub async fn add_member(&self, org: Uuid, user: Uuid, role: &str) {
        sqlx::query("INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, $3)")
            .bind(org)
            .bind(user)
            .bind(role)
            .execute(&self.db)
            .await
            .unwrap();
    }

    pub async fn cleanup(self) {
        self.db.close().await;
        let mut conn = PgConnection::connect(&self.admin_url).await.unwrap();
        conn.execute(format!("DROP DATABASE IF EXISTS {} WITH (FORCE)", self.db_name).as_str())
            .await
            .ok();
    }
}

pub fn example() -> String {
    std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../examples/shopyline.wordmobile.json"
    ))
    .unwrap()
}

pub fn minimal() -> Value {
    serde_json::json!({
        "version": "0.1",
        "project": "test",
        "tokens": { "color": {}, "space": [], "radius": {}, "font": { "family": "Inter", "variants": {} } },
        "screens": []
    })
}
