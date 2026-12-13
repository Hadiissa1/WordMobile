//! Point d'entrée du serveur WordMobile.
//!
//! ```text
//! wordmobile-server serve                 # lance l'API (applique les migrations)
//! wordmobile-server migrate               # applique seulement les migrations
//! wordmobile-server create-user <nom>     # crée un compte + un jeton
//! ```

use std::net::SocketAddr;
use std::process::ExitCode;

use wordmobile_server::{admin, db, router, AppState, Config};

#[tokio::main]
async fn main() -> ExitCode {
    let telemetry = wordmobile_server::telemetry::init();

    let args: Vec<String> = std::env::args().skip(1).collect();
    let code = match run(&args).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("erreur : {e}");
            ExitCode::FAILURE
        }
    };
    // Envoie les dernières traces et métriques avant de quitter.
    telemetry.shutdown();
    code
}

async fn run(args: &[String]) -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::from_env()?;
    match args.first().map(String::as_str) {
        Some("serve") | None => serve(config).await,
        Some("migrate") => {
            let pool = db::connect_admin(&config).await?;
            db::migrate(&pool).await?;
            println!("migrations appliquées");
            Ok(())
        }
        Some("create-user") => {
            let name = args.get(1).ok_or("usage : create-user <nom>")?;
            let pool = db::connect_admin(&config).await?;
            db::migrate(&pool).await?;
            let b = admin::create_user(&pool, name, 90).await?;
            println!("compte    : {}", b.user_id);
            println!("équipe    : {}", b.org_id);
            println!("jeton     : {}", b.token);
            println!("(le jeton n'est affiché qu'une fois ; il expire dans 90 jours)");
            Ok(())
        }
        Some(other) => Err(format!("commande inconnue : {other}").into()),
    }
}

async fn serve(config: Config) -> Result<(), Box<dyn std::error::Error>> {
    tracing::info!(?config, "démarrage");
    // Migrations avec le rôle de connexion, puis l'API avec le rôle
    // restreint `wordmobile_app` (sécurité au niveau des lignes).
    {
        let admin = db::connect_admin(&config).await?;
        db::migrate(&admin).await?;
        let exposure = db::check_deployment(&admin).await?;
        admin.close().await;
        if !exposure.is_safe() {
            tracing::error!(?exposure, "base mal protégée : démarrage refusé");
            return Err("base mal protégée (voir le journal) : démarrage refusé".into());
        }
    }
    // Profils de cible (étape 3) : lus et vérifiés maintenant, pour qu'un
    // profil invalide empêche le démarrage au lieu d'échouer sur une requête.
    let targets: Vec<&str> = wordmobile_profiles::builtin()
        .iter()
        .map(|p| p.id.as_str())
        .collect();
    tracing::info!(?targets, "profils de cible");
    let pool = db::connect(&config).await?;
    let bind = config.bind;
    let state = AppState::new(pool.clone(), config);
    state.limits.spawn_cleanup();
    let app = router(state);
    let listener = tokio::net::TcpListener::bind(bind).await?;
    tracing::info!(%bind, "à l'écoute");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown())
    .await?;
    pool.close().await;
    tracing::info!("arrêt propre");
    Ok(())
}

/// Arrêt propre sur Ctrl-C ou SIGTERM (envoyé par l'hébergeur avant un
/// redéploiement) : les requêtes en cours se terminent.
async fn shutdown() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let term = async {
        if let Ok(mut s) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            s.recv().await;
        }
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = term => {},
    }
}
