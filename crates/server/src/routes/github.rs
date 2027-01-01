//! Le lien permanent avec GitHub (docs/48) : le voir, le faire, s'en servir,
//! le défaire.
//!
//! Seule une personne connectée dans l'éditeur s'en sert. Un jeton d'API
//! `wm_...` voit l'état du lien, rien de plus : un script ou une application
//! reliée ne doit pas pouvoir en tirer un accès à GitHub.

use std::sync::Arc;

use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, TimeDelta, Utc};
use serde::{Deserialize, Serialize};
use sqlx::PgConnection;
use uuid::Uuid;

use crate::audit::{self, Action, Entry};
use crate::auth::{AuthUser, Via};
use crate::db::begin_as;
use crate::error::{ApiError, ApiResult};
use crate::extract;
use crate::github::{GitHub, GitHubError, Tokens};
use crate::AppState;

/// Un jeton donné à l'éditeur vit encore au moins ce temps : un envoi de
/// photos peut durer.
const MARGIN_MINUTES: i64 = 10;

#[derive(Serialize)]
pub struct Status {
    /// Faux : cette installation de WordMobile n'a pas de GitHub App.
    available: bool,
    linked: Option<Linked>,
    /// Où choisir ses dépôts, sur GitHub.
    choose_url: Option<String>,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Linked {
    login: String,
    linked_at: DateTime<Utc>,
}

fn github(state: &AppState) -> Result<Arc<GitHub>, ApiError> {
    state
        .github
        .clone()
        .ok_or_else(|| ApiError::not_found("le lien avec GitHub n'est pas ouvert ici"))
}

fn person(user: &AuthUser) -> Result<(), ApiError> {
    match user.via {
        Via::Oidc => Ok(()),
        Via::ApiToken(_) => Err(ApiError::forbidden(
            "le lien avec GitHub demande une connexion dans l'éditeur, pas un jeton d'API",
        )),
    }
}

fn unlinked() -> ApiError {
    ApiError::conflict(
        "github_unlinked",
        "GitHub n'est pas relié, ou ne l'est plus",
    )
}

/// Fait le travail à part : si le navigateur coupe pendant que GitHub répond,
/// les jetons reçus sont quand même enregistrés (les anciens ne marchent plus).
async fn to_the_end<T: Send + 'static>(
    work: impl std::future::Future<Output = ApiResult<T>> + Send + 'static,
) -> ApiResult<T> {
    tokio::spawn(work).await.map_err(|e| {
        tracing::error!(error = %e, "lien GitHub interrompu");
        ApiError::internal()
    })?
}

async fn read_status(state: &AppState, user: Uuid) -> ApiResult<Json<Status>> {
    let Some(gh) = &state.github else {
        return Ok(Json(Status {
            available: false,
            linked: None,
            choose_url: None,
        }));
    };
    let mut tx = begin_as(&state.db, user).await?;
    let linked = sqlx::query_as(
        "SELECT login, linked_at FROM github_links
          WHERE user_id = $1 AND refresh_expires_at > now()",
    )
    .bind(user)
    .fetch_optional(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(Status {
        available: true,
        linked,
        choose_url: Some(gh.choose_url()),
    }))
}

pub async fn status(State(state): State<AppState>, user: AuthUser) -> ApiResult<Json<Status>> {
    read_status(&state, user.user_id).await
}

#[derive(Serialize)]
pub struct Start {
    url: String,
}

/// L'adresse de GitHub où la personne accepte.
pub async fn start(State(state): State<AppState>, user: AuthUser) -> ApiResult<Json<Start>> {
    let gh = github(&state)?;
    person(&user)?;
    Ok(Json(Start {
        url: gh.authorize_url(user.user_id),
    }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Finish {
    code: String,
    state: String,
}

/// Au retour de GitHub : échange le code et garde le lien.
pub async fn finish(
    State(state): State<AppState>,
    user: AuthUser,
    extract::Json(body): extract::Json<Finish>,
) -> ApiResult<Json<Status>> {
    let gh = github(&state)?;
    person(&user)?;
    if body.code.len() > 200 || body.state.len() > 200 {
        return Err(refused());
    }
    to_the_end(async move {
        let me = user.user_id;
        let failed = |e| match e {
            GitHubError::Refused => refused(),
            GitHubError::Unavailable => ApiError::unavailable(),
        };
        let tokens = gh
            .exchange(me, &body.code, &body.state)
            .await
            .map_err(failed)?;
        let login = gh.login(&tokens.access).await.map_err(failed)?;
        let mut tx = begin_as(&state.db, me).await?;
        sqlx::query(
            "INSERT INTO github_links (user_id, login, access_token, access_expires_at,
                                       refresh_token, refresh_expires_at)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (user_id) DO UPDATE
                SET login = excluded.login, linked_at = now(),
                    access_token = excluded.access_token,
                    access_expires_at = excluded.access_expires_at,
                    refresh_token = excluded.refresh_token,
                    refresh_expires_at = excluded.refresh_expires_at",
        )
        .bind(me)
        .bind(&login)
        .bind(gh.close(me, "access", &tokens.access))
        .bind(tokens.access_expires_at)
        .bind(gh.close(me, "refresh", &tokens.refresh))
        .bind(tokens.refresh_expires_at)
        .execute(&mut *tx)
        .await?;
        audit::record(
            &mut tx,
            &user,
            Entry::new(Action::GithubLinked).details(serde_json::json!({ "login": login })),
        )
        .await?;
        tx.commit().await?;
        read_status(&state, me).await
    })
    .await
}

fn refused() -> ApiError {
    ApiError::bad_request("GitHub n'a pas confirmé cette demande : recommencez")
        .with_code("github_refused")
}

#[derive(sqlx::FromRow)]
struct Row {
    access_token: Vec<u8>,
    access_expires_at: DateTime<Utc>,
    refresh_token: Vec<u8>,
}

/// Le jeton en cours, renouvelé s'il le faut. `Ok(None)` : plus de lien, la
/// ligne est effacée. À appeler dans la transaction qui l'enregistre.
async fn usable(
    db: &mut PgConnection,
    gh: &GitHub,
    me: Uuid,
    renew: bool,
) -> ApiResult<Option<(String, DateTime<Utc>)>> {
    // Verrouillée : deux onglets ne doivent pas user le même renouvellement.
    let row: Option<Row> = sqlx::query_as(
        "SELECT access_token, access_expires_at, refresh_token
           FROM github_links WHERE user_id = $1 FOR UPDATE",
    )
    .bind(me)
    .fetch_optional(&mut *db)
    .await?;
    let Some(row) = row else { return Ok(None) };
    if !renew && row.access_expires_at > Utc::now() + TimeDelta::minutes(MARGIN_MINUTES) {
        if let Some(access) = gh.open(me, "access", &row.access_token) {
            return Ok(Some((access, row.access_expires_at)));
        }
    }
    let tokens = match gh.open(me, "refresh", &row.refresh_token) {
        Some(refresh) => gh.refresh(&refresh).await,
        None => Err(GitHubError::Refused),
    };
    match tokens {
        Ok(Tokens {
            access,
            access_expires_at,
            refresh,
            refresh_expires_at,
        }) => {
            sqlx::query(
                "UPDATE github_links
                    SET access_token = $2, access_expires_at = $3,
                        refresh_token = $4, refresh_expires_at = $5
                  WHERE user_id = $1",
            )
            .bind(me)
            .bind(gh.close(me, "access", &access))
            .bind(access_expires_at)
            .bind(gh.close(me, "refresh", &refresh))
            .bind(refresh_expires_at)
            .execute(&mut *db)
            .await?;
            Ok(Some((access, access_expires_at)))
        }
        Err(GitHubError::Refused) => {
            forget(db, me).await?;
            Ok(None)
        }
        Err(GitHubError::Unavailable) => Err(ApiError::unavailable()),
    }
}

async fn forget(db: &mut PgConnection, me: Uuid) -> sqlx::Result<bool> {
    let done = sqlx::query("DELETE FROM github_links WHERE user_id = $1")
        .bind(me)
        .execute(db)
        .await?;
    Ok(done.rows_affected() > 0)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ask {
    /// GitHub vient de refuser le jeton précédent : en demander un autre.
    #[serde(default)]
    renew: bool,
}

#[derive(Serialize)]
pub struct Access {
    token: String,
    expires_at: DateTime<Utc>,
}

/// Un jeton de quelques heures, limité aux dépôts choisis sur GitHub.
pub async fn token(
    State(state): State<AppState>,
    user: AuthUser,
    extract::Json(body): extract::Json<Ask>,
) -> ApiResult<Json<Access>> {
    let gh = github(&state)?;
    person(&user)?;
    to_the_end(async move {
        let mut tx = begin_as(&state.db, user.user_id).await?;
        let access = usable(&mut tx, &gh, user.user_id, body.renew).await?;
        tx.commit().await?;
        let (token, expires_at) = access.ok_or_else(unlinked)?;
        Ok(Json(Access { token, expires_at }))
    })
    .await
}

#[derive(Serialize)]
pub struct Unlinked {
    /// Faux : GitHub n'a pas répondu, l'accès reste à retirer chez lui.
    revoked: bool,
}

/// Défait le lien ici et chez GitHub. Ici, toujours.
pub async fn unlink(
    State(state): State<AppState>,
    user: AuthUser,
) -> ApiResult<(StatusCode, Json<Unlinked>)> {
    let gh = github(&state)?;
    person(&user)?;
    to_the_end(async move {
        let me = user.user_id;
        let mut tx = begin_as(&state.db, me).await?;
        let access = usable(&mut tx, &gh, me, false).await;
        tx.commit().await?;
        let revoked = match access {
            // L'accès était déjà retiré : rien ne reste chez GitHub.
            Ok(None) => true,
            Ok(Some((access, _))) => gh.revoke(&access).await.is_ok(),
            Err(_) => false,
        };
        let mut tx = begin_as(&state.db, me).await?;
        forget(&mut tx, me).await?;
        audit::record(
            &mut tx,
            &user,
            Entry::new(Action::GithubUnlinked).details(serde_json::json!({ "revoked": revoked })),
        )
        .await?;
        tx.commit().await?;
        Ok((StatusCode::OK, Json(Unlinked { revoked })))
    })
    .await
}
