//! Les outils MCP qui dessinent : une IA de conversation (Claude, ChatGPT)
//! crée et modifie des écrans avec l'abonnement de la personne, sans clé
//! d'API sur ce serveur.
//!
//! Rien n'est cru sur parole. Une écriture passe par les mêmes contrôles que
//! les réponses de l'IA de l'éditeur ([`crate::ai::task`]), puis par le
//! validateur, sur le design **entier**. De plus :
//!
//! - rôle « éditeur » au moins ; chaque écriture est au journal d'audit, et
//!   l'ancien design reste dans l'historique ;
//! - les tokens sont ajoutés seulement, jamais modifiés ;
//! - un écran validé (contrat de design) ne change pas d'ici ;
//! - aucune note n'est acceptée : les notes sont suivies par Claude Code comme
//!   des consignes, seule une personne en pose.

use std::collections::BTreeSet;

use serde_json::{json, Value};
use uuid::Uuid;

use super::photos;
use super::tools::{
    no_args, only, project_id, project_id_schema, read_only, screen_id, target_schema, BoxFut,
    ToolError, ToolResult,
};
use crate::ai::task::{self, Kind, Place, Problem, Request};
use crate::audit::{self, Action, Entry};
use crate::auth::AuthUser;
use crate::db::begin_as;
use crate::extract::clean_name;
use crate::routes::access::{project_role, Need};
use crate::routes::{designs, projects};
use crate::validation;
use crate::AppState;
use wordmobile_validator::{DATABASES, HOSTINGS};

/// Version du format des designs créés ici.
const FORMAT_VERSION: &str = "0.2";
/// Le style d'un projet blanc de l'éditeur (un test de l'éditeur compare).
const DEFAULT_TOKENS: &str = include_str!("default_tokens.json");
/// Les icônes que l'éditeur sait dessiner (un test de l'éditeur compare).
const ICON_NAMES: &str = include_str!("icon_names.json");
/// Problèmes rendus au plus dans un refus.
const MAX_PROBLEMS: usize = 20;
/// Essais quand le design change pendant l'écriture.
const TRIES: usize = 3;

const LINKS_GUIDE: &str = r#"# Depuis une conversation

- Lien entre écrans : "action": { "navigate": id d'écran, "transition"? ("push" | "modal" | "fade") } ou { "back": true }, seulement sur button, image, icon, card, row. Un onglet de "tabbar" accepte "action": { "navigate": id d'écran }. create_project et add_screen acceptent ces liens ; ensuite, utilisez link_element. L'écran visé doit exister.
- Id d'écran : court, en minuscules, avec des tirets. Id d'élément : unique dans son écran.
- Reliez les écrans entre eux : chaque bouton doit mener quelque part quand l'écran existe.
- Icônes : prenez les noms de la liste "icons" de cette réponse. Un autre nom s'affiche comme une simple lettre dans un carré.
- Pour un panier qui marche vraiment (WordMobile écrit alors aussi la commande et son paiement) :
  1. la fiche d'un article a son nom en "font.title", son prix et un bouton « Ajouter au panier » ;
  2. un écran nommé « Panier » a une card par article, avec "role": "ligne de liste", son nom, « Quantité : 1 », son prix et, si vous voulez, les icônes plus, minus et trash ; puis le total ;
  3. son bouton « Commander » ouvre un autre écran, avec le total et un bouton « Payer 16,89 € » (le même montant que le total), qui ouvre la page « Merci » ;
  4. sur cet écran, des input avec un "label" clair (« Nom », « Adresse », « Téléphone ») : ce que le client y tape part avec sa commande. Jamais de champ pour une carte bancaire : la page de Stripe s'en charge.
  Choisissez ensuite la base et l'hébergement avec set_services si la personne veut un vrai serveur.
- Photos de la personne : list_photos donne celles qu'elle a importées dans le projet, get_photo en montre une. Pour en poser une, mettez son src ("photos/nom.jpg") dans un élément "image" ; "fit": "cover" remplit le cadre, "contain" montre la photo entière. Prenez la photo qui va avec le texte d'à côté, et ne changez que les images demandées. Sans photo qui convient, laissez l'image sans src.
- Les notes ("notes") sont réservées aux personnes : elles sont retirées de ce que vous envoyez."#;

fn writes(destructive: bool) -> Value {
    json!({
        "readOnlyHint": false,
        "destructiveHint": destructive,
        "idempotentHint": false,
        "openWorldHint": false,
    })
}

/// Les outils de ce module, dans un ordre fixe.
pub(super) fn tools() -> Vec<Value> {
    let id = |what: &str| json!({ "type": "string", "minLength": 1, "maxLength": 64, "description": what });
    let screen_id = id("Id de l'écran (donné par list_screens).");
    let object = |what: &str| json!({ "type": "object", "description": what });
    let screen = object(
        "Écran complet : { id, name, device, theme?, root }, au format de get_design_guide.",
    );
    let tokens =
        object("Tokens à ajouter, sous de nouveaux noms : même forme que tokens. Facultatif.");
    vec![
        json!({
            "name": "get_design_guide",
            "title": "Lire le guide de dessin",
            "description": "Renvoie le format des écrans WordMobile (types d'éléments, styles, tokens, animations, liens), les règles de design et les tokens de départ. À lire une fois avant de dessiner avec create_project, add_screen, insert_element ou update_element.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false },
            "annotations": read_only(),
        }),
        json!({
            "name": "create_project",
            "title": "Créer une application",
            "description": "Crée un projet WordMobile avec ses premiers écrans, reliés entre eux. Lisez d'abord get_design_guide. Sans tokens, le projet prend le style de départ de WordMobile ; avec tokens, donnez le jeu complet (color, space, radius, font, motion). Rôle d'éditeur nécessaire dans l'équipe.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": { "type": "string", "minLength": 1, "maxLength": 100, "description": "Nom de l'application." },
                    "screens": { "type": "array", "minItems": 1, "items": screen, "description": "Les écrans, le premier est l'accueil." },
                    "tokens": object("Jeu de tokens complet. Facultatif."),
                    "target": target_schema(),
                    "services": {
                        "type": "object",
                        "description": "Base de données et hébergement voulus par l'utilisateur : WordMobile écrit alors aussi le serveur de l'application. Facultatif.",
                        "properties": {
                            "database": { "type": "string", "enum": DATABASES },
                            "hosting": { "type": "string", "enum": HOSTINGS },
                        },
                        "required": ["database", "hosting"],
                        "additionalProperties": false,
                    },
                    "org_id": { "type": "string", "format": "uuid", "description": "Équipe où créer le projet. Sans elle : l'équipe personnelle, que personne d'autre ne voit." },
                },
                "required": ["name", "screens"],
                "additionalProperties": false,
            },
            "annotations": writes(false),
        }),
        json!({
            "name": "add_screen",
            "title": "Ajouter un écran",
            "description": "Ajoute un écran complet au design d'un projet, dans le style des écrans existants : lisez-en un avec get_screen avant, et reprenez ses tokens. Les autres écrans ne changent pas.",
            "inputSchema": {
                "type": "object",
                "properties": { "project_id": project_id_schema(), "screen": screen, "tokens": tokens },
                "required": ["project_id", "screen"],
                "additionalProperties": false,
            },
            "annotations": writes(false),
        }),
        json!({
            "name": "insert_element",
            "title": "Ajouter un élément",
            "description": "Ajoute un élément (bouton, carte, tableau, graphique, diagramme, dessin 2D, scène 3D...) dans un conteneur d'un écran, après l'enfant after_id, ou en premier sans after_id. Un id déjà pris est renommé : la réponse donne l'id final. Un lien se pose ensuite avec link_element.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": project_id_schema(),
                    "screen_id": screen_id,
                    "parent_id": id("Id du conteneur (column, row, card ou list)."),
                    "after_id": id("Id de l'enfant du conteneur après lequel ajouter."),
                    "element": object("L'élément complet, avec ses enfants."),
                    "tokens": tokens,
                },
                "required": ["project_id", "screen_id", "parent_id", "element"],
                "additionalProperties": false,
            },
            "annotations": writes(false),
        }),
        json!({
            "name": "update_element",
            "title": "Modifier un élément",
            "description": "Remplace un élément d'un écran, et tout ce qu'il contient, par la version envoyée (même id). Lisez l'écran avec get_screen juste avant et renvoyez l'élément complet : un enfant oublié disparaît. Visez le plus petit élément qui suffit. Les liens et les notes des éléments gardés restent.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": project_id_schema(),
                    "screen_id": screen_id,
                    "element": object("L'élément complet après changement, avec l'id de celui qu'il remplace."),
                    "tokens": tokens,
                },
                "required": ["project_id", "screen_id", "element"],
                "additionalProperties": false,
            },
            "annotations": writes(true),
        }),
        json!({
            "name": "link_element",
            "title": "Relier un élément à un écran",
            "description": "Dit ce qui se passe au toucher d'un élément (button, image, icon, card, row) ou d'un onglet : ouvrir l'écran to, ou revenir en arrière avec back. Remplace le lien précédent.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": project_id_schema(),
                    "screen_id": screen_id,
                    "element_id": id("Id de l'élément touché."),
                    "tab": { "type": "integer", "minimum": 0, "maximum": 5, "description": "Pour une tabbar : numéro de l'onglet, à partir de 0." },
                    "to": id("Id de l'écran à ouvrir."),
                    "back": { "type": "boolean", "description": "true : revenir à l'écran précédent." },
                    "transition": { "type": "string", "enum": wordmobile_validator::TRANSITIONS },
                },
                "required": ["project_id", "screen_id", "element_id"],
                "additionalProperties": false,
            },
            "annotations": writes(true),
        }),
        json!({
            "name": "set_services",
            "title": "Choisir la base de données et l'hébergement",
            "description": "Choisit la base de données et l'hébergement d'un projet qui existe déjà : WordMobile écrit alors aussi le serveur de l'application (articles, comptes, commandes, paiement) à côté de ses écrans. Remplace le choix précédent. Ne crée aucun compte ni service et ne met rien en ligne ; aucun mot de passe ni adresse ici.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project_id": project_id_schema(),
                    "database": { "type": "string", "enum": DATABASES },
                    "hosting": { "type": "string", "enum": HOSTINGS },
                },
                "required": ["project_id", "database", "hosting"],
                "additionalProperties": false,
            },
            "annotations": writes(true),
        }),
    ]
}

fn default_tokens() -> Value {
    serde_json::from_str(DEFAULT_TOKENS).expect("default_tokens.json est du JSON")
}

fn icon_names() -> Value {
    serde_json::from_str(ICON_NAMES).expect("icon_names.json est du JSON")
}

pub(super) fn get_design_guide<'a>(
    _state: &'a AppState,
    _user: &'a AuthUser,
    args: &'a Value,
) -> BoxFut<'a> {
    Box::pin(async move {
        no_args(args)?;
        Ok(json!({
            "guide": format!("{}\n\n{LINKS_GUIDE}", task::format_guide()),
            "icons": icon_names(),
            "default_tokens": default_tokens(),
        }))
    })
}

fn refused<P: Into<Problem>>(problems: Vec<P>) -> ToolError {
    let total = problems.len();
    let mut lines: Vec<String> = problems
        .into_iter()
        .take(MAX_PROBLEMS)
        .map(|p| {
            let p = p.into();
            format!("- {} : {} ({})", p.path, p.message, p.code)
        })
        .collect();
    if total > MAX_PROBLEMS {
        lines.push(format!("… et {} autres problèmes", total - MAX_PROBLEMS));
    }
    ToolError(format!(
        "design refusé, rien n'a été enregistré. Corrigez puis recommencez :\n{}",
        lines.join("\n")
    ))
}

/// Retire les notes d'un sous-arbre.
fn strip_notes(el: &mut Value) {
    if let Some(o) = el.as_object_mut() {
        o.remove("notes");
        if let Some(children) = o.get_mut("children").and_then(Value::as_array_mut) {
            children.iter_mut().for_each(strip_notes);
        }
    }
}

fn object_arg(args: &Value, name: &str) -> Result<Value, ToolError> {
    args.get(name)
        .filter(|v| v.is_object())
        .cloned()
        .ok_or_else(|| ToolError(format!("{name} : objet attendu (voir get_design_guide)")))
}

/// Un argument texte facultatif.
fn text_arg<'a>(args: &'a Value, name: &str) -> Result<Option<&'a str>, ToolError> {
    match args.get(name) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) if !s.is_empty() && s.len() <= 64 => Ok(Some(s)),
        _ => Err(ToolError(format!("{name} : texte court attendu"))),
    }
}

/// Valide le design entier. Rend aussi sa taille.
async fn validated(design: &Value) -> Result<(Value, i32), ToolError> {
    let text = design.to_string();
    let size = i32::try_from(text.len()).map_err(|_| ToolError("design trop gros".into()))?;
    match validation::validate(text).await? {
        Ok(document) => Ok((document, size)),
        Err(issues) => Err(refused(issues)),
    }
}

/// Lit le design courant, le change, le valide et l'enregistre. Si quelqu'un a
/// enregistré entre-temps, le changement est refait sur le nouveau design : le
/// travail de la personne n'est jamais écrasé.
async fn change(
    state: &AppState,
    user: &AuthUser,
    tool: &'static str,
    project: Uuid,
    locked: Option<&str>,
    apply: impl Fn(&mut Value) -> Result<Value, ToolError> + Send + Sync,
) -> ToolResult {
    let mut left = TRIES;
    loop {
        left -= 1;
        let mut tx = begin_as(&state.db, user.user_id).await?;
        project_role(&mut tx, user.user_id, project, Need::Write).await?;
        let row: Option<(i64, Value)> =
            sqlx::query_as("SELECT revision, document FROM designs WHERE project_id = $1")
                .bind(project)
                .fetch_optional(&mut *tx)
                .await?;
        let folder = photos::names(&mut tx, project).await?;
        tx.commit().await?;
        let Some((revision, mut design)) = row else {
            return Err(ToolError(
                "ce projet n'a pas encore de design : créez une application avec create_project"
                    .into(),
            ));
        };
        let before = photos::sources(&design);
        let mut answer = apply(&mut design)?;
        photos::check(&before, &design, &folder)?;
        let (document, size) = validated(&design).await?;

        let mut tx = begin_as(&state.db, user.user_id).await?;
        let stored = designs::store(
            &mut tx,
            user,
            project,
            &document,
            size,
            Some(revision),
            state.config.keep_versions,
        )
        .await;
        let saved = match stored {
            Ok((_, saved)) => saved,
            Err(e) if e.code == "revision_conflict" && left > 0 => continue,
            Err(e) => return Err(e.into()),
        };
        // Après l'écriture, qui tient le verrou du design.
        if let Some(screen) = locked {
            let validated: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM screen_contracts WHERE project_id = $1 AND screen_id = $2)",
            )
            .bind(project)
            .bind(screen)
            .fetch_one(&mut *tx)
            .await?;
            if validated {
                return Err(ToolError(format!(
                    "l'écran « {screen} » est validé par la personne : il ne change pas d'ici. Dites-lui de retirer la validation dans l'outil Contrat de l'éditeur, ou proposez un nouvel écran avec add_screen"
                )));
            }
        }
        record(&mut tx, user, project, tool, &answer).await?;
        tx.commit().await?;
        answer["project_id"] = json!(project);
        answer["revision"] = json!(saved.revision);
        answer["next"] = json!("Enregistré. Si le projet est ouvert dans l'éditeur WordMobile, il s'y met à jour tout seul ; sinon, dites à la personne de l'ouvrir pour voir l'écran et son code ; l'Historique garde la version d'avant.");
        return Ok(answer);
    }
}

async fn record(
    tx: &mut sqlx::PgConnection,
    user: &AuthUser,
    project: Uuid,
    tool: &str,
    answer: &Value,
) -> Result<(), ToolError> {
    let org: Uuid = sqlx::query_scalar("SELECT org_id FROM projects WHERE id = $1")
        .bind(project)
        .fetch_one(&mut *tx)
        .await?;
    audit::record(
        tx,
        user,
        Entry::new(Action::DesignEditedByApp)
            .org(org)
            .target("project", project)
            .details(json!({
                "tool": tool,
                "screen": answer["screen_id"],
                "app": user.oauth_client,
            })),
    )
    .await?;
    Ok(())
}

pub(super) fn create_project<'a>(
    state: &'a AppState,
    user: &'a AuthUser,
    args: &'a Value,
) -> BoxFut<'a> {
    Box::pin(async move {
        only(
            args,
            &["name", "screens", "tokens", "target", "services", "org_id"],
        )?;
        let name = clean_name(
            args.get("name").and_then(Value::as_str).unwrap_or_default(),
            "name",
        )?;
        let mut screens = args
            .get("screens")
            .and_then(Value::as_array)
            .cloned()
            .ok_or_else(|| ToolError("screens : liste d'écrans attendue".into()))?;
        for s in &mut screens {
            if let Some(root) = s.get_mut("root") {
                strip_notes(root);
            }
        }
        let tokens = match args.get("tokens") {
            None | Some(Value::Null) => default_tokens(),
            Some(_) => object_arg(args, "tokens")?,
        };
        let mut design = json!({
            "version": FORMAT_VERSION,
            "project": name,
            "tokens": tokens,
            "screens": screens,
        });
        if let Some(target) = text_arg(args, "target")? {
            design["target"] = json!(target);
        }
        if let Some(services) = args.get("services").filter(|v| !v.is_null()) {
            design["services"] = services.clone();
        }
        // Un projet neuf n'a pas encore de dossier « Photos ».
        photos::check(&BTreeSet::new(), &design, &[])?;
        let (document, size) = validated(&design).await?;

        let mut tx = begin_as(&state.db, user.user_id).await?;
        let org = match text_arg(args, "org_id")? {
            Some(id) => {
                Uuid::parse_str(id).map_err(|_| ToolError("org_id : id d'équipe attendu".into()))?
            }
            None => only_org(&mut tx, user).await?,
        };
        let project = projects::insert(&mut tx, state, user, org, &name).await?;
        let (_, saved) = designs::store(
            &mut tx,
            user,
            project.id,
            &document,
            size,
            None,
            state.config.keep_versions,
        )
        .await?;
        record(&mut tx, user, project.id, "create_project", &Value::Null).await?;
        tx.commit().await?;
        let ids: Vec<&Value> = document["screens"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|s| &s["id"])
            .collect();
        Ok(json!({
            "project_id": project.id,
            "name": project.name,
            "revision": saved.revision,
            "screens": ids,
            "next": "Projet créé. Dites à la personne de l'ouvrir dans l'éditeur WordMobile (Projets en ligne) pour voir les écrans et leur code.",
        }))
    })
}

/// L'équipe personnelle : la première rejointe, dont on est propriétaire. Un
/// projet n'arrive jamais sans le dire dans une équipe partagée. Sans elle :
/// la seule équipe où l'on peut créer, ou la liste pour choisir.
async fn only_org(tx: &mut sqlx::PgConnection, user: &AuthUser) -> Result<Uuid, ToolError> {
    let own: Option<Uuid> = sqlx::query_scalar(
        "SELECT org_id FROM memberships WHERE user_id = $1 AND role = 'owner'
          ORDER BY created_at, org_id LIMIT 1",
    )
    .bind(user.user_id)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(id) = own {
        return Ok(id);
    }
    let orgs: Vec<(Uuid, String)> = sqlx::query_as(
        "SELECT o.id, o.name FROM organizations o
           JOIN memberships m ON m.org_id = o.id AND m.user_id = $1
          WHERE m.role IN ('owner', 'editor')
          ORDER BY o.name, o.id LIMIT 50",
    )
    .bind(user.user_id)
    .fetch_all(tx)
    .await?;
    match orgs.as_slice() {
        [(id, _)] => Ok(*id),
        [] => Err(ToolError(
            "aucune équipe où vous pouvez créer un projet".into(),
        )),
        many => Err(ToolError(format!(
            "plusieurs équipes : demandez à la personne laquelle, puis ajoutez org_id. {}",
            many.iter()
                .map(|(id, name)| format!("« {name} » : {id}"))
                .collect::<Vec<_>>()
                .join(" ; ")
        ))),
    }
}

pub(super) fn add_screen<'a>(
    state: &'a AppState,
    user: &'a AuthUser,
    args: &'a Value,
) -> BoxFut<'a> {
    Box::pin(async move {
        only(args, &["project_id", "screen", "tokens"])?;
        let project = project_id(args)?;
        let mut screen = object_arg(args, "screen")?;
        if let Some(root) = screen.get_mut("root") {
            strip_notes(root);
        }
        change(state, user, "add_screen", project, None, |design| {
            task::merge_tokens(design, args.get("tokens")).map_err(refused)?;
            let screens = design["screens"]
                .as_array_mut()
                .ok_or_else(|| ToolError("design illisible".into()))?;
            if screens.iter().any(|s| s["id"] == screen["id"]) {
                return Err(ToolError(format!(
                    "l'id d'écran {} est déjà pris : choisissez-en un autre, ou modifiez cet écran avec update_element",
                    screen["id"]
                )));
            }
            screens.push(screen.clone());
            Ok(json!({ "screen_id": screen["id"] }))
        })
        .await
    })
}

/// Le design réduit à un écran, comme l'éditeur l'envoie à l'IA, et la place
/// de cet écran dans le design.
fn excerpt(design: &Value, id: &str) -> Result<(usize, Value), ToolError> {
    let screens = design["screens"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let at = screens.iter().position(|s| s["id"] == id).ok_or_else(|| {
        let ids: Vec<&str> = screens.iter().filter_map(|s| s["id"].as_str()).collect();
        ToolError(format!(
            "écran introuvable : {id}. Écrans du projet : {}",
            ids.join(", ")
        ))
    })?;
    let mut one = design.clone();
    one["screens"] = json!([screens[at]]);
    Ok((at, one))
}

/// Vérifie l'élément proposé avec les règles de l'IA de l'éditeur, puis le
/// pose dans le design.
fn apply_element(
    design: &mut Value,
    args: &Value,
    kind: Kind,
    screen: &str,
    place: Option<Place>,
) -> Result<Value, ToolError> {
    let element = object_arg(args, "element")?;
    let (at, one) = excerpt(design, screen)?;
    let req = Request {
        prompt: String::new(),
        design: one,
        element_id: (kind == Kind::Edit)
            .then(|| element["id"].as_str().unwrap_or_default().to_owned()),
        place,
        other_screen_ids: Vec::new(),
        imported: None,
        taste: Vec::new(),
    };
    let mut reply = json!({ "element": element });
    if let Some(tokens) = args.get("tokens").filter(|t| !t.is_null()) {
        reply["tokens"] = tokens.clone();
    }
    let proposal = task::check(kind, &req, &reply).map_err(refused)?;
    task::merge_tokens(design, Some(&proposal.tokens)).map_err(refused)?;
    let element = proposal.element.unwrap_or_default();
    let id = element["id"].as_str().unwrap_or_default().to_owned();
    let root = &mut design["screens"][at]["root"];
    match &proposal.place {
        Some(place) => {
            let index = place.index_in(root).unwrap_or(0);
            let mut parent = task::find_element(root, &place.parent_id)
                .cloned()
                .unwrap_or_default();
            if let Some(children) = parent["children"].as_array_mut() {
                children.insert(index, element);
            }
            task::replace_element(root, &place.parent_id, &parent);
        }
        None => {
            task::replace_element(root, &id, &element);
        }
    }
    Ok(json!({ "screen_id": screen, "element_id": id }))
}

pub(super) fn insert_element<'a>(
    state: &'a AppState,
    user: &'a AuthUser,
    args: &'a Value,
) -> BoxFut<'a> {
    Box::pin(async move {
        only(
            args,
            &[
                "project_id",
                "screen_id",
                "parent_id",
                "after_id",
                "element",
                "tokens",
            ],
        )?;
        let project = project_id(args)?;
        let screen = screen_id(args)?;
        let place = Place {
            parent_id: text_arg(args, "parent_id")?
                .ok_or_else(|| ToolError("parent_id : id d'un conteneur attendu".into()))?
                .to_owned(),
            after_id: text_arg(args, "after_id")?.map(str::to_owned),
            width: None,
            height: None,
        };
        change(state, user, "insert_element", project, Some(screen), |d| {
            apply_element(d, args, Kind::Insert, screen, Some(place.clone()))
        })
        .await
    })
}

/// Choisit la base et l'hébergement. Aucun écran ne change.
pub(super) fn set_services<'a>(
    state: &'a AppState,
    user: &'a AuthUser,
    args: &'a Value,
) -> BoxFut<'a> {
    Box::pin(async move {
        only(args, &["project_id", "database", "hosting"])?;
        let project = project_id(args)?;
        let choice = |name| {
            text_arg(args, name)?.ok_or_else(|| ToolError(format!("{name} : choix attendu")))
        };
        let services = json!({ "database": choice("database")?, "hosting": choice("hosting")? });
        change(state, user, "set_services", project, None, |design| {
            design["services"] = services.clone();
            Ok(json!({ "services": services }))
        })
        .await
    })
}

pub(super) fn update_element<'a>(
    state: &'a AppState,
    user: &'a AuthUser,
    args: &'a Value,
) -> BoxFut<'a> {
    Box::pin(async move {
        only(args, &["project_id", "screen_id", "element", "tokens"])?;
        let project = project_id(args)?;
        let screen = screen_id(args)?;
        change(state, user, "update_element", project, Some(screen), |d| {
            apply_element(d, args, Kind::Edit, screen, None)
        })
        .await
    })
}

pub(super) fn link_element<'a>(
    state: &'a AppState,
    user: &'a AuthUser,
    args: &'a Value,
) -> BoxFut<'a> {
    Box::pin(async move {
        only(
            args,
            &[
                "project_id",
                "screen_id",
                "element_id",
                "tab",
                "to",
                "back",
                "transition",
            ],
        )?;
        let project = project_id(args)?;
        let screen = screen_id(args)?;
        let element = text_arg(args, "element_id")?
            .ok_or_else(|| ToolError("element_id : id d'élément attendu".into()))?;
        let back = args.get("back").and_then(Value::as_bool).unwrap_or(false);
        let mut action = match (text_arg(args, "to")?, back) {
            (Some(to), false) => json!({ "navigate": to }),
            (None, true) => json!({ "back": true }),
            _ => return Err(ToolError("donnez to (id d'écran) ou back: true".into())),
        };
        if let Some(t) = text_arg(args, "transition")? {
            action["transition"] = json!(t);
        }
        let tab = match args.get("tab") {
            None | Some(Value::Null) => None,
            Some(v) => Some(
                v.as_u64()
                    .and_then(|n| usize::try_from(n).ok())
                    .ok_or_else(|| ToolError("tab : numéro d'onglet attendu".into()))?,
            ),
        };
        change(
            state,
            user,
            "link_element",
            project,
            Some(screen),
            |design| {
                let (at, _) = excerpt(design, screen)?;
                let root = &mut design["screens"][at]["root"];
                let mut el = task::find_element(root, element)
                    .cloned()
                    .ok_or_else(|| ToolError(format!("élément introuvable : {element}")))?;
                match tab {
                    None => el["action"] = action.clone(),
                    Some(n) => match el["tabs"].get_mut(n) {
                        Some(t) => t["action"] = action.clone(),
                        None => {
                            return Err(ToolError(format!("« {element} » n'a pas d'onglet {n}")))
                        }
                    },
                }
                task::replace_element(root, element, &el);
                Ok(json!({ "screen_id": screen, "element_id": element }))
            },
        )
        .await
    })
}
