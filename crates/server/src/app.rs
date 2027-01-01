//! Construction de l'application : routes et protections communes.

use std::sync::Arc;

use axum::extract::DefaultBodyLimit;
use axum::http::{header, HeaderName, HeaderValue, StatusCode};
use axum::response::Response;
use axum::routing::{get, post, put};
use axum::{middleware, Router};
use sqlx::PgPool;
use tower_http::catch_panic::CatchPanicLayer;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use tower_http::timeout::TimeoutLayer;

use crate::error::ApiError;
use crate::oidc::Verifier;
use crate::ratelimit::{self, Limits};
use crate::routes;
use crate::Config;

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: Arc<Config>,
    pub limits: Arc<Limits>,
    /// Vérificateur des jetons OIDC (absent si OIDC n'est pas réglé).
    pub oidc: Option<Arc<Verifier>>,
    /// Étape 4 : l'IA (absente si `ANTHROPIC_API_KEY` n'est pas réglée).
    pub ai: Option<Arc<crate::ai::Ai>>,
    /// Lien permanent avec GitHub (absent sans GitHub App).
    pub github: Option<Arc<crate::github::GitHub>>,
}

impl AppState {
    pub fn new(db: PgPool, config: Config) -> Self {
        let limits = Limits::new(&config);
        if let Some(url) = &config.redis_url {
            limits.spawn_redis(url.clone());
        }
        let oidc = config.oidc.clone().map(Verifier::new);
        let ai = config.ai.clone().map(|c| {
            let ai = crate::ai::Ai::new(c);
            ai.spawn(db.clone());
            ai
        });
        let github = config
            .github
            .clone()
            .map(|c| Arc::new(crate::github::GitHub::new(c)));
        AppState {
            db,
            config: Arc::new(config),
            limits,
            oidc,
            ai,
            github,
        }
    }
}

const REQUEST_ID: HeaderName = HeaderName::from_static("x-request-id");

/// L'application complète.
pub fn router(state: AppState) -> Router {
    let api = Router::new()
        .route("/me", get(routes::me::me).patch(routes::me::update))
        .route("/me/logout-all", post(routes::me::logout_all))
        .route("/me/audit", get(routes::audit::mine))
        // Étape 15 : mémoire du style, propre à chaque personne.
        .route(
            "/me/style",
            get(routes::style_memory::get).delete(routes::style_memory::forget_all),
        )
        .route(
            "/me/style/decisions/{decision_id}",
            axum::routing::put(routes::style_memory::record).delete(routes::style_memory::undo),
        )
        .route(
            "/me/style/preferences/{family}/{trait}",
            axum::routing::delete(routes::style_memory::forget),
        )
        // Lien permanent avec GitHub (docs/48).
        .route(
            "/me/github",
            get(routes::github::status)
                .post(routes::github::finish)
                .delete(routes::github::unlink),
        )
        .route("/me/github/start", post(routes::github::start))
        .route("/me/github/token", post(routes::github::token))
        .route("/orgs/{org_id}/audit", get(routes::audit::org))
        .route("/orgs", get(routes::orgs::list).post(routes::orgs::create))
        .route(
            "/orgs/{org_id}",
            get(routes::orgs::get)
                .patch(routes::orgs::rename)
                .delete(routes::orgs::delete),
        )
        .route("/orgs/{org_id}/members", get(routes::members::list))
        .route(
            "/orgs/{org_id}/members/{user_id}",
            axum::routing::patch(routes::members::change_role).delete(routes::members::remove),
        )
        .route(
            "/orgs/{org_id}/invitations",
            get(routes::invitations::list).post(routes::invitations::create),
        )
        .route(
            "/orgs/{org_id}/invitations/{invitation_id}",
            axum::routing::delete(routes::invitations::revoke),
        )
        .route("/invitations/look", post(routes::invitations::look))
        .route("/invitations/accept", post(routes::invitations::accept))
        .route(
            "/orgs/{org_id}/projects",
            get(routes::projects::list).post(routes::projects::create),
        )
        // Étape 21 : guides de techno propres à l'équipe.
        .route("/orgs/{org_id}/targets", get(routes::team_targets::list))
        .route(
            "/orgs/{org_id}/targets/{target}",
            put(routes::team_targets::put).delete(routes::team_targets::delete),
        )
        .route(
            "/projects/{project_id}",
            get(routes::projects::get)
                .patch(routes::projects::rename)
                .delete(routes::projects::delete),
        )
        .route(
            "/projects/{project_id}/move",
            post(routes::projects::move_to),
        )
        .route(
            "/projects/{project_id}/design",
            get(routes::designs::get).put(routes::designs::put),
        )
        .route(
            "/projects/{project_id}/design/versions",
            get(routes::designs::list_versions),
        )
        .route(
            "/projects/{project_id}/design/versions/{revision}",
            get(routes::designs::get_version).patch(routes::designs::label_version),
        )
        // Étape 8 : variantes d'un écran, à côté du design.
        .route(
            "/projects/{project_id}/variants",
            get(routes::variants::list).post(routes::variants::create),
        )
        .route(
            "/projects/{project_id}/variants/{variant_id}",
            get(routes::variants::get).delete(routes::variants::delete),
        )
        .route(
            "/projects/{project_id}/project-profile",
            get(routes::project_profiles::get)
                .put(routes::project_profiles::put)
                .delete(routes::project_profiles::delete),
        )
        // Code écrit à la main dans l'éditeur, à côté du design.
        .route(
            "/projects/{project_id}/code",
            get(routes::project_code::get).put(routes::project_code::put),
        )
        // Les photos du projet.
        .route("/projects/{project_id}/photos", get(routes::photos::list))
        .route(
            "/projects/{project_id}/photos/{name}",
            get(routes::photos::get)
                .put(routes::photos::put)
                .delete(routes::photos::delete)
                .layer(DefaultBodyLimit::max(routes::photos::MAX_BYTES)),
        )
        // Étape 19 : exemples de données réelles, à côté du design.
        .route(
            "/projects/{project_id}/sample-data",
            get(routes::sample_data::get)
                .put(routes::sample_data::put)
                .delete(routes::sample_data::delete),
        )
        .route(
            "/projects/{project_id}/captures",
            get(routes::captures::list),
        )
        .route(
            "/projects/{project_id}/captures/{screen_id}/{theme}",
            get(routes::captures::image).delete(routes::captures::delete),
        )
        // Étape 7 : envoi d'une capture avec un billet à usage unique (`wmu_`).
        .route("/captures", post(routes::captures::upload))
        // Étape 20 : contrat de design (écrans validés et images de référence).
        .route(
            "/projects/{project_id}/contract",
            get(routes::contract::list),
        )
        .route(
            "/projects/{project_id}/contract/{screen_id}/{theme}",
            get(routes::contract::image)
                .put(routes::contract::validate)
                .patch(routes::contract::update)
                .delete(routes::contract::delete),
        )
        // Fichiers du contrat, avec un lien temporaire (`wmc_`).
        .route("/contract/{file}", get(routes::contract::download))
        // Étape 11 : aperçu sur un vrai téléphone.
        .route(
            "/projects/{project_id}/phone-preview",
            post(routes::phone_previews::create),
        )
        .route(
            "/projects/{project_id}/phone-preview/{preview_id}",
            get(routes::phone_previews::status)
                .put(routes::phone_previews::update)
                .delete(routes::phone_previews::delete),
        )
        // Étape 18 : demandes dictées sur le téléphone.
        .route(
            "/projects/{project_id}/phone-preview/{preview_id}/requests",
            put(routes::phone_previews::allow_requests),
        )
        .route(
            "/projects/{project_id}/phone-preview/{preview_id}/requests/{request_id}",
            put(routes::phone_previews::answer_request),
        )
        // Lu par le téléphone, avec le secret du QR code (`wmp_`).
        .route("/phone-preview", get(routes::phone_previews::watch))
        .route(
            "/phone-preview/requests",
            post(routes::phone_previews::send_request),
        )
        .route("/phone-preview/photos/{name}", get(routes::photos::watch))
        .route("/validate", post(routes::designs::validate))
        .route(
            "/projects/{project_id}/ai/jobs",
            // Étape 16 : la demande peut porter une capture.
            post(routes::ai::create).layer(DefaultBodyLimit::max(
                state.config.max_body_bytes + routes::ai::MAX_IMAGE_BASE64,
            )),
        )
        .route("/ai/jobs/{job_id}", get(routes::ai::get))
        .route("/ai/usage", get(routes::ai::usage))
        .route(
            "/tokens",
            get(routes::tokens::list).post(routes::tokens::create),
        )
        .route(
            "/tokens/{token_id}",
            axum::routing::delete(routes::tokens::revoke),
        );

    let max_body = state.config.max_body_bytes;
    let timeout = state.config.request_timeout;

    Router::new()
        .route("/health", get(routes::health::live))
        .route("/ready", get(routes::health::ready))
        .nest("/v1", api)
        // Étape 3 : serveur MCP distant (lecture seule) et sa découverte OAuth.
        .route(
            "/mcp",
            post(crate::mcp::post)
                .get(crate::mcp::method_not_allowed)
                .delete(crate::mcp::method_not_allowed),
        )
        .route(
            "/.well-known/oauth-protected-resource",
            get(crate::mcp::resource_metadata),
        )
        .route(
            "/.well-known/oauth-protected-resource/mcp",
            get(crate::mcp::resource_metadata),
        )
        .fallback(|| async { ApiError::not_found("route inconnue") })
        .layer(DefaultBodyLimit::max(max_body))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            ratelimit::limit_by_ip,
        ))
        // Les couches s'appliquent de bas en haut : celles-ci enveloppent tout.
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            timeout,
        ))
        // CORS enveloppe la limite de débit et le délai : un refus 429 ou 408
        // reste lisible par l'éditeur. Les requêtes de contrôle (OPTIONS)
        // sont répondues ici, sans toucher la base.
        .layer(cors(&state.config.cors_origins))
        .layer(middleware::map_response(security_headers))
        .layer(CatchPanicLayer::custom(|_| {
            tracing::error!("panique pendant une requête");
            axum::response::IntoResponse::into_response(ApiError::internal())
        }))
        .layer(PropagateRequestIdLayer::new(REQUEST_ID))
        .layer(middleware::from_fn(crate::telemetry::observe))
        .layer(SetRequestIdLayer::new(REQUEST_ID, MakeRequestUuid))
        .with_state(state)
}

/// Qui peut appeler l'API depuis une page web : seulement les origines
/// listées dans `CORS_ALLOWED_ORIGINS` (l'éditeur). Aucun cookie n'est
/// accepté (`credentials` reste fermé) : l'éditeur envoie son jeton dans
/// `Authorization`, ce qui protège aussi contre les attaques CSRF.
fn cors(origins: &[String]) -> CorsLayer {
    let list: Vec<HeaderValue> = origins
        .iter()
        .filter_map(|o| HeaderValue::from_str(o).ok())
        .collect();
    CorsLayer::new()
        .allow_origin(AllowOrigin::list(list))
        .allow_methods([
            axum::http::Method::GET,
            axum::http::Method::POST,
            axum::http::Method::PUT,
            axum::http::Method::PATCH,
            axum::http::Method::DELETE,
        ])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            header::IF_MATCH,
        ])
        .expose_headers([header::ETAG, header::RETRY_AFTER, REQUEST_ID])
        .max_age(std::time::Duration::from_secs(600))
}

/// En-têtes de sécurité sur toutes les réponses. L'API ne sert que du JSON :
/// rien ne doit être interprété comme une page, affiché dans un cadre, ni
/// gardé en cache.
async fn security_headers(mut res: Response) -> Response {
    let h = res.headers_mut();
    h.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    h.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static("default-src 'none'; frame-ancestors 'none'"),
    );
    h.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("no-referrer"),
    );
    h.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    // F4. HTTPS obligatoire pendant deux ans pour les navigateurs (ignoré en
    // HTTP simple, donc sans effet en local).
    h.insert(
        header::STRICT_TRANSPORT_SECURITY,
        HeaderValue::from_static("max-age=63072000; includeSubDomains"),
    );
    // Aucune fonction du navigateur (caméra, micro, position...) pour l'API.
    h.insert(
        HeaderName::from_static("permissions-policy"),
        HeaderValue::from_static("camera=(), microphone=(), geolocation=(), payment=(), usb=()"),
    );
    // Isolation entre origines : une autre page ne peut ni embarquer ces
    // réponses ni garder un lien vers cette fenêtre.
    h.insert(
        HeaderName::from_static("cross-origin-opener-policy"),
        HeaderValue::from_static("same-origin"),
    );
    h.insert(
        HeaderName::from_static("cross-origin-resource-policy"),
        HeaderValue::from_static("same-origin"),
    );
    h.insert(
        HeaderName::from_static("x-permitted-cross-domain-policies"),
        HeaderValue::from_static("none"),
    );
    res
}
