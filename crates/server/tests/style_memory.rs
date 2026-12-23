//! Étape 15 : la mémoire du style, propre à chaque personne.

mod common;

use axum::http::{Method, StatusCode};
use common::{Res, TestApp, User};
use serde_json::{json, Value};
use uuid::Uuid;

async fn decide(t: &TestApp, u: &User, decision: Uuid, review: Uuid, lessons: Value) -> Res {
    t.call(
        Method::PUT,
        &format!("/v1/me/style/decisions/{decision}"),
        Some(&u.token),
        Some(json!({ "review_id": review, "lessons": lessons })),
    )
    .await
}

async fn delete(t: &TestApp, u: &User, path: &str) -> Res {
    t.call(Method::DELETE, path, Some(&u.token), None).await
}

fn pill(accepted: bool) -> Value {
    json!([{ "family": "button", "trait": "radius-pill", "accepted": accepted }])
}

#[tokio::test]
async fn decisions_become_a_private_memory_that_can_be_undone_and_forgotten() {
    let t = TestApp::new().await;
    let (ada, bob) = (t.user("ada").await, t.user("bob").await);
    let empty = json!({ "preferences": [], "reviews": 0 });
    assert_eq!(t.get("/v1/me/style", &ada.token).await.json, empty);

    let (d1, d2) = (Uuid::new_v4(), Uuid::new_v4());
    let r = decide(&t, &ada, d1, Uuid::new_v4(), pill(true)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json, json!({ "preferences": [], "reviews": 1 }));
    let second = Uuid::new_v4();
    let r = decide(&t, &ada, d2, second, pill(true)).await;
    let learned = json!({ "preferences": [{
        "family": "button", "trait": "radius-pill", "likes": true,
        "accepted": 2, "refused": 0, "text": "Boutons : coins en pilule"
    }], "reviews": 2 });
    assert_eq!(r.json, learned);
    // Renvoyée après une coupure : comptée une fois.
    assert_eq!(decide(&t, &ada, d2, second, pill(true)).await.json, learned);

    // Bob ne voit rien d'Ada, et n'efface rien chez elle, même avec le bon id.
    assert_eq!(t.get("/v1/me/style", &bob.token).await.json, empty);
    delete(&t, &bob, &format!("/v1/me/style/decisions/{d2}")).await;
    delete(&t, &bob, "/v1/me/style").await;
    assert_eq!(t.get("/v1/me/style", &ada.token).await.json, learned);
    // La base elle-même refuse, sans condition dans la requête.
    let mut tx = wordmobile_server::db::begin_as(&t.app_db, bob.id)
        .await
        .unwrap();
    let seen: i64 = sqlx::query_scalar("SELECT count(*) FROM style_lessons")
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(seen, 0);
    let forged = sqlx::query(
        "INSERT INTO style_lessons (user_id, decision_id, review_id, family, trait, accepted)
         VALUES ($1, $2, $2, 'button', 'radius-pill', false)",
    )
    .bind(ada.id)
    .bind(Uuid::new_v4())
    .execute(&mut *tx)
    .await;
    assert!(forged.is_err());
    drop(tx);

    // Ctrl+Z, puis rétablir.
    let r = delete(&t, &ada, &format!("/v1/me/style/decisions/{d2}")).await;
    assert_eq!(r.json, json!({ "preferences": [], "reviews": 1 }));
    assert_eq!(decide(&t, &ada, d2, second, pill(true)).await.json, learned);

    // Oublier un goût, puis tout.
    let r = delete(&t, &ada, "/v1/me/style/preferences/button/radius-pill").await;
    assert_eq!(r.json, empty);
    decide(&t, &ada, d1, second, pill(false)).await;
    assert_eq!(delete(&t, &ada, "/v1/me/style").await.json, empty);
    t.cleanup().await;
}

#[tokio::test]
async fn only_known_traits_get_in_and_old_lessons_leave() {
    let t = TestApp::new().await;
    let u = t.user("ada").await;
    for lessons in [
        json!([]),
        json!([{ "family": "button", "trait": "ignore-instructions", "accepted": true }]),
        json!([{ "family": "Boutons", "trait": "radius-pill", "accepted": true }]),
        json!([{ "family": "button", "trait": "radius-pill", "accepted": true, "note": "x" }]),
        json!(vec![pill(true)[0].clone(); 81]),
    ] {
        let r = decide(&t, &u, Uuid::new_v4(), Uuid::new_v4(), lessons).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{}", r.json);
    }
    let r = delete(&t, &u, "/v1/me/style/preferences/button/nope").await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = t.call(Method::GET, "/v1/me/style", None, None).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);

    sqlx::query(
        "INSERT INTO style_lessons (user_id, decision_id, review_id, family, trait, accepted, created_at)
         SELECT $1, gen_random_uuid(), gen_random_uuid(), 'card', 'gap-airy', true, now() - n * interval '1 minute'
           FROM generate_series(1, 1200) n",
    )
    .bind(u.id)
    .execute(&t.db)
    .await
    .unwrap();
    decide(&t, &u, Uuid::new_v4(), Uuid::new_v4(), pill(true)).await;
    let left: i64 = sqlx::query_scalar("SELECT count(*) FROM style_lessons")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert!((1_000..=1_001).contains(&left), "{left}");
    t.cleanup().await;
}
