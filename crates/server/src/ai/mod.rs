//! Étape 4 : l'IA génère des écrans et restyle un écran ou une zone.
//!
//! Chemin d'une demande :
//!
//! 1. l'éditeur envoie `POST /v1/projects/{id}/ai/jobs` ; l'API vérifie la
//!    demande, le rôle et les quotas, puis l'ajoute à la file (table
//!    `ai_jobs`, migration `0005`) et répond tout de suite `202` ;
//! 2. un **worker** (tâche de fond du serveur) prend la demande, appelle
//!    Claude, vérifie la réponse ([`task::check`]) et écrit la proposition ;
//! 3. l'éditeur lit `GET /v1/ai/jobs/{id}` jusqu'à la fin, puis montre la
//!    proposition, que la personne garde ou annule.
//!
//! Le serveur n'écrit **jamais** le design lui-même : la proposition passe
//! par l'éditeur et par l'enregistrement normal (avec révision).
//!
//! Protections : clé seulement sur le serveur, quotas par personne et par
//! équipe, file durable, nouveaux essais espacés, disjoncteur quand l'API
//! Claude tombe (les demandes attendent au lieu d'échouer en rafale),
//! délai maximum par tâche.

pub mod claude;
pub mod task;

use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use serde_json::{json, Value};
use sqlx::PgPool;
use tokio::sync::Notify;
use uuid::Uuid;

use crate::config::{secret, ConfigError};
use claude::{CallError, Claude};
use task::{Kind, Problem, Request};

/// Modèle utilisé par défaut.
pub const DEFAULT_MODEL: &str = "claude-opus-5-5";
const EFFORTS: &[&str] = &["low", "medium", "high", "xhigh", "max"];

/// Réglages de l'IA. Absents (pas de `ANTHROPIC_API_KEY`) : l'IA est
/// désactivée et l'API répond `503 ai_disabled`.
#[derive(Clone)]
pub struct AiConfig {
    /// Clé de l'API Claude (secret : jamais journalisée, jamais renvoyée).
    pub api_key: String,
    /// Adresse de l'API (sans barre finale). Changée seulement pour les tests.
    pub base_url: String,
    pub model: String,
    pub effort: String,
    pub max_tokens: u32,
    /// Repli côté Anthropic si le modèle refuse (`fallbacks: "default"`).
    pub fallbacks: bool,
    /// Délai maximum d'un appel à Claude.
    pub call_timeout: Duration,
    /// Essais par appel (erreurs passagères), et attente de base entre deux.
    pub max_tries: u32,
    pub backoff: Duration,
    /// Workers par copie du serveur (appels à Claude en parallèle).
    pub workers: usize,
    /// Demandes par jour (UTC) et par personne, toutes équipes confondues.
    pub daily_per_user: i32,
    /// Demandes par jour (UTC) et par équipe.
    pub daily_per_org: i32,
    /// Demandes en cours au plus par personne.
    pub max_pending: i32,
    /// Une demande qui attend plus longtemps échoue (`ai_expired`).
    pub queue_ttl: Duration,
    /// Durée de conservation des demandes terminées.
    pub keep_days: i32,
}

impl std::fmt::Debug for AiConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AiConfig")
            .field("api_key", &"<secret>")
            .field("base_url", &self.base_url)
            .field("model", &self.model)
            .field("effort", &self.effort)
            .field("workers", &self.workers)
            .field("daily_per_user", &self.daily_per_user)
            .field("daily_per_org", &self.daily_per_org)
            .finish_non_exhaustive()
    }
}

impl AiConfig {
    /// Réglages par défaut vers une adresse donnée (faux serveur des tests).
    pub fn for_tests(base_url: &str) -> Self {
        AiConfig {
            api_key: "sk-test".into(),
            base_url: base_url.trim_end_matches('/').into(),
            model: DEFAULT_MODEL.into(),
            effort: "medium".into(),
            max_tokens: 16_000,
            fallbacks: true,
            call_timeout: Duration::from_secs(5),
            max_tries: 3,
            backoff: Duration::from_millis(10),
            workers: 2,
            daily_per_user: 30,
            daily_per_org: 200,
            max_pending: 2,
            queue_ttl: Duration::from_secs(600),
            keep_days: 7,
        }
    }

    /// Lit les réglages. `ANTHROPIC_API_KEY` (ou `ANTHROPIC_API_KEY_FILE`)
    /// active l'IA.
    pub fn from_env() -> Result<Option<Self>, ConfigError> {
        let Some(api_key) = secret("ANTHROPIC_API_KEY")? else {
            return Ok(None);
        };
        let mut c = AiConfig::for_tests("https://api.anthropic.com");
        c.api_key = api_key;
        c.call_timeout = Duration::from_secs(180);
        c.backoff = Duration::from_secs(2);
        if let Ok(url) = std::env::var("ANTHROPIC_BASE_URL") {
            let url = url.trim().trim_end_matches('/').to_owned();
            let local = url.starts_with("http://localhost") || url.starts_with("http://127.0.0.1");
            if !url.starts_with("https://") && !local {
                return Err(ConfigError::Invalid(
                    "ANTHROPIC_BASE_URL (https:// obligatoire)",
                ));
            }
            c.base_url = url;
        }
        if let Ok(m) = std::env::var("AI_MODEL") {
            let ok = !m.is_empty()
                && m.len() <= 100
                && m.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.' || b == b'_');
            if !ok {
                return Err(ConfigError::Invalid("AI_MODEL"));
            }
            c.model = m;
        }
        if let Ok(e) = std::env::var("AI_EFFORT") {
            if !EFFORTS.contains(&e.as_str()) {
                return Err(ConfigError::Invalid(
                    "AI_EFFORT (low, medium, high, xhigh ou max)",
                ));
            }
            c.effort = e;
        }
        c.fallbacks = !matches!(
            std::env::var("AI_FALLBACKS").as_deref(),
            Ok("0") | Ok("false")
        );
        c.max_tokens = num("AI_MAX_TOKENS", c.max_tokens)?;
        if !(1_024..=64_000).contains(&c.max_tokens) {
            return Err(ConfigError::Invalid("AI_MAX_TOKENS (1024 à 64000)"));
        }
        let secs: u64 = num("AI_TIMEOUT_SECS", 180)?;
        if !(10..=600).contains(&secs) {
            return Err(ConfigError::Invalid("AI_TIMEOUT_SECS (10 à 600)"));
        }
        c.call_timeout = Duration::from_secs(secs);
        c.workers = num("AI_WORKERS", c.workers)?;
        if !(1..=16).contains(&c.workers) {
            return Err(ConfigError::Invalid("AI_WORKERS (1 à 16)"));
        }
        c.daily_per_user = num("AI_DAILY_LIMIT_PER_USER", c.daily_per_user)?;
        c.daily_per_org = num("AI_DAILY_LIMIT_PER_ORG", c.daily_per_org)?;
        c.max_pending = num("AI_MAX_PENDING_PER_USER", c.max_pending)?;
        if c.daily_per_user < 1 || c.daily_per_org < 1 || !(1..=10).contains(&c.max_pending) {
            return Err(ConfigError::Invalid(
                "AI_DAILY_LIMIT_* ou AI_MAX_PENDING_PER_USER",
            ));
        }
        Ok(Some(c))
    }

    /// Durée pendant laquelle une tâche reste réservée par un worker : deux
    /// tours (réponse + correction), chacun avec ses nouveaux essais.
    pub fn lease(&self) -> Duration {
        self.call_timeout * 2 * self.max_tries + Duration::from_secs(60)
    }
}

fn num<T: std::str::FromStr>(name: &'static str, default: T) -> Result<T, ConfigError> {
    match std::env::var(name) {
        Ok(v) => v.parse().map_err(|_| ConfigError::Invalid(name)),
        Err(_) => Ok(default),
    }
}

/// Une tâche réservée par un worker.
#[derive(Debug, sqlx::FromRow)]
struct Claimed {
    id: Uuid,
    user_id: Uuid,
    project_id: Uuid,
    kind: String,
    request: Value,
    attempts: i32,
}

/// Fin d'une tâche.
#[derive(Debug, Default)]
struct Outcome {
    result: Option<Value>,
    error: Option<&'static str>,
    issues: Option<Vec<Problem>>,
    model: Option<String>,
    input_tokens: u64,
    output_tokens: u64,
}

/// Nombre maximum d'essais d'une tâche (un worker arrêté en cours de route
/// laisse la tâche à un autre une fois).
const MAX_ATTEMPTS: i32 = 2;
/// Échecs de suite qui ouvrent le disjoncteur, et durée d'ouverture.
const BREAKER_FAILURES: u32 = 3;
const BREAKER_OPEN: Duration = Duration::from_secs(60);

/// L'IA d'une copie du serveur : client Claude, workers, disjoncteur.
pub struct Ai {
    pub cfg: Arc<AiConfig>,
    claude: Claude,
    wake: Notify,
    failures: AtomicU32,
    /// Fin d'ouverture du disjoncteur (secondes depuis 1970), 0 : fermé.
    open_until: AtomicU64,
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

impl Ai {
    pub fn new(cfg: AiConfig) -> Arc<Self> {
        let claude = Claude::new(&cfg);
        Arc::new(Ai {
            cfg: Arc::new(cfg),
            claude,
            wake: Notify::new(),
            failures: AtomicU32::new(0),
            open_until: AtomicU64::new(0),
        })
    }

    /// Réveille un worker (une demande vient d'arriver).
    pub fn wake(&self) {
        self.wake.notify_one();
    }

    /// L'API Claude a échoué plusieurs fois de suite : on arrête de
    /// l'appeler un moment. Les demandes attendent dans la file.
    pub fn breaker_open(&self) -> bool {
        self.open_until.load(Ordering::Relaxed) > now_secs()
    }

    fn record(&self, ok: bool) {
        if ok {
            self.failures.store(0, Ordering::Relaxed);
            return;
        }
        let n = self.failures.fetch_add(1, Ordering::Relaxed) + 1;
        if n >= BREAKER_FAILURES {
            self.failures.store(0, Ordering::Relaxed);
            self.open_until
                .store(now_secs() + BREAKER_OPEN.as_secs(), Ordering::Relaxed);
            tracing::warn!("API Claude en échec répété : pause de 60 s (disjoncteur)");
        }
    }

    /// Lance les workers et le ménage périodique.
    pub fn spawn(self: &Arc<Self>, db: PgPool) {
        for n in 0..self.cfg.workers {
            let me = Arc::clone(self);
            let db = db.clone();
            tokio::spawn(async move { me.work(n, db).await });
        }
        let me = Arc::clone(self);
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(Duration::from_secs(60));
            loop {
                tick.tick().await;
                let r = sqlx::query("SELECT wm_ai_maintenance($1, $2, $3)")
                    .bind(i32::try_from(me.cfg.queue_ttl.as_secs()).unwrap_or(600))
                    .bind(MAX_ATTEMPTS)
                    .bind(me.cfg.keep_days)
                    .execute(&db)
                    .await;
                if let Err(e) = r {
                    tracing::warn!(error = %e, "ménage des demandes IA impossible");
                }
            }
        });
    }

    async fn work(self: Arc<Self>, n: usize, db: PgPool) {
        tracing::debug!(worker = n, "worker IA prêt");
        loop {
            if self.breaker_open() {
                tokio::time::sleep(Duration::from_secs(2)).await;
                continue;
            }
            match self.claim(&db).await {
                Ok(Some(job)) => {
                    let outcome = self.run(&db, &job).await;
                    self.finish(&db, &job, outcome).await;
                }
                Ok(None) => {
                    // Rien à faire : on attend un réveil, ou on revérifie
                    // la file (demandes reçues par une autre copie).
                    tokio::select! {
                        _ = self.wake.notified() => {}
                        _ = tokio::time::sleep(Duration::from_secs(5)) => {}
                    }
                }
                Err(e) => {
                    tracing::warn!(error = %e, "file des demandes IA illisible");
                    tokio::time::sleep(Duration::from_secs(5)).await;
                }
            }
        }
    }

    async fn claim(&self, db: &PgPool) -> sqlx::Result<Option<Claimed>> {
        let lease = i32::try_from(self.cfg.lease().as_secs()).unwrap_or(3_600);
        sqlx::query_as::<_, Claimed>("SELECT * FROM wm_ai_claim($1, $2)")
            .bind(lease)
            .bind(MAX_ATTEMPTS)
            .fetch_optional(db)
            .await
    }

    async fn finish(&self, db: &PgPool, job: &Claimed, o: Outcome) {
        let issues = o.issues.map(|i| {
            let mut v = serde_json::to_value(i.into_iter().take(50).collect::<Vec<_>>())
                .unwrap_or(Value::Null);
            if v.to_string().len() > 60_000 {
                v = json!([]);
            }
            v
        });
        for attempt in 0..3 {
            let r: sqlx::Result<bool> =
                sqlx::query_scalar("SELECT wm_ai_finish($1, $2, $3, $4, $5, $6, $7, $8)")
                    .bind(job.id)
                    .bind(job.attempts)
                    .bind(&o.result)
                    .bind(o.error)
                    .bind(&issues)
                    .bind(&o.model)
                    .bind(i32::try_from(o.input_tokens).unwrap_or(i32::MAX))
                    .bind(i32::try_from(o.output_tokens).unwrap_or(i32::MAX))
                    .fetch_one(db)
                    .await;
            match r {
                Ok(true) => {
                    tracing::info!(
                        job = %job.id,
                        user = %job.user_id,
                        project = %job.project_id,
                        kind = %job.kind,
                        error = o.error.unwrap_or(""),
                        input_tokens = o.input_tokens,
                        output_tokens = o.output_tokens,
                        "demande IA terminée"
                    );
                    return;
                }
                Ok(false) => {
                    tracing::warn!(job = %job.id, "demande IA reprise par un autre worker : résultat ignoré");
                    return;
                }
                Err(e) => {
                    tracing::warn!(error = %e, attempt, "résultat IA non enregistré, nouvel essai");
                    tokio::time::sleep(Duration::from_secs(1 << attempt)).await;
                }
            }
        }
    }

    async fn run(&self, db: &PgPool, job: &Claimed) -> Outcome {
        let budget = self.cfg.lease().saturating_sub(Duration::from_secs(30));
        match tokio::time::timeout(budget, self.run_inner(db, job)).await {
            Ok(o) => o,
            Err(_) => Outcome {
                error: Some("ai_unavailable"),
                ..Outcome::default()
            },
        }
    }

    async fn run_inner(&self, db: &PgPool, job: &Claimed) -> Outcome {
        let mut out = Outcome::default();
        let (Some(kind), Ok(req)) = (
            Kind::parse(&job.kind),
            serde_json::from_value::<Request>(job.request.clone()),
        ) else {
            out.error = Some("ai_rejected");
            return out;
        };
        let image = if kind == Kind::Recreate {
            let png: sqlx::Result<Option<Vec<u8>>> = sqlx::query_scalar("SELECT wm_ai_image($1)")
                .bind(job.id)
                .fetch_one(db)
                .await;
            match png {
                Ok(Some(png)) => Some(BASE64.encode(png)),
                Ok(None) => {
                    out.error = Some("ai_rejected");
                    return out;
                }
                Err(e) => {
                    tracing::warn!(error = %e, job = %job.id, "capture de la demande IA illisible");
                    out.error = Some("ai_unavailable");
                    return out;
                }
            }
        } else {
            None
        };
        let mut message = task::user_message(kind, &req);
        // Un premier essai, puis une seule correction si la réponse est refusée.
        for round in 0..2 {
            let reply = match self
                .claude
                .ask(&self.cfg, task::SYSTEM, &message, image.as_deref())
                .await
            {
                Ok(r) => {
                    self.record(true);
                    r
                }
                Err(e) => {
                    self.record(e != CallError::Unavailable);
                    out.error = Some(e.code());
                    return out;
                }
            };
            out.model = Some(reply.model.clone());
            out.input_tokens += reply.input_tokens;
            out.output_tokens += reply.output_tokens;
            let problems = match task::extract_json(&reply.text) {
                Ok(v) if kind == Kind::Recreate && task::is_not_a_screen(&v) => {
                    out.error = Some("ai_not_a_screen");
                    return out;
                }
                Ok(v) if kind == Kind::Import && task::is_not_a_design(&v) => {
                    out.error = Some("ai_not_a_design");
                    return out;
                }
                Ok(v) => match task::check(kind, &req, &v) {
                    Ok(proposal) => {
                        out.result = serde_json::to_value(proposal).ok();
                        if out.result.is_none() {
                            out.error = Some("ai_invalid_output");
                        }
                        return out;
                    }
                    Err(p) => p,
                },
                Err(p) => vec![p],
            };
            if round == 1 {
                out.error = Some("ai_invalid_output");
                out.issues = Some(problems);
                return out;
            }
            message = task::repair_message(kind, &req, &reply.text, &problems);
        }
        out
    }
}
