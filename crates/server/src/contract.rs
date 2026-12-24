//! Contrat de design (étape 20) : les écrans qu'une personne a validés, avec
//! leur image de référence.
//!
//! Le parcours :
//!
//! 1. Claude Code envoie la capture de l'écran réel (étape 7) ;
//! 2. une **personne** la valide dans l'éditeur ([`validate`]) : la capture est
//!    copiée comme référence. Aucun outil MCP ne peut le faire ;
//! 3. Claude Code demande le contrat (`get_design_contract`), range les
//!    fichiers dans le vrai projet et y lance `check.mjs`, qui compare chaque
//!    écran à sa référence.
//!
//! Les fichiers se téléchargent avec un **lien** ([`create_link`]) : un secret
//! `wmc_...` valable [`LINK_MINUTES`] minutes, qui ne lit que ce contrat.

use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::PgConnection;
use uuid::Uuid;
use wordmobile_validator::Design;

use crate::audit::{self, Action, Entry};
use crate::auth::{generate_secret, hash_token, AuthUser, Via};
use crate::error::ApiError;
use crate::project_profile::project_org;
use crate::screen_capture;

pub const FORMAT: &str = "wordmobile-contract/1";
/// Dossier du contrat dans le vrai projet.
pub const FOLDER: &str = "wordmobile/contract";
/// Écrans validés au plus par projet (un par thème).
pub const MAX_CONTRACTS: i64 = 40;
/// Zones ignorées au plus par écran.
pub const MAX_ZONES: usize = 30;

pub const LINK_PREFIX: &str = "wmc_";
/// `wmc_` + 43 caractères base64url.
const LINK_LEN: usize = 4 + 43;
pub const LINK_MINUTES: i32 = 15;
/// Liens gardés au plus par personne : au-delà, les plus anciens partent.
const MAX_LINKS: i64 = 10;

/// Le vérificateur à lancer dans le vrai projet. L'éditeur utilise le même
/// `compare.mjs` : les deux donnent le même verdict.
pub const SCRIPTS: &[(&str, &str)] = &[
    ("check.mjs", include_str!("../contract/check.mjs")),
    ("compare.mjs", include_str!("../contract/compare.mjs")),
];

/// Zone à ne pas comparer (heure, photo), en pixels de la référence.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Zone {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

impl Zone {
    fn fits(&self, width: i32, height: i32) -> bool {
        self.x >= 0
            && self.y >= 0
            && self.w >= 1
            && self.h >= 1
            && self.x < width
            && self.y < height
            && self.w <= width - self.x
            && self.h <= height - self.y
    }
}

/// Un écran validé, sans son image.
#[derive(Debug, Serialize)]
pub struct Info {
    pub screen_id: String,
    pub theme: String,
    /// Nom du fichier dans le contrat.
    pub file: String,
    pub sha256: String,
    pub width: i32,
    pub height: i32,
    pub ignore: Vec<Zone>,
    /// Date de la capture d'où vient la référence.
    pub capture_at: DateTime<Utc>,
    pub validated_at: DateTime<Utc>,
    /// Le design de cet écran a changé (ou l'écran a disparu) depuis la
    /// validation : l'écran réel doit changer, puis être validé de nouveau.
    pub design_changed: bool,
}

#[derive(sqlx::FromRow)]
struct Row {
    screen_id: String,
    theme: String,
    sha256: Vec<u8>,
    width: i32,
    height: i32,
    ignore: sqlx::types::Json<Vec<Zone>>,
    design_print: Vec<u8>,
    capture_at: DateTime<Utc>,
    validated_at: DateTime<Utc>,
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Nom de fichier d'une référence : `home.light.png`. Un id qui ne donne pas
/// un nom sûr partout (majuscules, accents, `/`) devient `ecran-<empreinte>`.
pub fn file_name(screen_id: &str, theme: &str) -> String {
    let safe = screen_id
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_');
    if safe && !screen_id.is_empty() {
        format!("{screen_id}.{theme}.png")
    } else {
        let print = hex(&Sha256::digest(screen_id.as_bytes())[..6]);
        format!("ecran-{print}.{theme}.png")
    }
}

/// Ce qui ne change pas l'image d'un écran : notes, données reliées, liens.
fn keep_visible(el: &mut Value) {
    match el {
        Value::Object(o) => {
            for key in ["notes", "bind", "action"] {
                o.remove(key);
            }
            o.values_mut().for_each(keep_visible);
        }
        Value::Array(items) => items.iter_mut().for_each(keep_visible),
        _ => {}
    }
}

/// Empreinte de l'aspect d'un écran : ses éléments, son appareil, et la valeur
/// des tokens dont il se sert. `None` : l'écran n'est pas dans le design.
fn design_print(design: &Design, screen_id: &str) -> Option<Vec<u8>> {
    let screen = design.screens.iter().find(|s| s.id == screen_id)?;
    let mut root = serde_json::to_value(&screen.root).ok()?;
    keep_visible(&mut root);
    let used = crate::mcp::tokens_used(&root, &design.tokens);
    let seen = json!({
        "device": screen.device,
        "font": design.tokens.font.family,
        "root": root,
        "tokens": used,
    });
    Some(Sha256::digest(seen.to_string().as_bytes()).to_vec())
}

/// Le design enregistré d'un projet, s'il y en a un.
pub async fn design(db: &mut PgConnection, project: Uuid) -> Result<Option<Design>, sqlx::Error> {
    let document: Option<Value> =
        sqlx::query_scalar("SELECT document FROM designs WHERE project_id = $1")
            .bind(project)
            .fetch_optional(db)
            .await?;
    Ok(document.and_then(|d| serde_json::from_value(d).ok()))
}

/// Les écrans validés d'un projet. L'appelant a vérifié le droit de lecture.
pub async fn list(
    db: &mut PgConnection,
    project: Uuid,
    design: Option<&Design>,
) -> Result<Vec<Info>, sqlx::Error> {
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT screen_id, theme, sha256, width, height, ignore, design_print,
                capture_at, validated_at
           FROM screen_contracts WHERE project_id = $1
          ORDER BY screen_id, theme",
    )
    .bind(project)
    .fetch_all(db)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| Info {
            file: file_name(&r.screen_id, &r.theme),
            sha256: hex(&r.sha256),
            design_changed: design
                .and_then(|d| design_print(d, &r.screen_id))
                .is_none_or(|now| now != r.design_print),
            screen_id: r.screen_id,
            theme: r.theme,
            width: r.width,
            height: r.height,
            ignore: r.ignore.0,
            capture_at: r.capture_at,
            validated_at: r.validated_at,
        })
        .collect())
}

pub async fn image(
    db: &mut PgConnection,
    project: Uuid,
    screen_id: &str,
    theme: &str,
) -> Result<Vec<u8>, ApiError> {
    sqlx::query_scalar(
        "SELECT png FROM screen_contracts
          WHERE project_id = $1 AND screen_id = $2 AND theme = $3",
    )
    .bind(project)
    .bind(screen_id)
    .bind(theme)
    .fetch_optional(db)
    .await?
    .ok_or_else(none)
}

/// Valide un écran : sa dernière capture devient la référence.
///
/// `seen` est la date de la capture que la personne a sous les yeux : si une
/// autre est arrivée entre-temps, rien n'est validé.
pub async fn validate(
    db: &mut PgConnection,
    user: &AuthUser,
    project: Uuid,
    screen_id: &str,
    theme: &str,
    seen: DateTime<Utc>,
) -> Result<(), ApiError> {
    let org = project_org(db, project).await?;
    // Une validation à la fois par équipe : la limite tient, et la capture ne
    // change pas entre la lecture et la copie.
    sqlx::query("SELECT wm_lock_org($1)")
        .bind(org)
        .execute(&mut *db)
        .await?;
    let print = design(db, project)
        .await?
        .and_then(|d| design_print(&d, screen_id))
        .ok_or_else(|| {
            ApiError::not_found(
                "cet écran n'est pas dans le design enregistré : enregistrez-le d'abord",
            )
        })?;
    let capture: Option<DateTime<Utc>> = sqlx::query_scalar(
        "SELECT uploaded_at FROM screen_captures
          WHERE project_id = $1 AND screen_id = $2 AND theme = $3",
    )
    .bind(project)
    .bind(screen_id)
    .bind(theme)
    .fetch_optional(&mut *db)
    .await?;
    if capture.ok_or_else(screen_capture::none)? != seen {
        return Err(ApiError::conflict(
            "capture_changed",
            "une autre capture est arrivée entre-temps : regardez-la avant de valider",
        ));
    }
    let others: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM screen_contracts
          WHERE project_id = $1 AND NOT (screen_id = $2 AND theme = $3)",
    )
    .bind(project)
    .bind(screen_id)
    .bind(theme)
    .fetch_one(&mut *db)
    .await?;
    if others >= MAX_CONTRACTS {
        return Err(ApiError::conflict(
            "quota_exceeded",
            format!("au plus {MAX_CONTRACTS} écrans validés par projet : retirez-en un"),
        ));
    }
    // Les zones ignorées restent, sauf si l'image n'a plus la même taille.
    sqlx::query(
        "INSERT INTO screen_contracts (project_id, screen_id, theme, png, sha256, width, height,
                                       design_print, capture_at, validated_by)
         SELECT project_id, screen_id, theme, png, sha256(png), width, height, $4, uploaded_at, $5
           FROM screen_captures
          WHERE project_id = $1 AND screen_id = $2 AND theme = $3
         ON CONFLICT (project_id, screen_id, theme) DO UPDATE
            SET ignore = CASE WHEN screen_contracts.width = EXCLUDED.width
                               AND screen_contracts.height = EXCLUDED.height
                              THEN screen_contracts.ignore ELSE '[]' END,
                png = EXCLUDED.png,
                sha256 = EXCLUDED.sha256,
                width = EXCLUDED.width,
                height = EXCLUDED.height,
                design_print = EXCLUDED.design_print,
                capture_at = EXCLUDED.capture_at,
                validated_by = EXCLUDED.validated_by,
                validated_at = now()",
    )
    .bind(project)
    .bind(screen_id)
    .bind(theme)
    .bind(print)
    .bind(user.user_id)
    .execute(&mut *db)
    .await?;
    record(
        db,
        user,
        org,
        project,
        Action::ScreenValidated,
        screen_id,
        theme,
    )
    .await?;
    Ok(())
}

/// Remplace les zones ignorées d'un écran validé.
pub async fn set_ignored(
    db: &mut PgConnection,
    user: &AuthUser,
    project: Uuid,
    screen_id: &str,
    theme: &str,
    zones: &[Zone],
) -> Result<(), ApiError> {
    let (width, height): (i32, i32) = sqlx::query_as(
        "SELECT width, height FROM screen_contracts
          WHERE project_id = $1 AND screen_id = $2 AND theme = $3 FOR UPDATE",
    )
    .bind(project)
    .bind(screen_id)
    .bind(theme)
    .fetch_optional(&mut *db)
    .await?
    .ok_or_else(none)?;
    if zones.len() > MAX_ZONES || !zones.iter().all(|z| z.fits(width, height)) {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_zones",
            format!("au plus {MAX_ZONES} zones, toutes dans l'image de {width} x {height} pixels"),
        ));
    }
    sqlx::query(
        "UPDATE screen_contracts SET ignore = $4
          WHERE project_id = $1 AND screen_id = $2 AND theme = $3",
    )
    .bind(project)
    .bind(screen_id)
    .bind(theme)
    .bind(sqlx::types::Json(zones))
    .execute(&mut *db)
    .await?;
    let org = project_org(db, project).await?;
    record(
        db,
        user,
        org,
        project,
        Action::ScreenContractChanged,
        screen_id,
        theme,
    )
    .await?;
    Ok(())
}

pub async fn delete(
    db: &mut PgConnection,
    user: &AuthUser,
    project: Uuid,
    screen_id: &str,
    theme: &str,
) -> Result<(), ApiError> {
    let done = sqlx::query(
        "DELETE FROM screen_contracts
          WHERE project_id = $1 AND screen_id = $2 AND theme = $3",
    )
    .bind(project)
    .bind(screen_id)
    .bind(theme)
    .execute(&mut *db)
    .await?
    .rows_affected()
        > 0;
    if !done {
        return Err(none());
    }
    let org = project_org(db, project).await?;
    record(
        db,
        user,
        org,
        project,
        Action::ScreenContractDeleted,
        screen_id,
        theme,
    )
    .await?;
    Ok(())
}

async fn record(
    db: &mut PgConnection,
    user: &AuthUser,
    org: Uuid,
    project: Uuid,
    action: Action,
    screen_id: &str,
    theme: &str,
) -> sqlx::Result<()> {
    let entry = Entry::new(action)
        .org(org)
        .target("project", project)
        .details(json!({ "screen_id": screen_id, "theme": theme }));
    audit::record(db, user, entry).await
}

/// `contract.json`, lu par `check.mjs` dans le vrai projet.
pub fn manifest(project: Uuid, design: Option<&Design>, items: &[Info]) -> Value {
    let screens: Vec<Value> = items
        .iter()
        .map(|i| {
            let name = design
                .and_then(|d| d.screens.iter().find(|s| s.id == i.screen_id))
                .map_or(i.screen_id.as_str(), |s| s.name.as_str());
            json!({
                "screen": i.screen_id,
                "name": name,
                "theme": i.theme,
                "file": i.file,
                "sha256": i.sha256,
                "width": i.width,
                "height": i.height,
                "ignore": i.ignore,
                "validated_at": i.validated_at,
            })
        })
        .collect();
    json!({ "format": FORMAT, "project_id": project, "screens": screens })
}

pub struct Link {
    pub secret: String,
    pub expires_at: DateTime<Utc>,
}

/// Crée un lien de téléchargement. L'appelant a vérifié le droit de lecture ;
/// la base le revérifie (RLS).
pub async fn create_link(
    db: &mut PgConnection,
    user: &AuthUser,
    project: Uuid,
) -> Result<Link, ApiError> {
    sqlx::query(
        "DELETE FROM contract_links
          WHERE user_id = $1
            AND (expires_at <= now()
                 OR id NOT IN (SELECT id FROM contract_links WHERE user_id = $1
                                ORDER BY created_at DESC, id LIMIT $2))",
    )
    .bind(user.user_id)
    .bind(MAX_LINKS - 1)
    .execute(&mut *db)
    .await?;
    let new = generate_secret(LINK_PREFIX);
    let api_token = match user.via {
        Via::ApiToken(id) => Some(id),
        Via::Oidc => None,
    };
    let expires_at = sqlx::query_scalar(
        "INSERT INTO contract_links (token_hash, user_id, api_token_id, project_id, expires_at)
         VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))
         RETURNING expires_at",
    )
    .bind(&new.hash)
    .bind(user.user_id)
    .bind(api_token)
    .bind(project)
    .bind(LINK_MINUTES)
    .fetch_one(db)
    .await?;
    Ok(Link {
        secret: new.plaintext,
        expires_at,
    })
}

/// La personne et le projet d'un lien ; `None` : inconnu, expiré, ou accès
/// retiré depuis.
pub async fn claim<'e>(
    db: impl sqlx::PgExecutor<'e>,
    secret: &str,
) -> Result<Option<(AuthUser, Uuid)>, sqlx::Error> {
    if secret.len() != LINK_LEN || !secret.starts_with(LINK_PREFIX) {
        return Ok(None);
    }
    let row: Option<(Uuid, Option<Uuid>, Uuid)> =
        sqlx::query_as("SELECT user_id, api_token_id, project_id FROM wm_contract_link($1)")
            .bind(hash_token(secret))
            .fetch_optional(db)
            .await?;
    Ok(row.map(|(user_id, api_token_id, project)| {
        let user = AuthUser {
            user_id,
            via: api_token_id.map_or(Via::Oidc, Via::ApiToken),
            ip: None,
            request_id: None,
            oauth_client: None,
        };
        (user, project)
    }))
}

pub fn none() -> ApiError {
    ApiError::new(
        StatusCode::NOT_FOUND,
        "no_contract",
        "cet écran n'est pas validé",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXAMPLE: &str = include_str!("../../../examples/shopyline.wordmobile.json");

    fn example() -> Design {
        wordmobile_validator::parse_design(EXAMPLE).expect("exemple valide")
    }

    #[test]
    fn the_print_follows_what_is_seen() {
        let before = design_print(&example(), "home").unwrap();
        assert!(design_print(&example(), "absent").is_none());
        let with = |from: &str, to: &str| {
            assert!(EXAMPLE.contains(from), "{from}");
            let text = EXAMPLE.replacen(from, to, 1);
            design_print(&serde_json::from_str(&text).unwrap(), "home").unwrap()
        };
        assert_ne!(before, with("#FF6B00", "#0F766E"), "couleur utilisée");
        assert_ne!(before, with("Voir les offres", "Voir tout"), "texte");
        let noted = {
            let mut v: Value = serde_json::from_str(EXAMPLE).unwrap();
            v["screens"][0]["root"]["notes"] = json!([{ "text": "Bravo" }]);
            v["screens"][0]["name"] = json!("Autre nom");
            design_print(&serde_json::from_value(v).unwrap(), "home").unwrap()
        };
        assert_eq!(before, noted, "une note ne change pas l'image");
    }

    #[test]
    fn file_names_are_safe_everywhere() {
        assert_eq!(file_name("home-2", "dark"), "home-2.dark.png");
        for id in ["../x", "Home", "écran", "a/b", "a.b", ""] {
            let name = file_name(id, "light");
            assert!(name.starts_with("ecran-") && name.len() == 28, "{name}");
        }
        assert_ne!(file_name("Home", "light"), file_name("HOME", "light"));
    }

    #[test]
    fn zones_stay_inside_the_image() {
        let z = |x, y, w, h| Zone { x, y, w, h }.fits(100, 200);
        assert!(z(0, 0, 100, 200) && z(99, 199, 1, 1));
        assert!(!z(-1, 0, 5, 5) && !z(0, 0, 0, 5) && !z(90, 0, 11, 5) && !z(0, 0, i32::MAX, 5));
        assert!(!z(100, 0, 1, 1));
    }
}
