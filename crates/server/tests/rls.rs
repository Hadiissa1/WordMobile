//! Sécurité au niveau des lignes : ces tests parlent **directement** à
//! PostgreSQL avec le rôle de l'API (`wordmobile_app`), sans passer par le
//! code Rust des routes. Ils montrent que la base refuse seule l'accès aux
//! données d'une autre équipe, même si le code oubliait une vérification.

mod common;

use common::{example, TestApp};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;
use wordmobile_server::db::begin_as;

struct World {
    t: TestApp,
    a: common::User,
    b: common::User,
    a_project: Uuid,
    b_project: Uuid,
    b_design: Uuid,
}

async fn world() -> World {
    let t = TestApp::new().await;
    let a = t.user("Ada").await;
    let b = t.user("Bob").await;
    let a_project = t.project(&a, "A").await;
    let b_project = t.project(&b, "B").await;
    let r = t.put_design(b_project, &b.token, &example(), None).await;
    assert_eq!(r.status, 201, "{}", r.json);
    let b_design: Uuid = sqlx::query_scalar("SELECT id FROM designs WHERE project_id = $1")
        .bind(b_project)
        .fetch_one(&t.db)
        .await
        .unwrap();
    // Une invitation dans chaque équipe.
    for u in [&a, &b] {
        let r = t
            .post(
                &format!("/v1/orgs/{}/invitations", u.org),
                &u.token,
                serde_json::json!({ "role": "viewer" }),
            )
            .await;
        assert_eq!(r.status, 201, "{}", r.json);
    }
    World {
        t,
        a,
        b,
        a_project,
        b_project,
        b_design,
    }
}

async fn as_user(pool: &PgPool, user: Uuid) -> Transaction<'static, Postgres> {
    begin_as(pool, user).await.unwrap()
}

async fn count(tx: &mut Transaction<'static, Postgres>, sql: &str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(&mut **tx).await.unwrap()
}

fn is_rls_refusal(e: sqlx::Error) -> bool {
    matches!(&e, sqlx::Error::Database(d) if d.code().as_deref() == Some("42501"))
}

#[tokio::test]
async fn api_connections_cannot_bypass_row_security() {
    let w = world().await;
    let (user, superuser, bypass): (String, bool, bool) = sqlx::query_as(
        "SELECT current_user::text, r.rolsuper, r.rolbypassrls
           FROM pg_roles r WHERE r.rolname = current_user",
    )
    .fetch_one(&w.t.app_db)
    .await
    .unwrap();
    assert_eq!(user, "wordmobile_app");
    assert!(!superuser && !bypass);
    // RLS active sur toutes les tables de données.
    let without: Vec<String> = sqlx::query_scalar(
        "SELECT relname::text FROM pg_class
          WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
            AND NOT relrowsecurity AND relname <> '_sqlx_migrations'",
    )
    .fetch_all(&w.t.db)
    .await
    .unwrap();
    assert!(without.is_empty(), "tables sans RLS : {without:?}");
    // L'API n'a aucun droit sur la table des migrations.
    let e = sqlx::query("SELECT * FROM _sqlx_migrations")
        .execute(&w.t.app_db)
        .await
        .unwrap_err();
    assert!(is_rls_refusal(e));
    w.t.cleanup().await;
}

#[tokio::test]
async fn without_a_user_nothing_is_visible() {
    let w = world().await;
    let mut tx = w.t.app_db.begin().await.unwrap();
    for table in [
        "users",
        "organizations",
        "memberships",
        "api_tokens",
        "projects",
        "designs",
        "design_versions",
        "invitations",
    ] {
        let n = count(&mut tx, &format!("SELECT count(*) FROM {table}")).await;
        assert_eq!(n, 0, "{table} visible sans personne connectée");
    }
    w.t.cleanup().await;
}

#[tokio::test]
async fn each_user_reads_only_their_own_team() {
    let w = world().await;
    let mut tx = as_user(&w.t.app_db, w.a.id).await;
    for (table, expected) in [
        ("users", 1),
        ("organizations", 1),
        ("memberships", 1),
        ("api_tokens", 1),
        ("projects", 1),
        ("designs", 0),
        ("design_versions", 0),
        ("invitations", 1),
    ] {
        let n = count(&mut tx, &format!("SELECT count(*) FROM {table}")).await;
        assert_eq!(n, expected, "{table}");
    }
    // Même en visant directement les identifiants de l'autre équipe.
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM projects WHERE id = $1")
        .bind(w.b_project)
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(n, 0);
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM design_versions WHERE design_id = $1")
        .bind(w.b_design)
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(n, 0);
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM users WHERE id = $1")
        .bind(w.b.id)
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert_eq!(n, 0, "on ne voit pas les personnes hors de ses équipes");
    drop(tx);

    // Bob voit bien ses propres données.
    let mut tx = as_user(&w.t.app_db, w.b.id).await;
    assert_eq!(count(&mut tx, "SELECT count(*) FROM designs").await, 1);
    assert_eq!(
        count(&mut tx, "SELECT count(*) FROM design_versions").await,
        1
    );
    drop(tx);
    w.t.cleanup().await;
}

#[tokio::test]
async fn writes_into_another_team_are_refused_by_the_database() {
    let w = world().await;
    let pool = &w.t.app_db;

    // Modifier ou supprimer : aucune ligne touchée.
    let mut tx = as_user(pool, w.a.id).await;
    for sql in [
        "UPDATE projects SET name = 'volé' WHERE id = $1",
        "DELETE FROM projects WHERE id = $1",
        "UPDATE designs SET revision = 99 WHERE project_id = $1",
        "DELETE FROM designs WHERE project_id = $1",
    ] {
        let r = sqlx::query(sql)
            .bind(w.b_project)
            .execute(&mut *tx)
            .await
            .unwrap();
        assert_eq!(r.rows_affected(), 0, "{sql}");
    }
    for sql in [
        "UPDATE organizations SET name = 'volé' WHERE id = $1",
        "DELETE FROM organizations WHERE id = $1",
        "DELETE FROM memberships WHERE org_id = $1",
        "UPDATE memberships SET role = 'viewer' WHERE org_id = $1",
        "UPDATE invitations SET revoked_at = now() WHERE org_id = $1",
    ] {
        let r = sqlx::query(sql)
            .bind(w.b.org)
            .execute(&mut *tx)
            .await
            .unwrap();
        assert_eq!(r.rows_affected(), 0, "{sql}");
    }
    let r = sqlx::query("UPDATE api_tokens SET revoked_at = now() WHERE user_id = $1")
        .bind(w.b.id)
        .execute(&mut *tx)
        .await
        .unwrap();
    assert_eq!(r.rows_affected(), 0);
    tx.commit().await.unwrap();

    // Insérer chez l'autre : refusé (42501).
    let attempts: Vec<(&str, Uuid)> = vec![
        (
            "INSERT INTO projects (org_id, name, created_by) VALUES ($1, 'intrus', $2)",
            w.b.org,
        ),
        (
            "INSERT INTO invitations (org_id, role, token_hash, prefix, created_by, expires_at)
             VALUES ($1, 'owner', decode(repeat('ab', 32), 'hex'), 'wmi_x', $2, now() + interval '1 day')",
            w.b.org,
        ),
        (
            "INSERT INTO design_versions (design_id, revision, document, schema_version, size_bytes, created_by)
             VALUES ($1, 50, '{}', '0.1', 2, $2)",
            w.b_design,
        ),
        (
            "INSERT INTO designs (project_id, document, schema_version, revision, size_bytes, updated_by)
             VALUES ($1, '{}', '0.1', 1, 2, $2)",
            w.b_project,
        ),
    ];
    for (sql, target) in attempts {
        let mut tx = as_user(pool, w.a.id).await;
        let e = sqlx::query(sql)
            .bind(target)
            .bind(w.a.id)
            .execute(&mut *tx)
            .await
            .unwrap_err();
        assert!(is_rls_refusal(e), "{sql}");
    }
    // L'API n'a aucun droit d'écrire directement des adhésions ou des
    // personnes : seules les fonctions contrôlées le font.
    for sql in [
        "INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'owner')",
        "INSERT INTO users (id, display_name) VALUES ($2, $1::text)",
    ] {
        let mut tx = as_user(pool, w.a.id).await;
        let e = sqlx::query(sql)
            .bind(w.b.org)
            .bind(w.a.id)
            .execute(&mut *tx)
            .await
            .unwrap_err();
        assert!(is_rls_refusal(e), "{sql}");
    }

    // Rien n'a changé.
    let name: String = sqlx::query_scalar("SELECT name FROM projects WHERE id = $1")
        .bind(w.b_project)
        .fetch_one(&w.t.db)
        .await
        .unwrap();
    assert_eq!(name, "B");
    let members: i64 = sqlx::query_scalar("SELECT count(*) FROM memberships WHERE org_id = $1")
        .bind(w.b.org)
        .fetch_one(&w.t.db)
        .await
        .unwrap();
    assert_eq!(members, 1);
    w.t.cleanup().await;
}

#[tokio::test]
async fn roles_are_enforced_by_the_database_too() {
    let w = world().await;
    let pool = &w.t.app_db;
    let v = w.t.user("Vera").await;
    let e = w.t.user("Eli").await;
    w.t.add_member(w.a.org, v.id, "viewer").await;
    w.t.add_member(w.a.org, e.id, "editor").await;

    // Lecteur : lit, n'écrit pas.
    let mut tx = as_user(pool, v.id).await;
    assert_eq!(
        count(&mut tx, "SELECT count(*) FROM projects").await,
        1,
        "le lecteur voit le projet"
    );
    let r = sqlx::query("UPDATE projects SET name = 'x' WHERE id = $1")
        .bind(w.a_project)
        .execute(&mut *tx)
        .await
        .unwrap();
    assert_eq!(r.rows_affected(), 0);
    let err = sqlx::query("INSERT INTO projects (org_id, name, created_by) VALUES ($1, 'x', $2)")
        .bind(w.a.org)
        .bind(v.id)
        .execute(&mut *tx)
        .await
        .unwrap_err();
    assert!(is_rls_refusal(err));
    drop(tx);

    // Éditeur : crée et renomme, ne supprime pas, ne gère pas l'équipe.
    let mut tx = as_user(pool, e.id).await;
    let r = sqlx::query("UPDATE projects SET name = 'renommé' WHERE id = $1")
        .bind(w.a_project)
        .execute(&mut *tx)
        .await
        .unwrap();
    assert_eq!(r.rows_affected(), 1);
    for (sql, id) in [
        ("DELETE FROM projects WHERE id = $1", w.a_project),
        ("UPDATE organizations SET name = 'x' WHERE id = $1", w.a.org),
        (
            "UPDATE memberships SET role = 'owner' WHERE org_id = $1",
            w.a.org,
        ),
        ("SELECT 1 FROM invitations WHERE org_id = $1", w.a.org),
    ] {
        let r = sqlx::query(sql).bind(id).execute(&mut *tx).await.unwrap();
        assert_eq!(r.rows_affected(), 0, "{sql}");
    }
    // Un éditeur ne peut pas signer au nom d'un autre.
    let err = sqlx::query("INSERT INTO projects (org_id, name, created_by) VALUES ($1, 'x', $2)")
        .bind(w.a.org)
        .bind(w.a.id)
        .execute(&mut *tx)
        .await
        .unwrap_err();
    assert!(is_rls_refusal(err));
    drop(tx);

    // Déplacer un projet vers une autre équipe : colonne non modifiable.
    let mut tx = as_user(pool, w.a.id).await;
    let err = sqlx::query("UPDATE projects SET org_id = $2 WHERE id = $1")
        .bind(w.a_project)
        .bind(w.b.org)
        .execute(&mut *tx)
        .await
        .unwrap_err();
    assert!(is_rls_refusal(err));
    drop(tx);
    // Ni se désactiver ou changer d'identité par la base.
    let mut tx = as_user(pool, w.a.id).await;
    let err = sqlx::query("UPDATE users SET idp_subject = 'x', idp_issuer = 'y' WHERE id = $1")
        .bind(w.a.id)
        .execute(&mut *tx)
        .await
        .unwrap_err();
    assert!(is_rls_refusal(err));
    // Rendre la connexion avant de fermer le groupe : `close` attend que
    // toutes les connexions soient revenues.
    drop(tx);
    w.t.cleanup().await;
}

#[tokio::test]
async fn the_user_setting_does_not_leak_between_transactions() {
    let w = world().await;
    // Une seule connexion : la transaction suivante la réutilise forcément.
    let mut tx = as_user(&w.t.app_db, w.a.id).await;
    assert_eq!(count(&mut tx, "SELECT count(*) FROM projects").await, 1);
    tx.commit().await.unwrap();
    for _ in 0..5 {
        let mut tx = w.t.app_db.begin().await.unwrap();
        assert_eq!(count(&mut tx, "SELECT count(*) FROM projects").await, 0);
        let who: Option<String> =
            sqlx::query_scalar("SELECT nullif(current_setting('wordmobile.user_id', true), '')")
                .fetch_one(&mut *tx)
                .await
                .unwrap();
        assert_eq!(who, None);
    }
    w.t.cleanup().await;
}

#[tokio::test]
async fn sensitive_functions_are_not_callable_by_everyone() {
    let w = world().await;
    let open: Vec<String> = sqlx::query_scalar(
        "SELECT p.proname::text FROM pg_proc p
          WHERE p.pronamespace = 'public'::regnamespace
            AND p.prosecdef
            AND has_function_privilege('public', p.oid, 'EXECUTE')",
    )
    .fetch_all(&w.t.db)
    .await
    .unwrap();
    assert!(open.is_empty(), "fonctions ouvertes à tous : {open:?}");
    // Toutes ont un chemin de recherche figé.
    let unpinned: Vec<String> = sqlx::query_scalar(
        "SELECT p.proname::text FROM pg_proc p
          WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
            AND NOT coalesce(p.proconfig::text LIKE '%search_path%', false)",
    )
    .fetch_all(&w.t.db)
    .await
    .unwrap();
    assert!(unpinned.is_empty(), "{unpinned:?}");
    w.t.cleanup().await;
}
