# 19. Les animations (format 0.2)

> **État : ✅ Existe** depuis le 13 décembre 2026 (décision de Hadi : les animations arrivent **après l'étape 3**, avec la version 0.2 du format). Code : `crates/validator` (règles), `packages/schema` (référence Zod), `crates/profiles` (profils de cible), `crates/server/src/mcp/brief.rs` (brief), `apps/editor` (panneau et aperçu).

Un design peut maintenant dire **comment un écran s'anime** : quels éléments apparaissent, avec quel effet, à quel rythme, en cascade ou non, et lesquels réagissent au toucher. Comme le reste du format, c'est une **intention** : Claude Code la traduit dans la techno du projet (React Native, Flutter) avec le profil de cible.

Les choix viennent de la [recherche sur le design](https://github.com/Hadiissa1/WordMobile/blob/claude/project-thread-lu04ro/docs/13-recherche-design-et-prompts.md) (document 13, sur sa propre branche) : quelques **effets nommés**, des **tokens de mouvement** (durée, courbe) comme dans DESIGN.md, des animations **courtes**, et toujours une version « réduire les animations ».

## En bref

```mermaid
flowchart LR
    T["tokens.motion<br/>fast, normal, slow, bouncy<br/>(durée + courbe)"]
    E["élément.motion<br/>enter · press · stagger"]
    E -->|"timing: motion.normal"| T
    E --> V["Validateur Rust<br/>(serveur + navigateur)"]
    V --> ED["Éditeur<br/>panneau Animation + aperçu"]
    V --> MCP["get_screen<br/>brief ## Animations"]
    P["Profil de cible<br/>section motion"] --> MCP
    MCP --> CC["Claude Code<br/>Reanimated ou widgets Flutter"]
```

## Dans le format

### Les tokens de mouvement

Nouveau groupe facultatif `tokens.motion` : un nom, une **durée** en millisecondes (entier de 0 à 2 000) et une **courbe**.

```json
"motion": {
  "fast": { "duration": 150, "easing": "ease-out" },
  "normal": { "duration": 250, "easing": "ease-out" },
  "slow": { "duration": 400, "easing": "ease-in-out" },
  "bouncy": { "duration": 350, "easing": "spring" }
}
```

| Courbe | Effet |
| --- | --- |
| `linear` | Vitesse constante |
| `ease-in` | Démarre doucement, accélère |
| `ease-out` | Ralentit à la fin (le plus naturel pour une apparition) |
| `ease-in-out` | Doux des deux côtés |
| `spring` | Ressort, léger rebond. La durée sert d'ordre de grandeur |

Ce sont les quatre rythmes que l'éditeur met dans un design neuf. On peut les changer, en ajouter et retirer ceux qui ne servent pas.

### Les animations d'un élément

Nouveau champ facultatif `motion` sur un élément :

```json
{
  "id": "product-1", "type": "card",
  "motion": {
    "enter": { "effect": "fadeUp", "timing": "motion.normal", "delay": 100 },
    "press": { "effect": "pressScale", "timing": "motion.fast" }
  }
}
```

| Champ | Contenu | Permis sur |
| --- | --- | --- |
| `enter` | Apparition : `effect`, `timing` (token `motion.*`), `delay` facultatif (ms, 0 à 2 000) | Tous les éléments |
| `press` | Au toucher : `effect` (`pressScale`), `timing` | `button`, `image`, `icon`, `card`, `row` (ce qu'on touche) |
| `stagger` | Les enfants apparaissent **en cascade** : écart en ms (0 à 500) | Conteneurs : `column`, `row`, `card`, `list` |

| Effet | Ce qu'on voit |
| --- | --- |
| `fade` | Fondu |
| `fadeUp` | Fondu en montant de quelques points |
| `slideUp` | Arrive du bas de l'écran (feuille, bannière du bas) |
| `scaleIn` | Grandit un peu en apparaissant |
| `slideLeft`, `slideRight` | Vient de la droite, vient de la gauche |
| `dropIn` | Tombe d'en haut |
| `flipIn` | Bascule en apparaissant |
| `float` (`loop`) | Monte et descend doucement, sans arrêt |
| `pressScale` | Rétrécit à 97 % pendant le toucher |

**Départ réel d'une apparition** = son `delay` + sa position parmi les enfants × le `stagger` de son parent (le premier enfant part à 0). Seule la cascade du parent direct compte.

**Réduire les animations.** Quand le système le demande, l'élément s'affiche directement : pas de mouvement, pas de rétrécissement. Le format n'a pas besoin de champ pour ça : c'est une règle, rappelée dans le brief et décrite par chaque profil.

### Les règles du validateur

| Règle | Code |
| --- | --- |
| `motion` (tokens ou éléments) dans un design `0.1` | `unknown_field` |
| `press` sur un texte, `stagger` sur un bouton, champ inconnu dans `motion` | `unknown_field` |
| Effet ou courbe hors de la liste | `invalid_value` |
| `timing` qui n'est pas un token (`"250ms"`) | `invalid_value` |
| `timing` vers un token absent (`motion.turbo`) | `unknown_token` |
| `timing` vers un autre groupe (`color.primary`), ou `motion.fast` utilisé comme couleur | `wrong_token_group` |
| Durée, délai ou écart non entier ou hors bornes | `invalid_value` |
| `effect` ou `timing` absent | `missing_field` |

19 nouveaux cas dans `conformance/cases.json`, joués par le validateur Rust, le module WebAssembly et la référence Zod.

## Versions 0.1 et 0.2

- `SCHEMA_VERSION` vaut maintenant `"0.2"` : c'est ce qu'écrivent l'éditeur et l'IA.
- Un design **`0.1` reste valide** tel quel (`SUPPORTED_VERSIONS = ["0.1", "0.2"]`). Le serveur l'accepte et le garde avec sa version : il ne réécrit jamais un document.
- La `0.2` n'ajoute que des champs facultatifs. Passer de `0.1` à `0.2` ne change **que le numéro** : `upgrade()` en Rust, `upgradeDesign()` en TypeScript. L'éditeur le fait à l'ouverture (fichier, brouillon ou projet en ligne) ; l'enregistrement suivant écrit donc une `0.2`.
- Toute autre version (`0.3`, `9.9`) est refusée.

## Dans les profils de cible

Les profils passent au format `wordmobile-target-profile/2`, avec une section `motion` obligatoire et **complète** (vérifiée au démarrage du serveur) : la bibliothèque à utiliser, chaque effet (`fade`, `fadeUp`, `slideUp`, `scaleIn`, `pressScale`, `stagger`), chaque courbe, et comment respecter « réduire les animations ».

| | React Native | Flutter |
| --- | --- | --- |
| Bibliothèque | `react-native-reanimated` (4.x, 3.x convient) ; garder Moti ou Animated si le projet les utilise déjà | Widgets du SDK (`FadeTransition`, `SlideTransition`, `ScaleTransition`, `AnimatedScale`) ; `flutter_animate` si le projet l'a déjà |
| `fadeUp` | `entering={FadeInDown}` (dans Reanimated, `FadeInDown` part du bas et monte) | `FadeTransition` + `SlideTransition` depuis `Offset(0, 0.1)` |
| `pressScale` | `Pressable` + `withTiming(0.97)` (ou `withSpring`) | `AnimatedScale` piloté par `onTapDown` / `onTapUp` |
| Ressort | `.springify()` / `withSpring` | `Curves.easeOutBack` ou `SpringSimulation` |
| Réduire les animations | Par défaut, Reanimated suit le réglage du système (`ReduceMotion.System`) | `MediaQuery.disableAnimationsOf(context)` ; `MediaQueryData.reduceMotion` sur les versions récentes |

Sources : [animations d'entrée de Reanimated](https://docs.swmansion.com/react-native-reanimated/docs/layout-animations/entering-exiting-animations), [accessibilité de Reanimated](https://docs.swmansion.com/react-native-reanimated/docs/guides/accessibility), [`disableAnimations` de Flutter](https://api.flutter.dev/flutter/widgets/MediaQueryData/disableAnimations.html) (consultés le 13 décembre 2026).

## Dans le brief MCP

`get_screen` (voir [le serveur MCP](18-serveur-mcp.md)) ajoute :

- les tokens `motion.*` dans `tokens_used`, avec leur durée et leur courbe ;
- dans la structure, `apparition fadeUp`, `toucher pressScale`, `cascade 80 ms` à côté de chaque élément ;
- une section **`## Animations`** : une ligne par animation avec son **départ réel** (cascade comprise), puis trois consignes : coder avec `target.motion`, respecter « réduire les animations », ne jamais retarder l'action principale.

## Dans l'éditeur

- **Panneau Animation** (onglet Animation, élément sélectionné) : apparition (aucune, fondu, fondu en montant, arrive du bas, grandit), rythme, délai ; « Rétrécit un peu au toucher » sur ce qu'on touche ; « Enfants en cascade » sur les conteneurs. Un design sans rythme propose « Ajouter les rythmes par défaut ».
- **Onglet Tokens** : section « Rythmes d'animation » (durée, courbe, ajouter, retirer). Un rythme utilisé ne peut pas être retiré.
- **Aperçu animé** en CSS dans le téléphone, et bouton **« Rejouer les animations »**. Si l'ordinateur demande de réduire les animations, l'aperçu ne bouge pas, comme l'app réelle.
- Les préréglages de style ne touchent pas aux rythmes.

## Tests

| Où | Ce qui est vérifié |
| --- | --- |
| `conformance/cases.json` (19 nouveaux cas) | Toutes les règles ci-dessus, en Rust, WebAssembly et Zod |
| `crates/validator/tests/robustness.rs` | `upgrade()`, lecture des animations en types Rust, tests aléatoires avec les nouveaux champs |
| `crates/profiles` | Section `motion` complète : effet ou courbe manquant ou en trop refusé |
| `crates/server` (brief, `tests/api.rs`) | Section Animations et départs en cascade ; une `0.1` est acceptée et gardée en `0.1` ; une `0.1` avec animations est refusée |
| `apps/editor/test/motion.test.tsx` (8 tests) | Design neuf en 0.2, ouverture d'une 0.1, préréglages, aperçu (classes, délais, cascade, ressort), panneau Animation, annuler, onglet Thème |
| `apps/editor/e2e` | Dans Chromium : animer une bannière, la rejouer, vérifier l'animation CSS ; par MCP : rythme, brief et profil React Native |

Depuis l'étape 14 : **`countUp`** (nombre qui défile, `enter` d'un texte) et **`loop`** (pulsation d'un conteneur, pour le chargement). Voir [les états d'un écran](34-etats.md#les-animations-de-chargement).

## Ce qui n'est pas encore fait

- **Animations de sortie** d'un élément. Les transitions entre écrans sont arrivées avec les [parcours](26-parcours.md) (étape 10).
- **Réglage « réduire les animations » simulé** dans l'éditeur (aujourd'hui, l'aperçu suit le réglage de l'ordinateur).
- **Types d'éléments plus précis** (bottom sheet, toast, chip) et les autres ajouts de la `0.2` prévus par le [document 10](10-architecture-cible.md#évolution-du-format-v01--v02) (`source`) : chacun avec son étape. `notes` est arrivé avec l'[étape 9](25-notes.md), `action` avec l'[étape 10](26-parcours.md), `bind` avec l'[étape 19](39-donnees-reelles.md).
