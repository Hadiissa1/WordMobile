//! Limites de débit, par adresse IP et par compte.
//!
//! Algorithme GCRA : un débit moyen et une rafale autorisée.
//!
//! - **Avec Redis** (`REDIS_URL`, F4) : les compteurs sont partagés entre
//!   toutes les copies du serveur. Un petit script Lua fait le calcul dans
//!   Redis, en une seule opération atomique, avec l'horloge de Redis : deux
//!   copies ne peuvent pas laisser passer chacune leur rafale.
//! - **Sans Redis**, ou si Redis ne répond pas à temps : compteurs en mémoire
//!   (crate `governor`), propres à chaque copie. Le serveur reste protégé et
//!   continue de répondre ; un avertissement est écrit dans les journaux.
//!
//! Les adresses IPv6 sont regroupées par bloc `/64` : un client reçoit
//! souvent tout un bloc et pourrait sinon changer d'adresse à chaque requête.

use std::net::{IpAddr, Ipv6Addr, SocketAddr};
use std::num::NonZeroU32;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::extract::{ConnectInfo, Request, State};
use axum::http::{Extensions, HeaderMap};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use governor::clock::{Clock, DefaultClock};
use governor::{DefaultKeyedRateLimiter, Quota, RateLimiter};
use redis::aio::{ConnectionManager, ConnectionManagerConfig};
use uuid::Uuid;

use crate::error::ApiError;
use crate::{AppState, Config};

/// GCRA dans Redis. Temps en microsecondes, horloge de Redis.
/// Renvoie -1 si la requête passe, sinon le temps d'attente.
const GCRA_LUA: &str = r"
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000000 + tonumber(t[2])
local emission = tonumber(ARGV[1])
local tolerance = tonumber(ARGV[2])
local tat = tonumber(redis.call('GET', KEYS[1]) or now)
if tat < now then tat = now end
local new_tat = tat + emission
local allow_at = new_tat - tolerance
if allow_at > now then
  return allow_at - now
end
redis.call('SET', KEYS[1], string.format('%d', new_tat), 'PX', math.ceil((new_tat - now) / 1000) + 1)
return -1
";

/// Un débit : intervalle entre deux requêtes et tolérance (rafale).
#[derive(Clone, Copy)]
struct Rate {
    emission_us: u64,
    tolerance_us: u64,
}

impl Rate {
    fn new(per_sec: u32, burst: u32) -> Self {
        let emission_us = 1_000_000 / u64::from(per_sec.max(1));
        Rate {
            emission_us: emission_us.max(1),
            tolerance_us: emission_us.max(1) * u64::from(burst.max(1)),
        }
    }
}

struct Shared {
    conn: OnceLock<ConnectionManager>,
    script: redis::Script,
    prefix: String,
    timeout: Duration,
    /// Dernier avertissement « Redis indisponible » (secondes), pour ne pas
    /// remplir les journaux.
    last_warn: AtomicU64,
    /// Redis a-t-il répondu à la dernière demande ?
    healthy: AtomicBool,
}

pub struct Limits {
    ip: DefaultKeyedRateLimiter<IpAddr>,
    user: DefaultKeyedRateLimiter<Uuid>,
    ip_rate: Rate,
    user_rate: Rate,
    shared: Option<Shared>,
    trust_proxy: bool,
    proxy_hops: usize,
}

fn quota(per_sec: u32, burst: u32) -> Quota {
    let per_sec = NonZeroU32::new(per_sec).unwrap_or(NonZeroU32::MIN);
    let burst = NonZeroU32::new(burst).unwrap_or(NonZeroU32::MIN);
    Quota::per_second(per_sec).allow_burst(burst)
}

fn limited(wait: Duration) -> ApiError {
    ApiError::rate_limited(wait.as_secs() + 1)
}

/// Clé de limite d'une adresse : IPv4 entière, IPv6 par bloc /64.
pub fn ip_key(ip: IpAddr) -> IpAddr {
    match ip {
        IpAddr::V4(_) => ip,
        IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return IpAddr::V4(v4);
            }
            let s = v6.segments();
            IpAddr::V6(Ipv6Addr::new(s[0], s[1], s[2], s[3], 0, 0, 0, 0))
        }
    }
}

/// État de Redis, pour `/ready`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Backend {
    /// Pas de Redis réglé : compteurs en mémoire.
    Memory,
    /// Redis répond.
    Redis,
    /// Redis réglé mais injoignable : compteurs en mémoire en attendant.
    RedisDown,
}

impl Backend {
    pub fn as_str(self) -> &'static str {
        match self {
            Backend::Memory => "memory",
            Backend::Redis => "redis",
            Backend::RedisDown => "redis_unavailable",
        }
    }
}

impl Limits {
    pub fn new(config: &Config) -> Arc<Self> {
        let shared = config.redis_url.as_ref().map(|_| Shared {
            conn: OnceLock::new(),
            script: redis::Script::new(GCRA_LUA),
            prefix: config.redis_prefix.clone(),
            timeout: config.redis_timeout,
            last_warn: AtomicU64::new(0),
            healthy: AtomicBool::new(false),
        });
        Arc::new(Limits {
            ip: RateLimiter::keyed(quota(config.ip_rate_per_sec, config.ip_burst)),
            user: RateLimiter::keyed(quota(config.user_rate_per_sec, config.user_burst)),
            ip_rate: Rate::new(config.ip_rate_per_sec, config.ip_burst),
            user_rate: Rate::new(config.user_rate_per_sec, config.user_burst),
            shared,
            trust_proxy: config.trust_proxy,
            proxy_hops: config.proxy_hops.max(1),
        })
    }

    /// Connecte Redis en tâche de fond, en réessayant jusqu'au succès. En
    /// attendant, les compteurs en mémoire protègent le serveur. Une fois
    /// connecté, le gestionnaire se reconnecte seul après une coupure.
    pub fn spawn_redis(self: &Arc<Self>, url: String) {
        if self.shared.is_none() {
            return;
        }
        let me = Arc::clone(self);
        tokio::spawn(async move {
            let client = match redis::Client::open(url) {
                Ok(c) => c,
                Err(_) => {
                    // L'URL est un secret : on ne l'écrit pas.
                    tracing::error!("REDIS_URL invalide : limites en mémoire seulement");
                    return;
                }
            };
            let Some(shared) = &me.shared else { return };
            let cfg = ConnectionManagerConfig::new()
                .set_connection_timeout(Some(Duration::from_secs(3)))
                .set_response_timeout(Some(shared.timeout));
            let mut delay = Duration::from_millis(200);
            loop {
                match ConnectionManager::new_with_config(client.clone(), cfg.clone()).await {
                    Ok(conn) => {
                        let _ = shared.conn.set(conn);
                        shared.healthy.store(true, Ordering::Relaxed);
                        tracing::info!("limites de débit partagées dans Redis");
                        return;
                    }
                    Err(e) => {
                        me.warn_redis(&e);
                        tokio::time::sleep(delay).await;
                        delay = (delay * 2).min(Duration::from_secs(10));
                    }
                }
            }
        });
    }

    /// Où sont les compteurs en ce moment.
    pub fn backend(&self) -> Backend {
        match &self.shared {
            None => Backend::Memory,
            Some(s) if s.conn.get().is_some() && s.healthy.load(Ordering::Relaxed) => {
                Backend::Redis
            }
            Some(_) => Backend::RedisDown,
        }
    }

    fn warn_redis(&self, e: &dyn std::fmt::Display) {
        let Some(shared) = &self.shared else { return };
        shared.healthy.store(false, Ordering::Relaxed);
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let last = shared.last_warn.load(Ordering::Relaxed);
        if now >= last + 30
            && shared
                .last_warn
                .compare_exchange(last, now, Ordering::Relaxed, Ordering::Relaxed)
                .is_ok()
        {
            tracing::warn!(error = %e, "Redis indisponible : limites en mémoire en attendant");
        }
    }

    /// Demande à Redis. `None` : Redis absent ou en panne (on se rabat alors
    /// sur la mémoire).
    async fn check_shared(&self, key: String, rate: Rate) -> Option<Result<(), ApiError>> {
        let shared = self.shared.as_ref()?;
        let mut conn = shared.conn.get()?.clone();
        let mut invocation = shared.script.key(format!("{}{key}", shared.prefix));
        invocation.arg(rate.emission_us).arg(rate.tolerance_us);
        let call = invocation.invoke_async::<i64>(&mut conn);
        match tokio::time::timeout(shared.timeout, call).await {
            Ok(Ok(wait)) => {
                shared.healthy.store(true, Ordering::Relaxed);
                if wait < 0 {
                    Some(Ok(()))
                } else {
                    Some(Err(limited(Duration::from_micros(wait as u64))))
                }
            }
            Ok(Err(e)) => {
                self.warn_redis(&e);
                None
            }
            Err(_) => {
                self.warn_redis(&"délai dépassé");
                None
            }
        }
    }

    pub async fn check_ip(&self, ip: IpAddr) -> Result<(), ApiError> {
        let ip = ip_key(ip);
        if let Some(r) = self.check_shared(format!("rl:ip:{ip}"), self.ip_rate).await {
            return r;
        }
        self.ip
            .check_key(&ip)
            .map_err(|nu| limited(nu.wait_time_from(DefaultClock::default().now())))
    }

    pub async fn check_user(&self, user: Uuid) -> Result<(), ApiError> {
        if let Some(r) = self
            .check_shared(format!("rl:user:{user}"), self.user_rate)
            .await
        {
            return r;
        }
        self.user
            .check_key(&user)
            .map_err(|nu| limited(nu.wait_time_from(DefaultClock::default().now())))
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
    pub fn client_ip(&self, headers: &HeaderMap, extensions: &Extensions) -> Option<IpAddr> {
        if self.trust_proxy {
            // Toutes les adresses, dans l'ordre, même réparties sur
            // plusieurs en-têtes ; on prend la n-ième en partant de la droite.
            let chain: Vec<&str> = headers
                .get_all("x-forwarded-for")
                .iter()
                .filter_map(|v| v.to_str().ok())
                .flat_map(|v| v.split(','))
                .map(str::trim)
                .collect();
            let chosen: Option<IpAddr> = chain
                .len()
                .checked_sub(self.proxy_hops)
                .and_then(|i| chain.get(i))
                .and_then(|v| v.parse().ok());
            // Pour régler TRUST_PROXY_HOPS au déploiement (docs/16) ; niveau
            // debug, donc absent des journaux en temps normal.
            tracing::debug!(?chain, ?chosen, hops = self.proxy_hops, "X-Forwarded-For");
            if let Some(ip) = chosen {
                return Some(ip);
            }
        }
        extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|ConnectInfo(addr)| addr.ip())
    }
}

/// Intergiciel : refuse avec 429 au-delà du débit permis pour l'IP.
pub async fn limit_by_ip(State(state): State<AppState>, req: Request, next: Next) -> Response {
    // Sans adresse connue (tests en mémoire), on regroupe sous 0.0.0.0.
    let ip = state
        .limits
        .client_ip(req.headers(), req.extensions())
        .unwrap_or(IpAddr::from([0, 0, 0, 0]));
    if let Err(e) = state.limits.check_ip(ip).await {
        return e.into_response();
    }
    next.run(req).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ipv6_grouped_by_64() {
        let a: IpAddr = "2001:db8:1:2:aaaa::1".parse().unwrap();
        let b: IpAddr = "2001:db8:1:2:ffff::9".parse().unwrap();
        let c: IpAddr = "2001:db8:1:3::1".parse().unwrap();
        assert_eq!(ip_key(a), ip_key(b));
        assert_ne!(ip_key(a), ip_key(c));
        let v4: IpAddr = "203.0.113.7".parse().unwrap();
        assert_eq!(ip_key(v4), v4);
        let mapped: IpAddr = "::ffff:203.0.113.7".parse().unwrap();
        assert_eq!(ip_key(mapped), v4);
    }

    #[test]
    fn rate_tolerance_matches_burst() {
        let r = Rate::new(10, 40);
        assert_eq!(r.emission_us, 100_000);
        assert_eq!(r.tolerance_us, 4_000_000);
    }
}
