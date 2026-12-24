# 42. Catalogue de technos (étape 21)

✅ Existe depuis le 24 décembre 2026.

WordMobile sert à créer de **vraies applications**, dans la techno du projet.
Pour chaque techno, un **guide** dit à Claude Code comment écrire chaque élément
du design : quel composant, où ranger les couleurs, comment animer, comment
passer d'un écran à l'autre, et les pièges à éviter. Le catalogue montre ces
guides, et permet d'en ajouter.

Dans le code, un guide s'appelle un « profil de cible »
([format](18-serveur-mcp.md#les-profils-de-cible)). C'est un fichier JSON de
données : il n'est jamais exécuté.

![Le catalogue : les technos à gauche, le guide choisi à droite](captures/catalogue.png)

## Les guides fournis

| Techno | `target` | Statut | Code écrit en direct |
| --- | --- | --- | --- |
| React Native | `react-native` | ✅ Essayé (`demos/react-native`) | ✅ |
| Flutter | `flutter` | ✅ Essayé (`demos/flutter`) | ✅ |
| Jetpack Compose | `jetpack-compose` | 🧪 À essayer | 🔜 |
| SwiftUI | `swiftui` | 🧪 À essayer | 🔜 |
| Kotlin Multiplatform | `kotlin-multiplatform` | 🧪 À essayer | 🔜 |
| .NET MAUI | `dotnet-maui` | 🧪 À essayer | 🔜 |
| Ionic / Capacitor | `ionic` | 🧪 À essayer | 🔜 |

- **Essayé** : un écran a été codé avec ce guide dans une application de
  démonstration de ce dépôt, testée par la CI.
- **À essayer** : écrit d'après la documentation officielle, jamais utilisé dans
  une vraie application. La page le dit, et le brief le dit à Claude Code, qui
  doit vérifier dans la documentation.
- **Code écrit en direct** : le [panneau Code](41-code-en-direct.md) du studio
  écrit l'application pendant qu'on dessine. C'est indépendant du guide.

## Ajouter une techno à son équipe

À l'adresse `/catalogue`, « Votre techno n'est pas là ? » :

1. **Faire écrire le guide.** « Copier la demande » donne le texte pour Claude
   Code ; « Télécharger le modèle » donne le guide de React Native à suivre.
2. **L'ajouter.** WordMobile refuse un guide incomplet et dit ce qui manque.

Le guide sert alors dans **tous les projets de l'équipe**. La techno apparaît
dans l'onglet Projet et sur la page de démarrage.

```mermaid
flowchart LR
    F["Guide (JSON)"] -->|"propriétaire"| V{"Vérificateur"}
    V -->|"refusé"| R["Ce qui manque"]
    V -->|"accepté"| T["Guides de l'équipe"]
    C["Catalogue WordMobile"] --> G["get_screen"]
    T -->|"projets de l'équipe"| G
    G --> CC["Claude Code"]
```

| Règle | Raison |
| --- | --- |
| Seul un propriétaire ajoute, remplace ou retire | Un guide influence Claude Code dans tous les projets de l'équipe |
| Aucun outil MCP n'écrit un guide | Un assistant ne peut pas changer ses propres consignes |
| Un id du catalogue est refusé (`409 target_in_catalog`) | Personne ne remplace en silence le guide de React Native |
| 20 guides par équipe, 64 Ko chacun | Limiter les abus |
| Le brief dit que le guide vient de l'équipe | WordMobile a vérifié sa forme, pas ses conseils |
| Ajout et retrait au journal d'audit | `team_target.saved`, `team_target.deleted` |

Si une techno entre plus tard au catalogue sous le même id, le guide de l'équipe
garde la priorité dans ses projets, jusqu'à son retrait.

## API et MCP

| Route | Droit |
| --- | --- |
| `GET /v1/orgs/{équipe}/targets` | lecteur |
| `PUT /v1/orgs/{équipe}/targets/{techno}` | propriétaire |
| `DELETE /v1/orgs/{équipe}/targets/{techno}` | propriétaire |

- `list_targets` rend aussi les guides de vos équipes (`source`, `org`) et le
  statut de ceux du catalogue (`tested`).
- `get_target_profile` accepte `project_id`, pour un guide d'équipe.
- `get_screen` trouve seul le bon guide.

## Proposer un guide au catalogue

Pour que tout le monde en profite, par une PR sur GitHub :

1. Écrire `crates/profiles/targets/<id>.json`, puis le vérifier :
   `cargo run -p wordmobile-profiles --example check -- crates/profiles/targets/<id>.json`
2. Ajouter la techno à `crates/profiles/catalog.json`, à `BUILTIN_SOURCES`
   (`crates/profiles/src/lib.rs`) et à `TARGETS`
   (`apps/editor/src/model/targets.ts`). Les tests refusent un oubli.
3. Lancer `cargo test -p wordmobile-profiles` et
   `pnpm --filter @wordmobile/editor test`.

La relecture porte sur ce que les tests ne voient pas :

- [ ] chaque composant existe dans la documentation officielle citée ;
- [ ] les versions minimales sont exactes ;
- [ ] les limites et l'accessibilité sont propres à cette techno ;
- [ ] aucun texte ne donne d'ordre sans rapport avec le code à écrire ;
- [ ] `tested_in` est rempli seulement si une démo du dépôt utilise le guide.

**Avant d'accepter une contribution extérieure**, Hadi doit décider d'un accord
de contribution (CLA) : sans lui, une future licence commerciale à côté de
l'AGPL demanderait l'accord de chaque auteur.

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `crates/profiles/targets/`, `catalog.json` | Les guides et leur statut |
| `crates/profiles/examples/check.rs` | La commande de vérification |
| `crates/server/src/team_targets.rs`, `routes/team_targets.rs` | Guides d'équipe, choix du guide d'un projet |
| `crates/server/migrations/0017_team_targets.sql` | Table et droits par ligne |
| `apps/editor/src/ui/CatalogPage.tsx`, `src/model/targetCatalog.ts` | La page |

## Tests

| Tests | Ce qui est vérifié |
| --- | --- |
| `cargo test -p wordmobile-profiles` | Chaque guide complet ; dossier, catalogue et binaire d'accord |
| `crates/server/tests/team_targets.rs` | Droits, isolation des équipes, refus, lecture par MCP |
| `apps/editor/test/targets.test.tsx` | Mêmes technos dans l'éditeur et le catalogue, page, ajout |
| `apps/editor/e2e/catalog.e2e.mjs` | Guide refusé, corrigé, ajouté, puis reçu par MCP |

## Limites connues

- Les cinq nouveaux guides n'ont servi dans aucune vraie application.
- Un guide d'équipe se modifie en remplaçant son fichier : ni éditeur, ni
  historique.
- Quand le format des guides change, un guide d'équipe trop ancien est ignoré ;
  il faut le remplacer.
