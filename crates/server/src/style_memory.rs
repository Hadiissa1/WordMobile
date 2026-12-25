//! Mémoire du style (étape 15) : ce que la personne accepte et refuse dans
//! les propositions de l'IA, et les préférences qu'on en tire.
//!
//! L'éditeur envoie des **leçons** (« bouton, coins en pilule, accepté »),
//! prises dans une liste fermée. Une préférence apparaît quand au moins
//! [`MIN_VOTES`] propositions différentes vont dans le même sens : une seule
//! proposition, même longue, ne fait pas un goût. Seules les
//! [`WINDOW`] dernières voix comptent, pour suivre un goût qui change.

use std::collections::{BTreeMap, HashMap};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{Postgres, Transaction};
use uuid::Uuid;

/// Voix nécessaires avant de retenir une préférence.
const MIN_VOTES: usize = 2;
/// Voix prises en compte pour une propriété d'une famille (les plus récentes).
const WINDOW: usize = 8;
/// Leçons gardées par personne ; les plus anciennes partent d'abord.
const MAX_LESSONS: i64 = 1_000;
/// Leçons d'un seul clic.
pub const MAX_PER_DECISION: usize = 80;
/// Préférences données à l'IA.
const MAX_IN_PROMPT: usize = 12;

/// Familles d'éléments et leur nom.
const FAMILIES: &[(&str, &str)] = &[
    ("button", "Boutons"),
    ("card", "Cartes"),
    ("title", "Titres"),
    ("text", "Textes"),
    ("input", "Champs"),
    ("icon", "Icônes"),
    ("visual", "Images et visuels"),
    ("zone", "Blocs"),
    ("nav", "Barres"),
    ("screen", "Écrans"),
];

/// Traits (`propriété-valeur`) et leur description.
const TRAITS: &[(&str, &str)] = &[
    ("radius-square", "coins droits"),
    ("radius-soft", "coins légèrement arrondis"),
    ("radius-round", "coins bien arrondis"),
    ("radius-pill", "coins en pilule"),
    ("padding-tight", "marges intérieures serrées"),
    ("padding-medium", "marges intérieures moyennes"),
    ("padding-airy", "marges intérieures larges"),
    ("gap-tight", "éléments rapprochés"),
    ("gap-medium", "éléments moyennement espacés"),
    ("gap-airy", "éléments bien espacés"),
    ("shadow-none", "sans ombre"),
    ("shadow-light", "ombre légère"),
    ("shadow-strong", "ombre marquée"),
    ("border-none", "sans bordure"),
    ("border-thin", "bordure fine"),
    ("border-thick", "bordure épaisse"),
    ("fill-vivid", "fond de couleur vive"),
    ("fill-pale", "fond clair"),
    ("fill-dark", "fond sombre"),
    ("variant-primary", "style principal, plein"),
    ("variant-secondary", "style secondaire"),
    ("variant-ghost", "style discret, sans fond"),
    ("size-medium", "taille moyenne"),
    ("size-large", "grande taille"),
    ("size-huge", "très grande taille"),
    ("weight-regular", "graisse normale"),
    ("weight-semibold", "graisse demi-grasse"),
    ("weight-bold", "graisse grasse"),
    ("align-start", "contenu aligné au début"),
    ("align-center", "contenu centré"),
    ("enter-none", "sans animation d'apparition"),
    ("enter-fade", "apparition en fondu"),
    ("enter-fadeUp", "apparition en fondu vers le haut"),
    ("enter-slideUp", "apparition en glissant vers le haut"),
    ("enter-scaleIn", "apparition en grandissant"),
    ("enter-slideLeft", "apparition depuis la droite"),
    ("enter-slideRight", "apparition depuis la gauche"),
    ("enter-dropIn", "apparition en tombant d'en haut"),
    ("enter-flipIn", "apparition en basculant"),
    ("press-none", "sans effet au toucher"),
    ("press-scale", "effet au toucher"),
    ("add-image", "ajout d'une image"),
    ("add-icon", "ajout d'une icône"),
    ("add-drawing", "ajout d'un dessin 2D"),
    ("add-scene", "ajout d'un objet 3D"),
    ("add-chart", "ajout d'un graphique"),
];

fn name_of(list: &[(&str, &'static str)], key: &str) -> Option<&'static str> {
    list.iter().find(|(k, _)| *k == key).map(|(_, name)| *name)
}

/// Une leçon envoyée par l'éditeur.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Lesson {
    pub family: String,
    #[serde(rename = "trait")]
    pub trait_: String,
    pub accepted: bool,
}

impl Lesson {
    pub fn is_known(&self) -> bool {
        is_known(&self.family, &self.trait_)
    }
}

pub fn is_known(family: &str, trait_: &str) -> bool {
    name_of(FAMILIES, family).is_some() && name_of(TRAITS, trait_).is_some()
}

/// Une leçon enregistrée.
#[derive(Debug, Clone, sqlx::FromRow)]
struct Row {
    review_id: Uuid,
    family: String,
    #[sqlx(rename = "trait")]
    trait_: String,
    accepted: bool,
    created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Preference {
    pub family: String,
    #[serde(rename = "trait")]
    pub trait_: String,
    /// Vrai : à faire. Faux : à éviter.
    pub likes: bool,
    /// Propositions où ce trait a été accepté, puis refusé.
    pub accepted: usize,
    pub refused: usize,
    /// En français, pour la personne comme pour l'IA.
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct StyleMemory {
    pub preferences: Vec<Preference>,
    /// Propositions relues dont il reste une leçon.
    pub reviews: usize,
}

/// Une voix : ce qu'une proposition relue dit d'un trait.
struct Vote<'a> {
    trait_: &'a str,
    accepted: bool,
    at: DateTime<Utc>,
}

/// Tire les préférences des leçons, les plus sûres d'abord.
fn learn(rows: &[Row]) -> StyleMemory {
    // Une voix par proposition et par trait ; autant de oui que de non : aucune.
    let mut sums: HashMap<(Uuid, &str, &str), (i32, DateTime<Utc>)> = HashMap::new();
    for r in rows.iter().filter(|r| is_known(&r.family, &r.trait_)) {
        let s = sums
            .entry((r.review_id, &r.family, &r.trait_))
            .or_insert((0, r.created_at));
        s.0 += if r.accepted { 1 } else { -1 };
        s.1 = s.1.max(r.created_at);
    }
    let mut votes: BTreeMap<(&str, &str), Vec<Vote>> = BTreeMap::new();
    for ((_, family, trait_), (sum, at)) in sums {
        if sum != 0 {
            let property = trait_.split('-').next().unwrap_or_default();
            votes.entry((family, property)).or_default().push(Vote {
                trait_,
                accepted: sum > 0,
                at,
            });
        }
    }

    let mut out: Vec<Preference> = Vec::new();
    for ((family, property), mut votes) in votes {
        votes.sort_by(|a, b| b.at.cmp(&a.at).then(a.trait_.cmp(b.trait_)));
        votes.truncate(WINDOW);
        // (accepté, refusé, rang de la voix la plus récente)
        let mut tally: BTreeMap<&str, (usize, usize, usize)> = BTreeMap::new();
        for (rank, v) in votes.iter().enumerate() {
            let t = tally.entry(v.trait_).or_insert((0, 0, rank));
            if v.accepted {
                t.0 += 1;
            } else {
                t.1 += 1;
            }
        }
        let sure =
            |agree: usize, against: usize| agree >= MIN_VOTES && agree * 4 >= (agree + against) * 3;
        // Les valeurs d'une propriété s'excluent : une seule est aimée. Les
        // ajouts, eux, vont ensemble.
        let best = tally
            .iter()
            .filter(|(_, (yes, no, _))| sure(*yes, *no))
            .max_by_key(|(_, (yes, _, rank))| (*yes, std::cmp::Reverse(*rank)))
            .map(|(t, _)| *t);
        for (trait_, (accepted, refused, _)) in tally {
            let likes = sure(accepted, refused) && (property == "add" || Some(trait_) == best);
            if !likes && !sure(refused, accepted) {
                continue;
            }
            let (Some(on), Some(what)) = (name_of(FAMILIES, family), name_of(TRAITS, trait_))
            else {
                continue;
            };
            out.push(Preference {
                family: family.to_owned(),
                trait_: trait_.to_owned(),
                likes,
                accepted,
                refused,
                text: format!("{on} : {what}"),
            });
        }
    }
    // Tri stable : à égalité, l'ordre alphabétique des familles.
    out.sort_by_key(|p| std::cmp::Reverse(p.accepted.abs_diff(p.refused)));
    let mut reviews: Vec<Uuid> = rows.iter().map(|r| r.review_id).collect();
    reviews.sort_unstable();
    reviews.dedup();
    StyleMemory {
        preferences: out,
        reviews: reviews.len(),
    }
}

/// Les lignes données à l'IA avec une demande.
pub fn prompt_lines(memory: &StyleMemory) -> Vec<String> {
    memory
        .preferences
        .iter()
        .take(MAX_IN_PROMPT)
        .map(|p| format!("{} : {}", if p.likes { "aime" } else { "évite" }, p.text))
        .collect()
}

/// Mémoire de la personne au nom de qui la transaction est ouverte.
pub async fn load(tx: &mut Transaction<'_, Postgres>, user: Uuid) -> sqlx::Result<StyleMemory> {
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT review_id, family, trait, accepted, created_at
           FROM style_lessons WHERE user_id = $1",
    )
    .bind(user)
    .fetch_all(&mut **tx)
    .await?;
    Ok(learn(&rows))
}

/// Enregistre un clic. Le renvoyer remplace ses leçons : rien n'est compté deux fois.
pub async fn record(
    tx: &mut Transaction<'_, Postgres>,
    user: Uuid,
    decision: Uuid,
    review: Uuid,
    lessons: &[Lesson],
) -> sqlx::Result<()> {
    forget_decision(tx, user, decision).await?;
    let families: Vec<&str> = lessons.iter().map(|l| l.family.as_str()).collect();
    let traits: Vec<&str> = lessons.iter().map(|l| l.trait_.as_str()).collect();
    let accepted: Vec<bool> = lessons.iter().map(|l| l.accepted).collect();
    sqlx::query(
        "INSERT INTO style_lessons (user_id, decision_id, review_id, family, trait, accepted)
         SELECT $1, $2, $3, * FROM unnest($4::text[], $5::text[], $6::boolean[])
         ON CONFLICT DO NOTHING",
    )
    .bind(user)
    .bind(decision)
    .bind(review)
    .bind(&families)
    .bind(&traits)
    .bind(&accepted)
    .execute(&mut **tx)
    .await?;
    sqlx::query(
        "DELETE FROM style_lessons WHERE user_id = $1 AND created_at <
           (SELECT created_at FROM style_lessons WHERE user_id = $1
             ORDER BY created_at DESC OFFSET $2 LIMIT 1)",
    )
    .bind(user)
    .bind(MAX_LESSONS)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

/// Le clic a été annulé.
pub async fn forget_decision(
    tx: &mut Transaction<'_, Postgres>,
    user: Uuid,
    decision: Uuid,
) -> sqlx::Result<()> {
    sqlx::query("DELETE FROM style_lessons WHERE user_id = $1 AND decision_id = $2")
        .bind(user)
        .bind(decision)
        .execute(&mut **tx)
        .await?;
    Ok(())
}

/// Oublie une préférence, ou tout (`None`).
pub async fn forget(
    tx: &mut Transaction<'_, Postgres>,
    user: Uuid,
    only: Option<(&str, &str)>,
) -> sqlx::Result<()> {
    let (family, trait_) = only.unzip();
    sqlx::query(
        "DELETE FROM style_lessons
          WHERE user_id = $1 AND ($2::text IS NULL OR (family = $2 AND trait = $3))",
    )
    .bind(user)
    .bind(family)
    .bind(trait_)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `(proposition, famille, trait, accepté)`, de la plus ancienne à la plus récente.
    fn memory(lessons: &[(u128, &str, &str, bool)]) -> Vec<String> {
        let rows: Vec<Row> = lessons
            .iter()
            .enumerate()
            .map(|(i, (review, family, trait_, accepted))| Row {
                review_id: Uuid::from_u128(*review),
                family: (*family).into(),
                trait_: (*trait_).into(),
                accepted: *accepted,
                created_at: DateTime::from_timestamp(i as i64, 0).unwrap(),
            })
            .collect();
        prompt_lines(&learn(&rows))
    }

    #[test]
    fn a_taste_needs_two_proposals_that_agree() {
        let pill = |review, accepted| (review, "button", "radius-pill", accepted);
        // Trois boutons dans la même proposition : une seule voix.
        assert!(memory(&[pill(1, true), pill(1, true), pill(1, true)]).is_empty());
        assert_eq!(
            memory(&[pill(1, true), pill(2, true)]),
            ["aime : Boutons : coins en pilule"]
        );
        assert_eq!(
            memory(&[pill(1, false), pill(2, false)]),
            ["évite : Boutons : coins en pilule"]
        );
        // Un oui, un non : pas d'avis.
        assert!(memory(&[pill(1, true), pill(2, false)]).is_empty());
        // Dans une même proposition, accepté ici et refusé là : pas de voix.
        assert!(memory(&[pill(1, true), pill(2, true), pill(2, false)]).is_empty());
        // Trois sur quatre suffisent ; deux sur trois, non.
        assert!(memory(&[pill(1, true), pill(2, false), pill(3, true)]).is_empty());
        assert_eq!(
            memory(&[pill(1, true), pill(2, false), pill(3, true), pill(4, true)]).len(),
            1
        );
    }

    #[test]
    fn one_value_per_property_and_the_taste_can_change() {
        let mut said = Vec::new();
        for review in 0..8 {
            said.push((review, "card", "shadow-strong", true));
        }
        assert_eq!(memory(&said), ["aime : Cartes : ombre marquée"]);
        for review in 8..12 {
            said.push((review, "card", "shadow-none", true));
        }
        // Quatre partout : la plus récente l'emporte.
        assert_eq!(memory(&said), ["aime : Cartes : sans ombre"]);
        // Les ajouts ne s'excluent pas.
        let both = memory(&[
            (1, "screen", "add-image", true),
            (2, "screen", "add-image", true),
            (3, "screen", "add-icon", true),
            (4, "screen", "add-icon", true),
        ]);
        assert_eq!(both.len(), 2);
    }

    #[test]
    fn a_trait_removed_from_the_list_is_ignored() {
        assert!(memory(&[
            (1, "button", "old-thing", true),
            (2, "button", "old-thing", true)
        ])
        .is_empty());
    }

    #[test]
    fn the_editor_knows_the_same_list() {
        let shared: serde_json::Value =
            serde_json::from_str(include_str!("../../../conformance/style-traits.json")).unwrap();
        let keys = |list: &[(&str, &str)]| {
            serde_json::json!(list.iter().map(|(k, _)| *k).collect::<Vec<_>>())
        };
        assert_eq!(shared["families"], keys(FAMILIES));
        assert_eq!(shared["traits"], keys(TRAITS));
    }
}
