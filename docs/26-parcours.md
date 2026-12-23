# 26. Parcours entre écrans (étape 10)

Un écran seul ne dit pas où mènent ses boutons. Ici, on relie un élément à un
écran, on essaie la navigation dans l'éditeur, et Claude Code reçoit les liens
avec le design.

![Onglet Parcours : les zones reliées s'éclairent, les liens sont listés à droite](captures/parcours.png)

## Le parcours

```mermaid
sequenceDiagram
    actor P as Personne
    participant E as Éditeur
    participant S as Serveur
    participant CC as Claude Code
    P->>E: Propriétés, « Au toucher » : ouvrir Connexion
    P->>E: onglet Parcours, toucher le bouton
    E-->>P: Connexion arrive, retour possible
    P->>E: Enregistrer
    CC->>S: get_screen
    S-->>CC: écran + « Navigation » + profil de cible
```

- **Relier** : sélectionner un bouton, une carte, une ligne, une image ou une
  icône, puis « Au toucher » : un écran, ou « écran précédent ». Pour une barre
  d'onglets, un menu par onglet.
- **Essayer** : l'onglet **Parcours** part de l'écran ouvert. Un toucher sur
  une zone sans lien éclaire celles qui en ont. Entrée marche aussi, au clavier.
- **Vérifier** : l'onglet signale les écrans où aucun chemin ne mène depuis le
  premier, et ceux d'où l'on ne peut pas repartir.

| Geste | Effet dans l'aperçu |
| --- | --- |
| Lien vers un écran | L'écran s'empile, avec sa transition |
| Écran précédent, ou bouton retour d'une barre de titre | L'écran du dessous revient, à l'endroit où l'on avait défilé |
| Onglet | Change de section : le chemin repart de cet écran |

## Dans le format

```json
{ "id": "promo-cta", "type": "button", "label": "Voir les offres",
  "action": { "navigate": "offers", "transition": "modal" } }
```

| Règle | Valeur |
| --- | --- |
| Où | `button`, `image`, `icon`, `card`, `row` (comme `motion.press`), et chaque onglet de `tabbar` |
| Ouvrir | `navigate` : id d'un écran **du même design**, sinon `unknown_screen` |
| `transition` | Facultatif : `push` (glisse depuis la droite, par défaut), `modal` (monte du bas), `fade`, `none` |
| Revenir | `{ "back": true }`, seul |
| Onglet | `navigate` seulement |
| Version | `0.2` ; refusé dans une `0.1` |

L'éditeur garde les liens justes :

| Quand | Les liens |
| --- | --- |
| L'écran visé change d'identifiant | le suivent |
| L'écran visé est supprimé | sont retirés, après l'avoir annoncé (Ctrl+Z les rend) |
| Un ancien écran est repris (Historique) | reviennent, sauf vers un écran disparu |
| L'IA restyle l'écran | restent tels quels ; ils ne lui sont pas envoyés |

Une variante et une demande à l'IA ne contiennent qu'un écran : le validateur
y accepte des liens vers des écrans absents (`parse_valid_excerpt_with`,
`validate_excerpt`). Tout le reste y est vérifié.

## Ce que reçoit Claude Code

`list_screens` donne `opens`, les écrans que chaque écran ouvre. `get_screen`
ajoute au brief :

```text
## Navigation

- button `promo-cta` « Voir les offres » : ouvre l'écran « Offres » (`offers`), transition **modal**
- tabbar `tabs`, onglet « Profil » : affiche l'écran « Profil » (`profile`), sans l'empiler

On arrive ici depuis : « Connexion » (`login`).
```

Le brief demande d'utiliser la navigation que le projet a déjà, et de signaler
un écran visé qui n'y existe pas encore au lieu de l'inventer.

Les profils de cible passent au format `wordmobile-target-profile/3`, avec une
section `navigation` obligatoire : bibliothèque, chaque transition, retour,
onglets. React Native : Expo Router ou React Navigation. Flutter : go_router ou
le Navigator du SDK.

## Tests

| Tests | Commande | Ce qui est vérifié |
| --- | --- | --- |
| Conformance (13 cas) | `cargo test -p wordmobile-validator` | Liens permis et refusés ; aussi en WebAssembly et Zod |
| Serveur (3) | `cargo test -p wordmobile-server` | Brief, `opens`, lien mort refusé, variante, restyle par l'IA |
| Éditeur (11) | `pnpm --filter @wordmobile/editor test` | Logique, panneau, navigation, clavier, suppression et renommage |
| Bout en bout | `pnpm --filter @wordmobile/editor e2e` | Écrans reliés et parcourus dans Chromium, lus par un vrai client MCP |

## Limites connues

- **Icônes d'une barre de titre** (`actions`) : elles ne se relient pas encore.
  Poser une icône dans une ligne à la place.
- **Pas de condition** (« si connecté ») ni de lien vers un site : une
  [note](25-notes.md) peut le dire.
- **L'IA** ne propose pas de liens.
