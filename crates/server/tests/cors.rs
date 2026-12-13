//! CORS (étape 2) : seules les pages de l'éditeur, listées dans
//! `CORS_ALLOWED_ORIGINS`, peuvent appeler l'API depuis un navigateur.

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::TestApp;

const EDITOR: &str = "https://app.wordmobile.example";

async fn app() -> TestApp {
    TestApp::with(|c| c.cors_origins = vec![EDITOR.into(), "http://localhost:5173".into()]).await
}

fn preflight(origin: &str, method: &str, headers: &str) -> Request<Body> {
    Request::builder()
        .method(Method::OPTIONS)
        .uri("/v1/projects/00000000-0000-0000-0000-000000000000/design")
        .header(header::ORIGIN, origin)
        .header(header::ACCESS_CONTROL_REQUEST_METHOD, method)
        .header(header::ACCESS_CONTROL_REQUEST_HEADERS, headers)
        .body(Body::empty())
        .unwrap()
}

#[tokio::test]
async fn preflight_from_the_editor_is_allowed() {
    let t = app().await;
    let r = t
        .send(preflight(
            EDITOR,
            "PUT",
            "authorization,content-type,if-match",
        ))
        .await;
    assert!(r.status.is_success(), "{}", r.status);
    let h = &r.headers;
    assert_eq!(h[header::ACCESS_CONTROL_ALLOW_ORIGIN], EDITOR);
    let methods = h[header::ACCESS_CONTROL_ALLOW_METHODS].to_str().unwrap();
    assert!(methods.contains("PUT"), "{methods}");
    let allowed = h[header::ACCESS_CONTROL_ALLOW_HEADERS]
        .to_str()
        .unwrap()
        .to_ascii_lowercase();
    for name in ["authorization", "content-type", "if-match"] {
        assert!(allowed.contains(name), "{allowed}");
    }
    // Jamais de cookies : l'éditeur envoie un jeton.
    assert!(h.get(header::ACCESS_CONTROL_ALLOW_CREDENTIALS).is_none());
    assert_eq!(h[header::ACCESS_CONTROL_MAX_AGE], "600");
}

#[tokio::test]
async fn unknown_sites_get_no_permission() {
    let t = app().await;
    for origin in [
        "https://evil.example",
        "https://app.wordmobile.example.evil.example",
        "http://app.wordmobile.example",
        "null",
    ] {
        let r = t.send(preflight(origin, "GET", "authorization")).await;
        assert!(
            r.headers.get(header::ACCESS_CONTROL_ALLOW_ORIGIN).is_none(),
            "{origin} ne doit pas être autorisée"
        );
    }
}

#[tokio::test]
async fn without_setting_no_site_is_allowed() {
    let t = TestApp::new().await;
    let r = t.send(preflight(EDITOR, "GET", "authorization")).await;
    assert!(r.headers.get(header::ACCESS_CONTROL_ALLOW_ORIGIN).is_none());
}

#[tokio::test]
async fn real_responses_expose_etag_to_the_editor() {
    let t = app().await;
    let u = t.user("Ada").await;
    let created = t
        .call(
            Method::POST,
            &format!("/v1/orgs/{}/projects", u.org),
            Some(&u.token),
            Some(serde_json::json!({ "name": "Essai" })),
        )
        .await;
    let id = created.json["id"].as_str().unwrap().to_string();
    let doc: serde_json::Value =
        serde_json::from_str(include_str!("../../../examples/shopyline.wordmobile.json")).unwrap();
    let req = Request::builder()
        .method(Method::PUT)
        .uri(format!("/v1/projects/{id}/design"))
        .header(header::ORIGIN, EDITOR)
        .header(header::AUTHORIZATION, format!("Bearer {}", u.token))
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(doc.to_string()))
        .unwrap();
    let r = t.send(req).await;
    assert_eq!(r.status, StatusCode::CREATED);
    assert_eq!(r.headers[header::ACCESS_CONTROL_ALLOW_ORIGIN], EDITOR);
    let exposed = r.headers[header::ACCESS_CONTROL_EXPOSE_HEADERS]
        .to_str()
        .unwrap()
        .to_ascii_lowercase();
    assert!(exposed.contains("etag"), "{exposed}");
    assert!(exposed.contains("retry-after"), "{exposed}");
    // Les en-têtes de sécurité restent là.
    assert_eq!(r.headers[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
}

#[tokio::test]
async fn errors_stay_readable_by_the_editor() {
    let t = app().await;
    let req = Request::builder()
        .uri("/v1/me")
        .header(header::ORIGIN, EDITOR)
        .body(Body::empty())
        .unwrap();
    let r = t.send(req).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    assert_eq!(r.headers[header::ACCESS_CONTROL_ALLOW_ORIGIN], EDITOR);
}

#[tokio::test]
async fn rate_limited_answers_carry_cors_headers() {
    let t = TestApp::with(|c| {
        c.cors_origins = vec![EDITOR.into()];
        c.ip_rate_per_sec = 1;
        c.ip_burst = 1;
    })
    .await;
    let mut last = StatusCode::OK;
    let mut headers = None;
    for _ in 0..5 {
        let req = Request::builder()
            .uri("/v1/me")
            .header(header::ORIGIN, EDITOR)
            .body(Body::empty())
            .unwrap();
        let r = t.send(req).await;
        last = r.status;
        headers = Some(r.headers);
        if last == StatusCode::TOO_MANY_REQUESTS {
            break;
        }
    }
    assert_eq!(last, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(
        headers.unwrap()[header::ACCESS_CONTROL_ALLOW_ORIGIN],
        EDITOR
    );
}
