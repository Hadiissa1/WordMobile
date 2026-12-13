//! Observabilité (F5) : journaux, traces et métriques.
//!
//! - **Journaux** : toujours, sur la sortie standard (JSON avec
//!   `LOG_FORMAT=json`), récupérés par l'hébergeur. Une ligne par requête :
//!   méthode, route (le modèle, jamais l'adresse réelle avec ses
//!   identifiants), statut, durée, identifiant de requête.
//! - **Traces et métriques OpenTelemetry** : seulement si
//!   `OTEL_EXPORTER_OTLP_ENDPOINT` est réglé (par exemple Grafana Cloud,
//!   offre gratuite). L'en-tête d'authentification se donne dans
//!   `OTEL_EXPORTER_OTLP_HEADERS`. Sans ces variables, rien ne part.
//!
//! Ce qui n'est jamais envoyé : jetons, corps des requêtes, contenu des
//! designs, adresses e-mail, paramètres d'URL.

use std::time::{Duration, Instant};

use axum::extract::{MatchedPath, Request};
use axum::http::{HeaderName, Response};
use axum::middleware::Next;
use opentelemetry::metrics::{Counter, Histogram};
use opentelemetry::trace::TracerProvider as _;
use opentelemetry::KeyValue;
use opentelemetry_sdk::metrics::SdkMeterProvider;
use opentelemetry_sdk::trace::SdkTracerProvider;
use opentelemetry_sdk::Resource;
use std::sync::OnceLock;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;
use tracing_subscriber::{EnvFilter, Layer};

const SERVICE: &str = "wordmobile-server";

/// À garder jusqu'à la fin du programme, puis [`Telemetry::shutdown`] pour
/// envoyer les dernières traces et métriques.
pub struct Telemetry {
    tracer: Option<SdkTracerProvider>,
    meter: Option<SdkMeterProvider>,
}

/// Vrai si l'export OpenTelemetry est demandé.
pub fn otlp_enabled() -> bool {
    std::env::var("OTEL_EXPORTER_OTLP_ENDPOINT")
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false)
}

fn resource() -> Resource {
    Resource::builder()
        .with_service_name(SERVICE)
        .with_attribute(KeyValue::new("service.version", env!("CARGO_PKG_VERSION")))
        .build()
}

/// Installe les journaux et, si demandé, l'export OpenTelemetry.
pub fn init() -> Telemetry {
    let json = std::env::var("LOG_FORMAT").as_deref() == Ok("json");
    let filter = || EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    let fmt = if json {
        tracing_subscriber::fmt::layer().json().boxed()
    } else {
        tracing_subscriber::fmt::layer().boxed()
    };

    let mut telemetry = Telemetry {
        tracer: None,
        meter: None,
    };
    let mut otel_error = None;
    let otel_layer = if otlp_enabled() {
        match build_providers() {
            Ok((tracer, meter)) => {
                opentelemetry::global::set_meter_provider(meter.clone());
                let layer = tracing_opentelemetry::layer()
                    .with_tracer(tracer.tracer(SERVICE))
                    .with_filter(filter())
                    .boxed();
                telemetry.tracer = Some(tracer);
                telemetry.meter = Some(meter);
                Some(layer)
            }
            Err(e) => {
                otel_error = Some(e);
                None
            }
        }
    } else {
        None
    };

    tracing_subscriber::registry()
        .with(fmt.with_filter(filter()))
        .with(otel_layer)
        .init();

    match (&telemetry.tracer, otel_error) {
        (Some(_), _) => tracing::info!("export OpenTelemetry actif (traces et métriques)"),
        (None, Some(e)) => {
            // On continue sans : l'observabilité ne doit jamais empêcher le service.
            tracing::error!(error = %e, "export OpenTelemetry impossible, poursuite sans")
        }
        _ => {}
    }
    telemetry
}

fn build_providers() -> Result<(SdkTracerProvider, SdkMeterProvider), Box<dyn std::error::Error>> {
    use opentelemetry_otlp::WithExportConfig as _;
    // Adresse et en-têtes lus dans les variables OTEL_EXPORTER_OTLP_*.
    let spans = opentelemetry_otlp::SpanExporter::builder()
        .with_http()
        .with_timeout(Duration::from_secs(5))
        .build()?;
    let tracer = SdkTracerProvider::builder()
        .with_resource(resource())
        .with_batch_exporter(spans)
        .build();
    let metrics = opentelemetry_otlp::MetricExporter::builder()
        .with_http()
        .with_timeout(Duration::from_secs(5))
        .build()?;
    let reader = opentelemetry_sdk::metrics::PeriodicReader::builder(metrics)
        .with_interval(Duration::from_secs(60))
        .build();
    let meter = SdkMeterProvider::builder()
        .with_resource(resource())
        .with_reader(reader)
        .build();
    Ok((tracer, meter))
}

impl Telemetry {
    pub fn shutdown(self) {
        if let Some(t) = self.tracer {
            let _ = t.shutdown();
        }
        if let Some(m) = self.meter {
            let _ = m.shutdown();
        }
    }
}

struct Instruments {
    duration: Histogram<f64>,
    audit: Counter<u64>,
}

/// Instruments de mesure. Sans export configuré, ils ne coûtent presque rien.
fn instruments() -> &'static Instruments {
    static I: OnceLock<Instruments> = OnceLock::new();
    I.get_or_init(|| {
        let meter = opentelemetry::global::meter(SERVICE);
        Instruments {
            duration: meter
                .f64_histogram("http.server.request.duration")
                .with_unit("s")
                .with_description("Durée des requêtes HTTP")
                .with_boundaries(vec![
                    0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0,
                ])
                .build(),
            audit: meter
                .u64_counter("wordmobile.audit.events")
                .with_description("Actions sensibles inscrites au journal d'audit")
                .build(),
        }
    })
}

/// Compte une action du journal d'audit (pour les alertes : pic de
/// révocations, de suppressions...).
pub fn audit_event(action: &'static str) {
    instruments()
        .audit
        .add(1, &[KeyValue::new("wordmobile.audit.action", action)]);
}

const REQUEST_ID: HeaderName = HeaderName::from_static("x-request-id");

/// Intergiciel : une ligne de journal et une mesure par requête.
pub async fn observe(req: Request, next: Next) -> Response<axum::body::Body> {
    let start = Instant::now();
    let method = req.method().clone();
    // Le modèle de route (`/v1/projects/{project_id}`), jamais l'adresse
    // réelle : pas d'identifiants dans les mesures.
    let route = req
        .extensions()
        .get::<MatchedPath>()
        .map(|p| p.as_str().to_owned());
    let request_id = req
        .headers()
        .get(&REQUEST_ID)
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned);
    let span = tracing::info_span!(
        "requête",
        otel.name = format!("{} {}", method, route.as_deref().unwrap_or("(inconnue)")),
        http.request.method = %method,
        http.route = route.as_deref().unwrap_or("(inconnue)"),
        http.response.status_code = tracing::field::Empty,
        request_id = request_id.as_deref().unwrap_or(""),
    );
    let res = {
        use tracing::Instrument as _;
        next.run(req).instrument(span.clone()).await
    };
    let status = res.status().as_u16();
    let elapsed = start.elapsed();
    span.record("http.response.status_code", status);
    instruments().duration.record(
        elapsed.as_secs_f64(),
        &[
            KeyValue::new("http.request.method", method.to_string()),
            KeyValue::new(
                "http.route",
                route.clone().unwrap_or_else(|| "(inconnue)".into()),
            ),
            KeyValue::new("http.response.status_code", status as i64),
        ],
    );
    let ms = elapsed.as_millis() as u64;
    let route = route.as_deref().unwrap_or("(inconnue)");
    let rid = request_id.as_deref().unwrap_or("");
    if status >= 500 {
        tracing::error!(parent: &span, %method, route, status, ms, request_id = rid, "requête");
    } else {
        tracing::info!(parent: &span, %method, route, status, ms, request_id = rid, "requête");
    }
    res
}
