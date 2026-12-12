//! Construction de l'application : routes et protections communes.

use std::sync::Arc;

use axum::extract::DefaultBodyLimit;
use axum::http::{header, HeaderName, HeaderValue, StatusCode};
use axum::response::Response;
use axum::routing::{get, post};
use axum::{middleware, Router};
use sqlx::PgPool;
use tower_http::catch_panic::CatchPanicLayer;
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use tower_http::timeout::TimeoutLayer;
use tower_http::trace::TraceLayer;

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
}

impl AppState {
    pub fn new(db: PgPool, config: Config) -> Self {
        let limits = Limits::new(&config);
        if let Some(url) = &config.redis_url {
            limits.spawn_redis(url.clone());
        }
        let oidc = config.oidc.clone().map(Verifier::new);
        AppState {
            db,
            config: Arc::new(config),
            limits,
            oidc,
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
        .route("/invitations/accept", post(routes::invitations::accept))
        .route(
            "/orgs/{org_id}/projects",
            get(routes::projects::list).post(routes::projects::create),
        )
        .route(
            "/projects/{project_id}",
            get(routes::projects::get)
                .patch(routes::projects::rename)
                .delete(routes::projects::delete),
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
            get(routes::designs::get_version),
        )
        .route("/validate", post(routes::designs::validate))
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
        .layer(middleware::map_response(security_headers))
        .layer(CatchPanicLayer::custom(|_| {
            tracing::error!("panique pendant une requête");
            axum::response::IntoResponse::into_response(ApiError::internal())
        }))
        .layer(PropagateRequestIdLayer::new(REQUEST_ID))
        .layer(TraceLayer::new_for_http())
        .layer(SetRequestIdLayer::new(REQUEST_ID, MakeRequestUuid))
        .with_state(state)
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
