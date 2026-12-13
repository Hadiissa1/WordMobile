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
    /// Connexion d'administration (propriétaire des tables : contourne la
    /// sécurité par ligne), pour préparer et inspecter la base.
    pub db: PgPool,
    /// Connexions de l'API (rôle `wordmobile_app`, règles par ligne actives).
    pub app_db: PgPool,
    /// Réglages de l'application (pour monter une seconde copie).
    pub config: Config,
    /// Limites de débit de la copie principale.
    pub limits: std::sync::Arc<wordmobile_server::ratelimit::Limits>,
    admin_url: String,
    db_name: String,
}

static MIGRATIONS: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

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
            .max_connections(3)
            .connect_with(opts.clone())
            .await
            .expect("connexion à la base de test");
        {
            // Le rôle `wordmobile_app` est commun au serveur PostgreSQL :
            // les tests parallèles migrent chacun leur tour.
            let _guard = MIGRATIONS.lock().await;
            db::migrate(&pool).await.expect("migrations");
        }
        let app_db = db::connect_with(&config, opts)
            .await
            .expect("connexion applicative à la base de test");
        let state = AppState::new(app_db.clone(), config.clone());
        let limits = state.limits.clone();
        let app = router(state);
        TestApp {
            app,
            db: pool,
            app_db,
            config,
            limits,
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

    /// Une seconde copie du serveur, sur la même base et les mêmes réglages
    /// (donc le même Redis s'il y en a un), avec ses propres compteurs en
    /// mémoire.
    pub fn second_copy(&self) -> (Router, std::sync::Arc<wordmobile_server::ratelimit::Limits>) {
        let state = AppState::new(self.app_db.clone(), self.config.clone());
        let limits = state.limits.clone();
        (router(state), limits)
    }

    pub async fn send(&self, req: Request<Body>) -> Res {
        send_to(&self.app, req).await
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

    /// Ajoute directement une personne à une équipe (sans invitation).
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
        // `close` attend le retour de toutes les connexions : si un test
        // garde encore une transaction ouverte, on n'attend pas sans fin,
        // la base est de toute façon supprimée de force juste après.
        let wait = std::time::Duration::from_secs(2);
        let _ = tokio::time::timeout(wait, self.app_db.close()).await;
        let _ = tokio::time::timeout(wait, self.db.close()).await;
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

// ---------- Fournisseur d'identité de test ----------

use jsonwebtoken::jwk::JwkSet;
use jsonwebtoken::{Algorithm, EncodingKey, Header};
use p256::ecdsa::SigningKey;
use p256::pkcs8::EncodePrivateKey;
use wordmobile_server::oidc::{JwksSource, OidcConfig};

pub const ISSUER: &str = "https://idp.test/auth/v1";
pub const AUDIENCE: &str = "authenticated";

/// Un faux fournisseur d'identité : une clé ES256 générée pour le test.
pub struct TestIdp {
    pub kid: String,
    key: EncodingKey,
    pub jwk: Value,
}

impl TestIdp {
    pub fn new(kid: &str) -> Self {
        let sk = SigningKey::random(&mut rand_core::OsRng);
        let der = sk.to_pkcs8_der().unwrap();
        let mut jwk: Value =
            serde_json::from_str(&p256::PublicKey::from(sk.verifying_key()).to_jwk_string())
                .unwrap();
        jwk["kid"] = Value::from(kid);
        jwk["alg"] = Value::from("ES256");
        jwk["use"] = Value::from("sig");
        TestIdp {
            kid: kid.to_owned(),
            key: EncodingKey::from_ec_der(der.as_bytes()),
            jwk,
        }
    }

    pub fn jwks(idps: &[&TestIdp]) -> JwkSet {
        serde_json::from_value(serde_json::json!({
            "keys": idps.iter().map(|i| i.jwk.clone()).collect::<Vec<_>>()
        }))
        .unwrap()
    }

    pub fn config(&self, source: JwksSource) -> OidcConfig {
        OidcConfig {
            issuer: ISSUER.into(),
            audience: AUDIENCE.into(),
            jwks: source,
            algorithms: vec![Algorithm::ES256, Algorithm::RS256],
            trust_email: false,
        }
    }

    /// Jeton signé avec des revendications par défaut, modifiables.
    pub fn token(&self, sub: &str, tune: impl FnOnce(&mut Value)) -> String {
        let now = chrono::Utc::now().timestamp();
        let mut claims = serde_json::json!({
            "iss": ISSUER,
            "aud": AUDIENCE,
            "sub": sub,
            "iat": now,
            "exp": now + 3600,
            "email": format!("{sub}@example.com"),
            "email_verified": true,
            "name": format!("Personne {sub}"),
        });
        tune(&mut claims);
        let mut header = Header::new(Algorithm::ES256);
        header.kid = Some(self.kid.clone());
        jsonwebtoken::encode(&header, &claims, &self.key).unwrap()
    }
}

impl TestApp {
    /// Application avec la connexion OIDC branchée sur `idp` (clés fixes).
    pub async fn with_idp(idp: &TestIdp) -> Self {
        let cfg = idp.config(JwksSource::Static(TestIdp::jwks(&[idp])));
        Self::with(move |c| c.oidc = Some(cfg)).await
    }
}

/// Envoie une requête à une copie donnée du serveur.
pub async fn send_to(app: &Router, req: Request<Body>) -> Res {
    let res = app.clone().oneshot(req).await.unwrap();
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

// ---------- Redis ----------

/// Redis de test (`REDIS_URL`). Sans lui, les tests Redis sont sautés,
/// sauf si `WM_REQUIRE_REDIS=1` (cas de la CI) : ils échouent alors.
pub fn redis_url() -> Option<String> {
    match std::env::var("REDIS_URL") {
        Ok(u) if !u.is_empty() => Some(u),
        _ => {
            assert!(
                std::env::var("WM_REQUIRE_REDIS").as_deref() != Ok("1"),
                "REDIS_URL manquant alors que WM_REQUIRE_REDIS=1"
            );
            eprintln!("REDIS_URL absent : test Redis sauté");
            None
        }
    }
}

impl TestApp {
    /// Application branchée sur Redis, avec un préfixe de clés propre au
    /// test. Attend que Redis soit connecté.
    pub async fn with_redis(url: &str, tune: impl FnOnce(&mut Config)) -> Self {
        let prefix = format!("wmtest:{}:", Uuid::new_v4().simple());
        let url = url.to_owned();
        let t = Self::with(move |c| {
            c.redis_url = Some(url);
            c.redis_prefix = prefix;
            tune(c);
        })
        .await;
        wait_for_redis(&t.limits).await;
        t
    }
}

pub async fn wait_for_redis(limits: &wordmobile_server::ratelimit::Limits) {
    use wordmobile_server::ratelimit::Backend;
    for _ in 0..100 {
        if limits.backend() == Backend::Redis {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    panic!("Redis ne s'est pas connecté");
}
