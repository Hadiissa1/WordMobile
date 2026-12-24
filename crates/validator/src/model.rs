//! Types Rust du format, pour le serveur et les outils. On ne les obtient
//! qu'à travers [`crate::parse_design`], donc toujours après validation :
//! les règles fines (formats, bornes, tokens) sont garanties par le
//! validateur, pas par ces types.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Design {
    pub version: String,
    pub project: String,
    pub tokens: Tokens,
    pub screens: Vec<Screen>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub brief: Option<String>,
    /// Techno du projet, choisie au démarrage (format 0.2) : même forme que
    /// l'id d'un profil de cible (`react-native`, `flutter`, `swiftui`...).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    /// Base de données et hébergement du serveur de l'application (format 0.2).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub services: Option<Services>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Services {
    pub database: String,
    pub hosting: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tokens {
    pub color: BTreeMap<String, String>,
    pub space: Vec<f64>,
    pub radius: BTreeMap<String, f64>,
    pub font: Font,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dark: Option<DarkTokens>,
    /// Tokens de mouvement (format 0.2) : durée et courbe, par nom.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub motion: Option<BTreeMap<String, MotionToken>>,
}

/// Courbe d'une animation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Easing {
    Linear,
    EaseIn,
    EaseOut,
    EaseInOut,
    Spring,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MotionToken {
    /// Durée en millisecondes (entier, 0 à 2000).
    pub duration: f64,
    pub easing: Easing,
}

/// Effet d'apparition d'un élément.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EnterEffect {
    Fade,
    FadeUp,
    SlideUp,
    ScaleIn,
    CountUp,
}

/// Effet au toucher.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PressEffect {
    PressScale,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Enter {
    pub effect: EnterEffect,
    /// Token `motion.<nom>`.
    pub timing: String,
    /// Délai avant le départ, en millisecondes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delay: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Press {
    pub effect: PressEffect,
    /// Token `motion.<nom>`.
    pub timing: String,
}

/// Effet qui dure tant que l'élément est affiché.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LoopEffect {
    Pulse,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Loop {
    pub effect: LoopEffect,
    /// Token `motion.<nom>` : la durée d'un aller, puis autant pour le retour.
    pub timing: String,
}

/// Animations d'un élément (format 0.2). Quels champs sont permis dépend du
/// type d'élément ; c'est le validateur qui le garantit.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Motion {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub enter: Option<Enter>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub press: Option<Press>,
    /// Écart entre l'apparition de deux enfants successifs, en millisecondes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stagger: Option<f64>,
    #[serde(default, rename = "loop", skip_serializing_if = "Option::is_none")]
    pub loop_: Option<Loop>,
}

/// Une note posée sur un élément : ce que la personne veut voir changer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Note {
    pub text: String,
    /// La note est réglée : elle n'est plus transmise à Claude Code.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub done: Option<bool>,
}

/// Comment un écran arrive quand un lien l'ouvre.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Transition {
    /// Glisse depuis la droite (valeur par défaut).
    #[default]
    Push,
    /// Monte depuis le bas.
    Modal,
    Fade,
    None,
}

/// Ce qui se passe au toucher (étape 10) : `navigate` ou `back`, jamais les
/// deux ; c'est le validateur qui le garantit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Action {
    /// Id de l'écran à ouvrir.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub navigate: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transition: Option<Transition>,
    /// Revenir à l'écran précédent (toujours `true`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub back: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Font {
    pub family: String,
    pub variants: BTreeMap<String, FontVariant>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct FontVariant {
    pub size: f64,
    pub weight: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line_height: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DarkTokens {
    pub color: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Device {
    #[serde(rename = "iphone-15")]
    Iphone15,
    #[serde(rename = "pixel-8")]
    Pixel8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
}

/// Ce que montre un écran quand il n'a pas (encore) son contenu.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StateKind {
    Loading,
    Empty,
    Error,
}

/// L'écran est un état d'un autre (étape 14), pas une page de plus.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScreenState {
    /// Id de l'écran dont c'est un état.
    pub of: String,
    pub kind: StateKind,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Screen {
    pub id: String,
    pub name: String,
    pub device: Device,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub theme: Option<Theme>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state: Option<ScreenState>,
    pub root: Element,
}

/// Dimension : nombre en points ou texte (token `space.*`/`radius.*`, ou
/// `fill`/`hug` pour largeur et hauteur).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Size {
    Points(f64),
    Named(String),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Sides {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub x: Option<Size>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub y: Option<Size>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub top: Option<Size>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub right: Option<Size>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bottom: Option<Size>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left: Option<Size>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Spacing {
    All(Size),
    Sides(Sides),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Shadow {
    None,
    Sm,
    Md,
    Lg,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Style {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bg: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub radius: Option<Size>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub padding: Option<Spacing>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub margin: Option<Spacing>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub border_width: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub border_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<Size>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<Size>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub flex: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opacity: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shadow: Option<Shadow>,
}

/// Un élément de l'arbre d'un écran, distingué par son champ `type`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Element {
    Column(Container),
    Row(Container),
    Card(Container),
    List(Container),
    Text(Text),
    Button(Button),
    Input(Input),
    Image(Image),
    Icon(Icon),
    Header(Header),
    #[serde(rename = "tabbar")]
    TabBar(TabBar),
    Drawing(Drawing),
    Scene(Scene),
    Chart(Chart),
    Table(Table),
    Diagram(Diagram),
}

impl Element {
    /// Id de l'élément.
    pub fn id(&self) -> &str {
        match self {
            Element::Column(c) | Element::Row(c) | Element::Card(c) | Element::List(c) => &c.id,
            Element::Text(e) => &e.id,
            Element::Button(e) => &e.id,
            Element::Input(e) => &e.id,
            Element::Image(e) => &e.id,
            Element::Icon(e) => &e.id,
            Element::Header(e) => &e.id,
            Element::TabBar(e) => &e.id,
            Element::Drawing(e) => &e.id,
            Element::Scene(e) => &e.id,
            Element::Chart(e) => &e.id,
            Element::Table(e) => &e.id,
            Element::Diagram(e) => &e.id,
        }
    }

    /// Animations de l'élément, s'il en a.
    pub fn motion(&self) -> Option<&Motion> {
        match self {
            Element::Column(c) | Element::Row(c) | Element::Card(c) | Element::List(c) => {
                c.motion.as_ref()
            }
            Element::Text(e) => e.motion.as_ref(),
            Element::Button(e) => e.motion.as_ref(),
            Element::Input(e) => e.motion.as_ref(),
            Element::Image(e) => e.motion.as_ref(),
            Element::Icon(e) => e.motion.as_ref(),
            Element::Header(e) => e.motion.as_ref(),
            Element::TabBar(e) => e.motion.as_ref(),
            Element::Drawing(e) => e.motion.as_ref(),
            Element::Scene(e) => e.motion.as_ref(),
            Element::Chart(e) => e.motion.as_ref(),
            Element::Table(e) => e.motion.as_ref(),
            Element::Diagram(e) => e.motion.as_ref(),
        }
    }

    /// Notes posées sur l'élément.
    pub fn notes(&self) -> &[Note] {
        let notes = match self {
            Element::Column(c) | Element::Row(c) | Element::Card(c) | Element::List(c) => &c.notes,
            Element::Text(e) => &e.notes,
            Element::Button(e) => &e.notes,
            Element::Input(e) => &e.notes,
            Element::Image(e) => &e.notes,
            Element::Icon(e) => &e.notes,
            Element::Header(e) => &e.notes,
            Element::TabBar(e) => &e.notes,
            Element::Drawing(e) => &e.notes,
            Element::Scene(e) => &e.notes,
            Element::Chart(e) => &e.notes,
            Element::Table(e) => &e.notes,
            Element::Diagram(e) => &e.notes,
        };
        notes.as_deref().unwrap_or_default()
    }

    /// Nombre de notes encore à faire sur l'élément.
    pub fn open_notes(&self) -> usize {
        self.notes().iter().filter(|n| n.done != Some(true)).count()
    }

    /// Ids des écrans que l'élément ouvre (un par onglet relié pour une barre
    /// d'onglets, un par icône reliée pour une barre de titre).
    pub fn targets(&self) -> Vec<&str> {
        let actions: Vec<&Option<Action>> = match self {
            Element::Row(c) | Element::Card(c) => vec![&c.action],
            Element::Button(e) => vec![&e.action],
            Element::Image(e) => vec![&e.action],
            Element::Icon(e) => vec![&e.action],
            Element::TabBar(e) => e.tabs.iter().map(|t| &t.action).collect(),
            Element::Header(e) => {
                return e
                    .actions
                    .iter()
                    .flatten()
                    .filter_map(|a| match a {
                        HeaderAction::Linked(l) => l.action.navigate.as_deref(),
                        HeaderAction::Icon(_) => None,
                    })
                    .collect()
            }
            _ => Vec::new(),
        };
        actions
            .into_iter()
            .filter_map(|a| a.as_ref()?.navigate.as_deref())
            .collect()
    }

    /// Enfants directs (vide pour une feuille).
    pub fn children(&self) -> &[Element] {
        match self {
            Element::Column(c) | Element::Row(c) | Element::Card(c) | Element::List(c) => {
                &c.children
            }
            _ => &[],
        }
    }

    /// Parcourt l'arbre en profondeur, sans récursion (pile explicite), avec
    /// la profondeur de chaque élément (la racine est au niveau 1).
    pub fn walk(&self, mut visit: impl FnMut(&Element, usize)) {
        let mut stack = vec![(self, 1usize)];
        while let Some((el, depth)) = stack.pop() {
            visit(el, depth);
            for child in el.children().iter().rev() {
                stack.push((child, depth + 1));
            }
        }
    }
}

macro_rules! element_struct {
    ($(#[$m:meta])* $name:ident { $($(#[$fm:meta])* $field:ident : $ty:ty),* $(,)? }) => {
        $(#[$m])*
        #[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
        #[serde(deny_unknown_fields)]
        pub struct $name {
            pub id: String,
            /// Intention lisible par Claude Code, ex. « bouton principal ».
            #[serde(default, skip_serializing_if = "Option::is_none")]
            pub role: Option<String>,
            #[serde(default, skip_serializing_if = "Option::is_none")]
            pub style: Option<Style>,
            /// Animations (format 0.2).
            #[serde(default, skip_serializing_if = "Option::is_none")]
            pub motion: Option<Motion>,
            /// Notes de l'équipe (étape 9, format 0.2).
            #[serde(default, skip_serializing_if = "Option::is_none")]
            pub notes: Option<Vec<Note>>,
            $($(#[$fm])* pub $field: $ty,)*
        }
    };
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Align {
    Start,
    Center,
    End,
    Stretch,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Justify {
    Start,
    Center,
    End,
    Between,
    Around,
}

/// Jeu de données montré par un conteneur (étape 19).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CollectionBind {
    pub collection: String,
    /// Chaque enfant montre un exemple ; sinon, tout le conteneur en montre un.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub each: Option<bool>,
}

/// Champ de l'exemple montré par un texte ou une image (étape 19).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FieldBind {
    pub field: String,
}

element_struct!(
    /// Conteneur Flexbox : `column`, `row`, `card` ou `list`.
    Container {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        gap: Option<Size>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        align: Option<Align>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        justify: Option<Justify>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        scroll: Option<bool>,
        /// Seulement sur `row` et `card`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        action: Option<Action>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        bind: Option<CollectionBind>,
        children: Vec<Element>,
    }
);

element_struct!(Text {
    content: String,
    /// Token `font.<nom>`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    variant: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    bind: Option<FieldBind>,
});

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ButtonVariant {
    Primary,
    Secondary,
    Ghost,
}

element_struct!(Button {
    label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    variant: Option<ButtonVariant>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    icon: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    action: Option<Action>,
});

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InputKind {
    Text,
    Email,
    Password,
    Number,
    Search,
}

element_struct!(Input {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    placeholder: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    kind: Option<InputKind>,
});

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Fit {
    Cover,
    Contain,
}

element_struct!(Image {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    src: Option<String>,
    alt: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    fit: Option<Fit>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    action: Option<Action>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    bind: Option<FieldBind>,
});

element_struct!(Icon {
    name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    size: Option<Size>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    action: Option<Action>,
});

/// Icône d'une barre de titre : son nom, ou son nom et ce qu'elle ouvre.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum HeaderAction {
    Icon(String),
    Linked(LinkedIcon),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LinkedIcon {
    pub icon: String,
    pub action: Action,
}

element_struct!(Header {
    title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    back: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    actions: Option<Vec<HeaderAction>>,
});

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tab {
    pub label: String,
    pub icon: String,
    /// Écran ouvert par l'onglet (`navigate` seulement).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub action: Option<Action>,
}

element_struct!(TabBar {
    tabs: Vec<Tab>,
    /// Index de l'onglet actif (`1.0` est accepté comme `1`, comme en JSON).
    #[serde(default, skip_serializing_if = "Option::is_none", deserialize_with = "integral_index")]
    active: Option<u32>,
});

fn integral_index<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<u32>, D::Error> {
    let n = f64::deserialize(d)?;
    if n >= 0.0 && n.fract() == 0.0 && n <= f64::from(u32::MAX) {
        // Conversion exacte : entier positif dans les bornes de u32.
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        Ok(Some(n as u32))
    } else {
        Err(serde::de::Error::custom("index d'onglet entier attendu"))
    }
}

/* ---------- Éléments visuels ---------- */

element_struct!(
    /// Dessin 2D : des formes dans un repère `view` (y vers le bas).
    Drawing {
        alt: String,
        view: View,
        shapes: Vec<Shape>,
    }
);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct View {
    pub width: f64,
    pub height: f64,
}

/// Une forme ; les champs présents dépendent de `shape` (garanti par le
/// validateur).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Shape {
    pub shape: ShapeKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fill: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stroke: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stroke_width: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opacity: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub x: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub y: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub radius: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cx: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cy: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rx: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ry: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub points: Option<Vec<[f64; 2]>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub d: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub anchor: Option<Anchor>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ShapeKind {
    Rect,
    Ellipse,
    Line,
    Polygon,
    Path,
    Text,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Anchor {
    Start,
    Middle,
    End,
}

element_struct!(
    /// Scène 3D : des volumes simples, y vers le haut.
    Scene {
        alt: String,
        objects: Vec<Object3d>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        camera: Option<Camera>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        spin: Option<bool>,
    }
);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Object3d {
    pub shape: Solid,
    pub size: [f64; 3],
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub position: Option<[f64; 3]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rotation: Option<[f64; 3]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Solid {
    Box,
    Sphere,
    Cylinder,
    Cone,
    Torus,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Camera {
    pub yaw: f64,
    pub pitch: f64,
}

element_struct!(
    /// Graphique : une série de valeurs.
    Chart {
        alt: String,
        kind: ChartKind,
        data: Vec<Point>,
    }
);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChartKind {
    Bar,
    Line,
    Area,
    Donut,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Point {
    pub label: String,
    pub value: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

element_struct!(
    /// Tableau : autant de cellules par ligne que de colonnes.
    Table {
        columns: Vec<String>,
        rows: Vec<Vec<String>>,
    }
);

element_struct!(
    /// Diagramme : des nœuds reliés, placés automatiquement.
    Diagram {
        alt: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        direction: Option<Direction>,
        nodes: Vec<Node>,
        links: Vec<NodeLink>,
    }
);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Down,
    Right,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Node {
    pub id: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shape: Option<NodeShape>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NodeShape {
    Box,
    Pill,
    Diamond,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NodeLink {
    pub from: String,
    pub to: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
}
