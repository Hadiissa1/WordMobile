//! Serveur WordMobile (fondations F2 et F3) : API HTTP en Rust sur PostgreSQL,
//! comptes OIDC, invitations, isolation des équipes par la base.
//!
//! - [`app::router`] construit l'application avec toutes ses protections.
//! - [`db`] ouvre la base et applique les migrations.
//! - [`admin`] contient les actions d'administration (créer un compte).
//!
//! Aucune requête SQL n'est construite par concaténation : toutes les valeurs
//! passent en paramètres liés (`$1`, `$2`...).

pub mod admin;
pub mod ai;
pub mod app;
pub mod audit;
pub mod auth;
pub mod config;
pub mod contract;
pub mod db;
pub mod error;
pub mod extract;
pub mod github;
pub mod jpeg;
pub mod mcp;
pub mod oidc;
pub mod png;
pub mod project_profile;
pub mod ratelimit;
pub mod routes;
pub mod sample_data;
pub mod screen_capture;
pub mod style_memory;
pub mod team_targets;
pub mod telemetry;
pub mod validation;

pub use app::{router, AppState};
pub use config::Config;
