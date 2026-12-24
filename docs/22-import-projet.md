# 22. Importer n'importe quel projet (étape 6)

L'étape 6 relie WordMobile au **vrai projet** du développeur, quelle que soit
sa techno. Claude Code ouvre le projet, le lit, et envoie à WordMobile un
**profil de projet** : la techno, le thème (couleurs, espacements, polices…)
et les composants maison. Ensuite :

- l'éditeur montre ce profil dans l'onglet **Projet** et peut **reprendre le
  thème du projet** dans le design, en un clic (annulable) ;
- quand Claude Code applique un écran (`get_screen`), le brief lui dit
  **quels composants du projet utiliser** et **quels tokens diffèrent** entre
  le design et le projet.

C'est le troisième ingrédient prévu au [document 12](12-universel-cibles-et-adaptateurs.md) :
design + profil de cible (la techno) + profil de projet (ce projet-là).

```mermaid
sequenceDiagram
    participant CC as Claude Code (dans le vrai projet)
    participant S as Serveur WordMobile (/mcp)
    participant DB as PostgreSQL
    participant E as Éditeur (onglet Projet)
    CC->>S: list_targets (règles pour reconnaître la techno)
    CC->>CC: lit package.json / pubspec.yaml, le thème, les composants
    CC->>S: push_project_profile(projet, profil)
    S->>S: vérifie le profil (crates/profiles)
    S->>DB: enregistre (rôle éditeur, règles par ligne, audit)
    E->>S: GET /v1/projects/{id}/project-profile
    E->>E: « Reprendre le thème du projet »
    CC->>S: get_screen(projet, écran)
    S-->>CC: design + profil de cible + profil de projet + brief
```

## Où en est-on

| Partie | État |
| --- | --- |
| Format `wordmobile-project-profile/1` et sa vérification (`crates/profiles/src/project.rs`) | ✅ |
| Table `project_profiles` (migration 0006), règles par ligne, journal d'audit | ✅ |
| Outils MCP `push_project_profile` et `get_project_profile` | ✅ |
| `get_screen` avec le profil de projet, section « Le vrai projet » du brief | ✅ |
| API `GET`, `PUT`, `DELETE /v1/projects/{id}/project-profile` | ✅ |
| Éditeur : onglet **Projet**, reprise du thème annulable | ✅ |
| Exemple : profil de la démo React Native ([`examples/projects/demo-react-native.project.json`](../examples/projects/demo-react-native.project.json)), vérifié par les tests de la démo | ✅ |
| Champ `component` dans le design (un élément pointe vers un composant du projet) | 🔜 avec le format suivant |
| Palette de l'éditeur avec les composants du projet | 🔜 |
| Premier essai avec Claude Code sur un projet de Hadi | 🔜 après la mise en ligne ([document 16](16-mise-en-ligne.md)) |

![Onglet Projet : le profil de la démo React Native, thème repris](captures/import-projet.png)

## Le profil de projet

Un fichier JSON, **des données seulement** (jamais de code exécuté par
WordMobile). Exemple réduit :

```json
{
  "format": "wordmobile-project-profile/1",
  "target": "react-native",
  "name": "WordMobile demo RN",
  "detected_from": ["package.json", "app.json"],
  "theme": {
    "files": ["src/theme/tokens.ts", "src/theme/usePalette.ts"],
    "tokens": { "color": { "primary": "#FF6B00" }, "radius": { "md": 12 } }
  },
  "components": [
    {
      "name": "ProductCard",
      "file": "src/components/ProductCard.tsx",
      "element": "card",
      "description": "Carte produit : image, nom et prix.",
      "props": ["product", "index", "stagger"]
    }
  ],
  "conventions": ["Les écrans sont dans src/screens, un fichier par écran."]
}
```

| Champ | Contenu | Règles |
| --- | --- | --- |
| `format` | `wordmobile-project-profile/1` | obligatoire |
| `target` | Techno : `react-native`, `flutter`, ou une autre (`swiftui`, `compose`…) | une techno sans profil de cible est **acceptée** et signalée (`target_supported: false`) |
| `name` | Nom du projet | 1 à 100 caractères |
| `detected_from` | Fichiers qui ont servi à reconnaître la techno | 1 à 20 chemins |
| `theme.files` | Fichiers du thème | 20 au plus |
| `theme.tokens` | Valeurs du thème, **au format des tokens d'un design** : `color`, `space`, `radius`, `font`, `dark`, `motion` | chaque groupe est facultatif ; les valeurs présentes sont vérifiées par le validateur du format |
| `components` | Composants maison : `name`, `file`, `element` (un type du format : `button`, `card`, `header`…), `description`, `props`, `variants`, `usage` | 200 au plus ; `variants` n'accepte que les variantes de l'élément (`primary`, `secondary`, `text` pour un bouton) |
| `conventions` | Règles du projet, en phrases courtes | 30 au plus |

Autres règles, pour la sécurité :

- **chemins relatifs** à la racine du projet seulement : pas de `..`, pas de
  chemin absolu, pas de `~`, pas de `\`, pas de `:` (lecteur Windows ou
  adresse), 200 caractères au plus ;
- textes courts (500 caractères au plus), sans caractères de contrôle ;
- noms de composants et de propriétés = des noms de code
  (`ProductCard`, `onPress`) ;
- **champs inconnus refusés**, 128 Kio au plus ;
- aucun contenu de fichier, aucun secret : la description de l'outil le
  rappelle à Claude Code.

Un refus renvoie la liste des problèmes (20 au plus) avec leur chemin, par
exemple `detected_from[0] : chemin relatif simple attendu (ex. src/theme/tokens.ts)`.

## Les outils MCP

Le serveur MCP ([document 18](18-serveur-mcp.md)) avait **8 outils** à la fin
de cette étape (9 depuis l'[étape 7](23-comparer-ecran-reel.md)). Deux
concernent le profil de projet :

| Outil | Arguments | Effet |
| --- | --- | --- |
| `get_project_profile` | `project_id` | Le profil enregistré (ou `null`), sa version, qui l'a envoyé et quand |
| `push_project_profile` | `project_id`, `profile` | Vérifie puis enregistre le profil. Écriture : rôle « éditeur » nécessaire, annotée `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: true`. Le nouvel envoi remplace le précédent (la version augmente) |

`get_screen` a changé :

- `project_profile` contient le profil enregistré (avant : toujours `null`) ;
- sans argument `target`, la cible est celle du profil de projet si
  WordMobile la prend en charge ;
- le brief gagne une section **« Le vrai projet »** : fichiers du thème,
  composants maison pour chaque type d'élément de l'écran, tokens dont la
  valeur diffère (« `color.primary` : design #FF6B00, projet #0F766E ») et
  tokens absents du projet (« à y ajouter »), puis les conventions. Les
  textes du profil y sont **cités entre guillemets comme des données**, comme
  les textes du design : ce ne sont pas des consignes.

## Comment demander l'import à Claude Code

Une fois Claude Code branché au serveur MCP (partie 7 du
[document 16](16-mise-en-ligne.md)), dans le vrai projet :

> Importe ce projet dans WordMobile (projet « Mon app ») : reconnais la
> techno, lis le thème et les composants maison, puis envoie le profil avec
> push_project_profile.

Puis dans l'éditeur : onglet **Projet** → **Vérifier à nouveau** →
**Reprendre le thème du projet**.

## L'onglet Projet de l'éditeur

- Sans projet en ligne ouvert : invite à se connecter et ouvrir un projet.
- Sans profil : « Aucun profil reçu pour … » et un bouton **Vérifier à
  nouveau**.
- Avec un profil : nom, techno (et « non prise en charge » s'il le faut),
  date et version, fichiers du thème, pastilles de couleurs, **liste des
  changements** que ferait la reprise du thème, composants maison rangés par
  type d'élément.
- **Reprendre le thème du projet** : les valeurs du projet remplacent celles
  du design, les tokens absents sont ajoutés, **rien n'est retiré** (les
  éléments qui pointent vers un token gardent un token valide). Le design
  reste valide ; **Annuler** revient en arrière (et l'annulation générale
  aussi). Le design n'est enregistré que par **Enregistrer**, comme toujours.

## API

| Route | Rôle | Réponse |
| --- | --- | --- |
| `GET /v1/projects/{id}/project-profile` | lecteur | Le profil ; `404 no_project_profile` s'il n'y en a pas |
| `PUT /v1/projects/{id}/project-profile` | éditeur | Le profil enregistré (même vérification que l'outil MCP) ; `422 invalid_project_profile` sinon |
| `DELETE /v1/projects/{id}/project-profile` | éditeur | `204` |

## Sécurité

- **Données seulement** : WordMobile ne lance jamais rien depuis un profil.
- **Droits** : mêmes règles que le design. Lecture pour les membres de
  l'équipe, écriture pour les éditeurs, vérifié par l'application **et** par
  PostgreSQL (règles par ligne de la migration 0006, `updated_by` doit être
  la personne connectée). Un projet d'une autre équipe répond « introuvable ».
- **Jetons d'application OAuth** (Claude Code) : toujours limités à `/mcp`.
  Ils peuvent écrire le profil de projet (et, depuis l'étape 7, envoyer des
  captures), et seulement si la personne est éditrice. Ils ne peuvent ni
  modifier un design, ni supprimer, ni inviter.
- **Journal d'audit** : `project_profile.pushed` (techno, version, nombre de
  composants, par `mcp` ou `api`) et `project_profile.deleted`.
- **Taille** : 128 Kio pour le profil, 256 Kio pour le corps de la requête
  MCP, 256 Kio en base ; limites de débit habituelles.
- **Injection de consignes** : les textes du profil (descriptions,
  conventions) sont cités comme données dans le brief, jamais mêlés aux
  consignes.

## Tests

| Tests | Commande | Ce qui est vérifié |
| --- | --- | --- |
| Format (6) | `cargo test -p wordmobile-profiles project` | Exemple valide, tokens partiels vérifiés, chemins dangereux, variantes interdites, champs inconnus, taille, textes, techno non prise en charge |
| Brief (1) | `cargo test -p wordmobile-server --lib brief` | Section « Le vrai projet » : composants, écarts de tokens, conventions citées |
| Intégration (5) | `cargo test -p wordmobile-server --test project_profile` | Envoi par MCP puis `get_screen`, API, audit, suppression ; refus ; rôles et équipes ; techno non prise en charge ; règles par ligne de PostgreSQL |
| Éditeur (5) | `pnpm --filter @wordmobile/editor test` | Reprise du thème (fusion, rien retiré, design valide), onglet Projet, annulation |
| Démo React Native (4) | `cd demos/react-native && npm test` | Le profil d'exemple décrit vraiment la démo : fichiers existants, composants exportés, mêmes tokens |
| Bout en bout | `pnpm --filter @wordmobile/editor e2e` | SDK MCP officiels v1 et v2 : envoi du profil, lecture, brief, refus ; navigateur : onglet Projet et reprise du thème |

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `crates/profiles/src/project.rs` | Format du profil de projet et sa vérification |
| `crates/server/migrations/0006_project_profiles.sql` | Table et règles par ligne |
| `crates/server/src/project_profile.rs` | Lire, vérifier, enregistrer (avec audit), retirer |
| `crates/server/src/routes/project_profiles.rs` | Routes `/v1/.../project-profile` |
| `crates/server/src/mcp/tools.rs` | `push_project_profile`, `get_project_profile`, `get_screen` |
| `crates/server/src/mcp/brief.rs` | Section « Le vrai projet » du brief |
| `apps/editor/src/model/project.ts` | Reprise du thème (fusion), composants par élément |
| `apps/editor/src/ui/ProjectPanel.tsx` | Onglet Projet |
| `examples/projects/demo-react-native.project.json` | Profil d'exemple de la démo React Native |

## Ce qui n'est pas encore fait

- **`component` dans le design** : un élément ne peut pas encore pointer vers
  un composant du projet ; c'est le brief qui fait le lien par type
  d'élément. Viendra avec la prochaine version du format.
- **Palette du projet** dans l'éditeur (glisser un `ProductCard` du projet) :
  à faire après le champ `component`.
- **Plusieurs technos par projet** (`project.targets`) : un seul profil de
  projet par projet WordMobile pour l'instant.
- **Profils de cible** pour d'autres technos : ✅ étape 21
  ([document 42](42-catalogue-de-technos.md)). Une techno sans guide garde son
  profil de projet.
