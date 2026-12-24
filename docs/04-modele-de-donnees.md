# 4. Modèle de données

## Le format aujourd'hui, la base de données demain

**Aujourd'hui**, WordMobile n'a **aucune base de données** : seul le format existe. **Dans la version produit** (🔜), les comptes, projets, versions et commentaires seront dans **PostgreSQL**, et chaque design y sera stocké en `jsonb` dans ce même format. Le schéma de la base est dans [Architecture produit](11-architecture-produit.md#modèle-de-données-postgresql).

Le plan initial, remplacé depuis, prévoyait des fichiers locaux : les designs sont des **fichiers JSON locaux** (`*.wordmobile.json`). Le plan prévoit de les ranger dans `~/WordMobile/` (🔜), hors de tout dépôt Git. Une synchronisation cloud est envisagée pour plus tard, sans choix technique à ce jour.

Le « modèle de données » est donc le **format du fichier**, défini en Zod dans `packages/schema/src/`.

## Diagramme du format

```mermaid
classDiagram
    direction LR
    class Design {
        version: "0.1" | "0.2"
        project: string
        tokens: Tokens
        screens: Screen[], au moins 1
        brief?: string
        target?: techno du projet (0.2)
    }
    class Tokens {
        color: map nom → hex
        space: number[], au moins 1
        radius: map nom → number
        font: family + variants
        dark?: color map
        motion?: map nom → durée + courbe (0.2)
    }
    class FontVariant {
        size: number
        weight: 100..900
        lineHeight?: number
    }
    class Screen {
        id: string
        name: string
        device: "iphone-15" | "pixel-8"
        theme?: "light" | "dark"
        root: Element
    }
    class Element {
        <<union discriminée par type>>
        id: string
        role?: string
        style?: Style
        notes?: Note[], 1 à 20 (0.2)
        action?: lien vers un écran ou retour (0.2)
    }
    class Container {
        type: column | row | card | list
        gap? align? justify? scroll?
        bind?: jeu de données (0.2)
        children: Element[]
    }
    class Feuilles {
        text · button · input · image
        icon · header · tabbar
    }
    class Style {
        bg? color? borderColor?: ColorValue
        radius? padding? margin?: SizeValue
        width? height?: SizeValue | fill | hug
        flex? opacity? borderWidth? shadow?
    }

    Design "1" *-- "1" Tokens
    Design "1" *-- "1..*" Screen
    Tokens "1" *-- "*" FontVariant : font.variants
    Screen "1" *-- "1" Element : root
    Element <|-- Container
    Element <|-- Feuilles
    Container "1" *-- "*" Element : children
    Element ..> Style
    Style ..> Tokens : références "color.x", "space.n"…
```

La relation clé est la dernière : un `Style` ne contient pas de valeurs, il **référence** des tokens. C'est `validateDesign` qui vérifie que ces références existent (voir [Référence du code](05-reference-code.md#validatets)).

## Les tokens et leurs références

Fichier : `packages/schema/src/tokens.ts`.

| Groupe | Forme dans `tokens` | Forme d'une référence | Exemple réel (ShopyLine) |
| --- | --- | --- | --- |
| `color` | objet nom → hex | `color.<nom>` | `color.primary` → `#FF6B00` |
| `space` | **tableau** de nombres | `space.<index>` | `space.4` → `16` (5ᵉ valeur de `[0, 4, 8, 12, 16, 24, 32]`) |
| `radius` | objet nom → nombre | `radius.<nom>` | `radius.md` → `12` |
| `font` | `family` + `variants` | `font.<variante>` | `font.title` → 24 / 700 / 32 |

Attention au piège de `space` : c'est un **index** dans un tableau, pas un nom. `space.4` vaut 16, pas 4.

Une valeur de style peut aussi être littérale : un hex (`"#123456"`) pour une couleur, un nombre pour une taille. Les références sont préférées, car elles se relient au thème du projet.

## Les 16 types d'éléments

Fichier : `packages/schema/src/elements.ts`. Tous partagent `id` (lettres, chiffres, `_`, `-`), `role` et `style` optionnels.

| Type | Champs propres | Exemple dans `examples/shopyline.wordmobile.json` |
| --- | --- | --- |
| `column`, `row`, `card`, `list` | `children`, `gap`, `align`, `justify`, `scroll` | `page`, `content`, `promo`, `products` |
| `text` | `content`, `variant` | `hello` (« Bonjour Hadi », `font.title`) |
| `button` | `label`, `variant` (primary / secondary / ghost), `icon` | `submit`, `promo-cta` |
| `input` | `placeholder`, `label`, `kind` (text / email / password / number / search) | `search`, `email`, `password` |
| `image` | `alt` (obligatoire), `src`, `fit` | `product-1-img` |
| `icon` | `name`, `size` | `logo` |
| `header` | `title`, `back`, `actions` | `top` |
| `tabbar` | `tabs` (2 à 6, `label` + `icon`), `active` | `tabs` |
| `drawing`, `scene`, `chart`, `table`, `diagram` | Voir [Choisir une zone, visuels 2D et 3D](29-zone-et-visuels.md) (format 0.2) | — |

`alt` est obligatoire sur `image` et sur les visuels (sauf `table`) : chacun a un texte alternatif dès la conception.

## Appareils

Fichier : `packages/schema/src/design.ts`, constante `DEVICES`.

| Valeur de `device` | Largeur × hauteur (points) |
| --- | --- |
| `iphone-15` | 393 × 852 |
| `pixel-8` | 412 × 915 |

## Règles de cohérence

Le schéma Zod ne peut pas tout exprimer. `validateDesign` ajoute ces règles, que le [validateur Rust](14-validateur-rust.md) applique aussi (avec un code stable par règle) :

| Règle | Portée | Message |
| --- | --- | --- |
| Ids d'écran uniques | tout le design | `id d'écran en double : <id>` |
| Ids d'élément uniques | **par écran** (deux écrans peuvent avoir chacun un élément `page`) | `id en double dans l'écran "<écran>" : <id>` |
| Références de tokens résolues | uniquement les champs qui acceptent des tokens : `style.*`, `gap`, `variant` de `text`, `size` d'`icon` (le texte affiché n'est jamais vérifié) | `token inconnu : <référence>` |
| Onglet actif existant | `tabbar.active` | `onglet actif <n> hors limites (<total> onglets)` |
| Couleurs sombres reliées | chaque clé de `tokens.dark.color` existe dans `tokens.color` | `couleur sombre sans couleur claire correspondante : <nom>` |

Le schéma impose aussi, depuis F1 :

- **Aucun champ inconnu**, à tous les niveaux.
- **Références du bon groupe** : couleurs → `color.*` ; dimensions (`radius`, `padding`, `margin`, `width`, `height`, `gap`, `size`) → `space.*` ou `radius.*` ; `variant` de texte → `font.*` uniquement.
- **Couleurs sombres en hex**, comme les couleurs claires.
- **Noms de tokens** en lettres, chiffres, `_` et `-` ; index d'espacement écrit simplement (`space.4`, pas `space.04`).

## Animations (format 0.2)

✅ Depuis le 13 décembre 2026, un élément peut porter un champ `motion` (apparition `enter`, toucher `press`, cascade `stagger`) et les tokens un groupe `motion` (durée et courbe). Tout est décrit dans [les animations](19-animations.md). Un écran peut porter un champ `state` : il est alors le chargement, le vide ou l'erreur d'un autre écran ([document 34](34-etats.md)).

## Notes (format 0.2)

✅ Depuis l'étape 9, tout élément peut porter `notes` : 1 à 20 notes `{ "text": "...", "done"?: true }`, de 1 000 caractères au plus. Voir [les notes](25-notes.md).

## Données reliées (format 0.2)

✅ Depuis l'étape 19, un conteneur peut porter `bind: { collection, each? }`, et un texte ou une image `bind: { field }`. Ce sont des noms (lettres, chiffres, `_` et `-`, 64 au plus) ; les valeurs ne sont jamais dans le design. Voir [les données réelles](39-donnees-reelles.md).

## Liens entre écrans (format 0.2)

✅ Depuis l'étape 10, ce qu'on touche (`button`, `image`, `icon`, `card`, `row`) et chaque onglet d'une barre peuvent porter `action` : `{ "navigate": "<id d'écran>", "transition"?: ... }` ou `{ "back": true }`. L'écran visé doit exister. Voir [le parcours](26-parcours.md).

✅ À la racine, `target` garde la techno du projet choisie au démarrage (`react-native`, `flutter`, `swiftui`...). Voir [démarrer un projet](30-demarrer-un-projet.md). `services` garde la base de données et l'hébergement choisis. Voir [la base et l'hébergement](50-base-et-hebergement.md).

## Versionnement du format

`version` vaut `"0.2"` (`SCHEMA_VERSION`, version actuelle) ou `"0.1"` (`SUPPORTED_VERSIONS`). Une `0.1` reste valide, mais sans les animations, les notes, les liens ni les données reliées. Passer de `0.1` à `0.2` ne change que le numéro (`upgrade()` en Rust, `upgradeDesign()` en TypeScript) ; l'éditeur le fait à l'ouverture. Toute autre version est refusée. Voir [les animations](19-animations.md#versions-01-et-02).
