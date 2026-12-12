//! Limites de débit, par adresse IP et par compte.
//!
//! Algorithme GCRA (crate `governor`) : un débit moyen et une rafale
//! autorisée. Les compteurs sont en mémoire, donc propres à chaque copie du
//! serveur. Quand il y aura plusieurs copies, ils passeront dans Redis (F4) ;
//! la bordure (CDN/WAF) ajoutera sa propre limite par IP.

use std::net::{IpAddr, SocketAddr};
use std::num::NonZeroU32;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::{ConnectInfo, Request, State};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use governor::clock::{Clock, DefaultClock};
use governor::{DefaultKeyedRateLimiter, Quota, RateLimiter};
use uuid::Uuid;

use crate::error::ApiError;
use crate::{AppState, Config};

pub struct Limits {
    ip: DefaultKeyedRateLimiter<IpAddr>,
    user: DefaultKeyedRateLimiter<Uuid>,
    trust_proxy: bool,
}

fn quota(per_sec: u32, burst: u32) -> Quota {
    let per_sec = NonZeroU32::new(per_sec).unwrap_or(NonZeroU32::MIN);
    let burst = NonZeroU32::new(burst).unwrap_or(NonZeroU32::MIN);
    Quota::per_second(per_sec).allow_burst(burst)
}

impl Limits {
    pub fn new(config: &Config) -> Arc<Self> {
        Arc::new(Limits {
            ip: RateLimiter::keyed(quota(config.ip_rate_per_sec, config.ip_burst)),
            user: RateLimiter::keyed(quota(config.user_rate_per_sec, config.user_burst)),
            trust_proxy: config.trust_proxy,
        })
    }

    pub fn check_ip(&self, ip: IpAddr) -> Result<(), ApiError> {
        self.ip.check_key(&ip).map_err(|nu| {
            ApiError::rate_limited(nu.wait_time_from(DefaultClock::default().now()).as_secs() + 1)
        })
    }

    pub fn check_user(&self, user: Uuid) -> Result<(), ApiError> {
        self.user.check_key(&user).map_err(|nu| {
            ApiError::rate_limited(nu.wait_time_from(DefaultClock::default().now()).as_secs() + 1)
        })
    }

    /// Oublie les clés inactives, pour que la mémoire ne grossisse pas.
    pub fn cleanup(&self) {
        self.ip.retain_recent();
        self.user.retain_recent();
        self.ip.shrink_to_fit();
        self.user.shrink_to_fit();
    }

    /// Lance le nettoyage périodique en tâche de fond.
    pub fn spawn_cleanup(self: &Arc<Self>) {
        let me = Arc::clone(self);
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(Duration::from_secs(60));
            loop {
                tick.tick().await;
                me.cleanup();
            }
        });
    }

    /// Adresse du client. Derrière un proxy de confiance, c'est la dernière
    /// adresse de `X-Forwarded-For` (celle ajoutée par le proxy lui-même ;
    /// les précédentes peuvent être inventées par le client).
    fn client_ip(&self, req: &Request) -> Option<IpAddr> {
        if self.trust_proxy {
            if let Some(ip) = req
                .headers()
                .get_all("x-forwarded-for")
                .iter()
                .next_back()
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.rsplit(',').next())
                .and_then(|v| v.trim().parse().ok())
            {
                return Some(ip);
            }
        }
        req.extensions()
            .get::<ConnectInfo<SocketAddr>>()
            .map(|ConnectInfo(addr)| addr.ip())
    }
}

/// Intergiciel : refuse avec 429 au-delà du débit permis pour l'IP.
pub async fn limit_by_ip(State(state): State<AppState>, req: Request, next: Next) -> Response {
    // Sans adresse connue (tests en mémoire), on regroupe sous 0.0.0.0.
    let ip = state
        .limits
        .client_ip(&req)
        .unwrap_or(IpAddr::from([0, 0, 0, 0]));
    if let Err(e) = state.limits.check_ip(ip) {
        return e.into_response();
    }
    next.run(req).await
}
