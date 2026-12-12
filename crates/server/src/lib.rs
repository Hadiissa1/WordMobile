//! Serveur WordMobile (fondation F2) : API HTTP en Rust sur PostgreSQL.
//!
//! - [`app::router`] construit l'application avec toutes ses protections.
//! - [`db`] ouvre la base et applique les migrations.
//! - [`admin`] contient les actions d'administration (créer un compte).
//!
//! Aucune requête SQL n'est construite par concaténation : toutes les valeurs
//! passent en paramètres liés (`$1`, `$2`...).

pub mod admin;
pub mod app;
pub mod auth;
pub mod config;
pub mod db;
pub mod error;
pub mod extract;
pub mod ratelimit;
pub mod routes;
pub mod validation;

pub use app::{router, AppState};
pub use config::Config;
