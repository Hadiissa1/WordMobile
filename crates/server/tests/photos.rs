//! Les photos du projet : importées, rangées sans leurs métadonnées, lues par
//! l'équipe et par le téléphone qui montre l'aperçu (docs/56-photos.md).

mod common;

use axum::body::Body;
use axum::http::{header, HeaderMap, Method, Request, StatusCode};
use common::{Res, TestApp, User};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;
use uuid::Uuid;

const PHOTO: &[u8] = include_bytes!("photos/photo.jpg");
const PNG: &[u8] = include_bytes!("../../../demos/react-native/captures/accueil-clair.png");

fn at(p: Uuid, name: &str) -> String {
    format!("/v1/projects/{p}/photos/{name}")
}

async fn list(t: &TestApp, p: Uuid, token: &str) -> Res {
    t.get(&format!("/v1/projects/{p}/photos"), token).await
}

async fn send(t: &TestApp, uri: &str, token: &str, bytes: &[u8]) -> Res {
    let req = Request::builder()
        .method(Method::PUT)
        .uri(uri)
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .header(header::CONTENT_TYPE, "image/jpeg")
        .body(Body::from(bytes.to_vec()))
        .unwrap();
    t.send(req).await
}

async fn remove(t: &TestApp, uri: &str, token: &str) -> StatusCode {
    t.call(Method::DELETE, uri, Some(token), None).await.status
}

/// L'image, telle que la reçoit le navigateur.
async fn read(t: &TestApp, uri: &str, token: &str) -> (StatusCode, HeaderMap, Vec<u8>) {
    let req = Request::builder()
        .uri(uri)
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .body(Body::empty())
        .unwrap();
    let res = t.app.clone().oneshot(req).await.unwrap();
    let (status, headers) = (res.status(), res.headers().clone());
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, headers, bytes.to_vec())
}

/// La même photo, avec le lieu où elle a été prise.
fn with_place() -> Vec<u8> {
    let place = b"Exif\0\0GPS 48.85 2.35";
    let mut photo = PHOTO[..2].to_vec();
    photo.extend_from_slice(&[0xFF, 0xE1, 0, place.len() as u8 + 2]);
    photo.extend_from_slice(place);
    photo.extend_from_slice(&PHOTO[2..]);
    photo
}

#[tokio::test]
async fn a_photo_is_kept_without_the_place_it_was_taken() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = t.project(&a, "Restaurant").await;
    assert_eq!(list(&t, p, &a.token).await.json["items"], json!([]));

    let pizza = at(p, "pizza-maison.jpg");
    let r = send(&t, &pizza, &a.token, &with_place()).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.json);
    let (status, headers, bytes) = read(&t, &pizza, &a.token).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(bytes, PHOTO);
    assert_eq!(headers[header::CONTENT_TYPE], "image/jpeg");
    assert_eq!(headers[header::CONTENT_DISPOSITION], "attachment");
    assert_eq!(headers[header::X_CONTENT_TYPE_OPTIONS], "nosniff");

    let r = send(&t, &at(p, "logo.png"), &a.token, PNG).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.json);
    let (_, headers, _) = read(&t, &at(p, "logo.png"), &a.token).await;
    assert_eq!(headers[header::CONTENT_TYPE], "image/png");

    let items = list(&t, p, &a.token).await.json["items"].clone();
    assert_eq!(items.as_array().unwrap().len(), 2);
    assert_eq!(items[0]["name"], "pizza-maison.jpg");
    assert_eq!(
        (&items[0]["width"], &items[0]["height"]),
        (&json!(48), &json!(32))
    );
    assert_eq!(items[0]["size_bytes"], PHOTO.len());

    // Le même nom remplace ; l'empreinte est celle de l'envoi.
    let before = items[0]["sha256"].clone();
    send(&t, &pizza, &a.token, PHOTO).await;
    let items = list(&t, p, &a.token).await.json["items"].clone();
    assert_eq!(items.as_array().unwrap().len(), 2);
    let again = items
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["name"] == "pizza-maison.jpg")
        .unwrap();
    assert_ne!(again["sha256"], before);

    assert_eq!(remove(&t, &pizza, &a.token).await, StatusCode::NO_CONTENT);
    assert_eq!(remove(&t, &pizza, &a.token).await, StatusCode::NOT_FOUND);
    assert_eq!(read(&t, &pizza, &a.token).await.0, StatusCode::NOT_FOUND);
    let actions: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM audit_log WHERE action LIKE 'project_photo.%' ORDER BY id",
    )
    .fetch_all(&t.db)
    .await
    .unwrap();
    assert_eq!(
        actions,
        [
            "project_photo.saved",
            "project_photo.saved",
            "project_photo.saved",
            "project_photo.deleted"
        ]
    );
    t.cleanup().await;
}

#[tokio::test]
async fn what_is_not_a_photo_is_refused() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = t.project(&a, "Restaurant").await;
    for (name, bytes) in [
        ("a.jpg", b"<html><script>".as_slice()),
        ("a.jpg", b"".as_slice()),
        // Le nom dit une chose, l'image une autre.
        ("a.jpg", PNG),
        ("a.png", PHOTO),
        ("a.gif", PHOTO),
        ("A.jpg", PHOTO),
        ("-a.jpg", PHOTO),
        (".jpg", PHOTO),
        ("a%20b.jpg", PHOTO),
        ("..%2Fa.jpg", PHOTO),
    ] {
        let r = send(&t, &at(p, name), &a.token, bytes).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{name}");
        assert_eq!(r.json["error"]["code"], "invalid_photo", "{name}");
    }
    let long = format!("{}.jpg", "a".repeat(49));
    let r = send(&t, &at(p, &long), &a.token, PHOTO).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    let r = send(&t, &at(p, "a.jpg"), &a.token, &vec![0; 1024 * 1024 + 1]).await;
    assert_eq!(r.status, StatusCode::PAYLOAD_TOO_LARGE, "{}", r.json);
    assert_eq!(list(&t, p, &a.token).await.json["items"], json!([]));

    for i in 0..40 {
        let r = send(&t, &at(p, &format!("p{i}.jpg")), &a.token, PHOTO).await;
        assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.json);
    }
    let r = send(&t, &at(p, "trop.jpg"), &a.token, PHOTO).await;
    assert_eq!(r.json["error"]["code"], "limit_reached");
    // Remplacer reste possible.
    let r = send(&t, &at(p, "p0.jpg"), &a.token, PHOTO).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    t.cleanup().await;
}

#[tokio::test]
async fn roles_and_teams_are_respected() {
    let t = TestApp::new().await;
    let (a, b) = (t.user("A").await, t.user("B").await);
    let p = t.project(&a, "Restaurant").await;
    let pizza = at(p, "pizza.jpg");
    send(&t, &pizza, &a.token, PHOTO).await;

    // Une autre équipe ne voit rien.
    assert_eq!(list(&t, p, &b.token).await.status, StatusCode::NOT_FOUND);
    assert_eq!(read(&t, &pizza, &b.token).await.0, StatusCode::NOT_FOUND);
    let r = send(&t, &pizza, &b.token, PHOTO).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // Un lecteur lit, mais n'écrit pas.
    t.add_member(a.org, b.id, "viewer").await;
    assert_eq!(read(&t, &pizza, &b.token).await.0, StatusCode::OK);
    let r = send(&t, &pizza, &b.token, PHOTO).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(remove(&t, &pizza, &b.token).await, StatusCode::FORBIDDEN);

    // Deuxième barrière : la base refuse aussi, sans passer par l'API.
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, b.id)
        .await
        .unwrap();
    let gone = sqlx::query("DELETE FROM project_photos WHERE project_id = $1")
        .bind(p)
        .execute(&mut *tx)
        .await
        .unwrap();
    assert_eq!(gone.rows_affected(), 0);
    let forged = sqlx::query(
        "INSERT INTO project_photos (project_id, name, image, width, height, sha256, uploaded_by)
         VALUES ($1, 'b.jpg', 'x', 1, 1, sha256('x'), $2)",
    )
    .bind(p)
    .bind(b.id)
    .execute(&mut *tx)
    .await;
    assert!(forged.is_err());
    t.cleanup().await;
}

/// Ouvre un aperçu dont l'écran montre une photo ; rend le secret du QR code.
async fn phone(t: &TestApp, a: &User, p: Uuid, photo: &str) -> String {
    let document: Value = serde_json::from_str(&common::example()).unwrap();
    let mut shown = json!({ "document": document, "screen_id": "home", "theme": "light" });
    shown["document"]["screens"][0]["root"]["children"]
        .as_array_mut()
        .unwrap()
        .push(json!({
            "id": "ma-photo", "type": "image", "role": "photo", "alt": "Pizza", "src": photo
        }));
    let r = t
        .post(&format!("/v1/projects/{p}/phone-preview"), &a.token, shown)
        .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    r.json["secret"].as_str().unwrap().to_owned()
}

#[tokio::test]
async fn the_phone_reads_only_the_photos_of_the_design_it_shows() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = t.project(&a, "Restaurant").await;
    let other = t.project(&a, "Autre").await;
    for (project, name) in [(p, "pizza.jpg"), (p, "privee.jpg"), (other, "autre.jpg")] {
        send(&t, &at(project, name), &a.token, PHOTO).await;
    }
    let secret = phone(&t, &a, p, "photos/pizza.jpg").await;
    let on_phone = |name: &str| format!("/v1/phone-preview/photos/{name}");

    let (status, headers, bytes) = read(&t, &on_phone("pizza.jpg"), &secret).await;
    assert_eq!((status, bytes.as_slice()), (StatusCode::OK, PHOTO));
    assert_eq!(headers[header::CONTENT_TYPE], "image/jpeg");
    // Dans le dossier mais pas à l'écran, dans un autre projet, ou inconnue.
    for name in ["privee.jpg", "autre.jpg", "rien.jpg", "%25.jpg"] {
        let r = t.get(&on_phone(name), &secret).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{name}");
        assert_eq!(r.json["error"]["code"], "not_found");
    }
    // Le secret du téléphone n'ouvre pas le dossier, et un jeton n'ouvre pas l'aperçu.
    let r = list(&t, p, &secret).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    let r = t.get(&on_phone("pizza.jpg"), &a.token).await;
    assert_eq!(r.json["error"]["code"], "preview_ended");

    sqlx::query("UPDATE phone_previews SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day'")
        .execute(&t.db)
        .await
        .unwrap();
    let r = t.get(&on_phone("pizza.jpg"), &secret).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    assert_eq!(r.json["error"]["code"], "preview_ended");
    t.cleanup().await;
}
