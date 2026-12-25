//! F5 : contrôles de sécurité au démarrage, pour l'hébergement sur Supabase.

mod common;

use common::TestApp;
use wordmobile_server::db;

/// Crée les rôles de l'API REST de Supabase s'ils manquent (ils sont communs
/// à tout le serveur PostgreSQL de test).
async fn supabase_roles(t: &TestApp) {
    for r in ["anon", "authenticated"] {
        let sql = format!(
            "DO $$ BEGIN CREATE ROLE {r} NOLOGIN; \
             EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$"
        );
        sqlx::query(&sql).execute(&t.db).await.unwrap();
    }
}

#[tokio::test]
async fn fresh_database_passes_the_startup_check() {
    let t = TestApp::new().await;
    let e = db::check_deployment(&t.db).await.unwrap();
    assert!(e.is_safe(), "{e:?}");
    t.cleanup().await;
}

#[tokio::test]
async fn supabase_public_api_is_closed_even_if_reopened() {
    let t = TestApp::new().await;
    supabase_roles(&t).await;
    // Comme Supabase le fait par défaut : tout est ouvert à anon/authenticated.
    for sql in [
        "GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated",
        "GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated",
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated",
    ] {
        sqlx::query(sql).execute(&t.db).await.unwrap();
    }
    // Le contrôle de démarrage referme tout...
    let e = db::check_deployment(&t.db).await.unwrap();
    assert!(e.is_safe(), "{e:?}");
    let open: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind = 'r'
            AND (has_table_privilege('anon', c.oid, 'SELECT')
              OR has_table_privilege('authenticated', c.oid, 'SELECT'))",
    )
    .fetch_one(&t.db)
    .await
    .unwrap();
    assert_eq!(open, 0);
    let callable: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND p.proname LIKE 'wm\\_%'
            AND has_function_privilege('anon', p.oid, 'EXECUTE')",
    )
    .fetch_one(&t.db)
    .await
    .unwrap();
    assert_eq!(callable, 0, "aucune fonction wm_ appelable par anon");
    // ... y compris pour une table créée ensuite.
    sqlx::query("CREATE TABLE later_table (id int)")
        .execute(&t.db)
        .await
        .unwrap();
    let later: bool =
        sqlx::query_scalar("SELECT has_table_privilege('anon', 'later_table', 'SELECT')")
            .fetch_one(&t.db)
            .await
            .unwrap();
    assert!(!later, "les droits par défaut ont été retirés");
    // Mais une table sans sécurité par ligne bloque le démarrage.
    let e = db::check_deployment(&t.db).await.unwrap();
    assert_eq!(e.tables_without_rls, vec!["later_table".to_string()]);
    assert!(!e.is_safe());
    t.cleanup().await;
}

#[tokio::test]
async fn a_table_left_open_blocks_startup() {
    let t = TestApp::new().await;
    supabase_roles(&t).await;
    // Une ouverture que la fonction ne peut pas refermer (vue hors de sa
    // portée de droits par défaut) est signalée.
    sqlx::query("GRANT SELECT ON projects TO anon")
        .execute(&t.db)
        .await
        .unwrap();
    // Sans la fonction de fermeture, le contrôle verrait l'ouverture :
    let open: bool = sqlx::query_scalar("SELECT has_table_privilege('anon', 'projects', 'SELECT')")
        .fetch_one(&t.db)
        .await
        .unwrap();
    assert!(open);
    let e = db::check_deployment(&t.db).await.unwrap();
    assert!(e.is_safe(), "la fermeture au démarrage la retire : {e:?}");
    t.cleanup().await;
}

/// Chez Supabase, le rôle de connexion n'est pas superutilisateur : il a créé
/// `wordmobile_app`, l'administre, mais n'a pas reçu le droit de le prendre.
#[tokio::test]
async fn a_login_that_is_not_superuser_can_start() {
    let t = TestApp::new().await;
    let name = format!("wm_login_{}", uuid::Uuid::new_v4().simple());
    for sql in [
        format!("CREATE ROLE {name} LOGIN CREATEROLE PASSWORD 'essai'"),
        format!("GRANT wordmobile_app TO {name} WITH ADMIN TRUE, INHERIT FALSE, SET FALSE"),
        format!("CREATE DATABASE {name} OWNER {name}"),
    ] {
        sqlx::query(&sql).execute(&t.db).await.unwrap();
    }
    let options = (*t.db.connect_options())
        .clone()
        .username(&name)
        .password("essai")
        .database(&name);
    let login = sqlx::PgPool::connect_with(options.clone()).await.unwrap();
    db::migrate(&login).await.unwrap();
    assert!(db::check_deployment(&login).await.unwrap().is_safe());
    let app = db::connect_with(&t.config, options).await;
    let started = app.as_ref().map(|_| ()).map_err(|e| e.to_string());
    if let Ok(app) = app {
        app.close().await;
    }
    login.close().await;
    for sql in [
        format!("DROP DATABASE {name} WITH (FORCE)"),
        format!("DROP OWNED BY {name} CASCADE"),
        format!("DROP ROLE {name}"),
    ] {
        sqlx::query(&sql).execute(&t.db).await.unwrap();
    }
    t.cleanup().await;
    assert_eq!(started, Ok(()));
}
