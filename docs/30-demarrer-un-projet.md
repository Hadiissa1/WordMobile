# 30. Démarrer un projet : langage et modèle

Un projet commence par deux pages : le **langage** du projet, puis un **modèle**
complet ou un exemple blanc.

![Page de démarrage, deuxième temps : les modèles illustrés, et les écrans du modèle choisi à droite](captures/demarrage.png)

![La page du langage, seule à son adresse, avec l'exemple pour une première visite](captures/langage.png)

## Les adresses

| Adresse | Page |
| --- | --- |
| `/langage` | Le choix du langage, et « Première visite ? » : l'exemple du prototype de Hadi (Atelier, Sac Horizon à 89 €), six étapes à jouer sur place (`src/ui/FirstExample.tsx`) |
| `/modeles` | Les modèles. Sans langage choisi, elle renvoie à `/langage` |
| `/scenario` | Le [scénario guidé](33-interface-studio.md#le-scénario-guidé), étape par étape |
| `/catalogue` | Le [catalogue des technos](42-catalogue-de-technos.md) |
| `/` | Le studio ; un nouveau visiteur arrive sur `/langage` |

Le bouton « Précédent » du navigateur marche, et chaque adresse peut s'envoyer.
Le code est dans `src/ui/usePlace.ts`.

## Quand la page s'ouvre

| Situation | Ce qui s'ouvre |
| --- | --- |
| Premier lancement (aucun brouillon dans le navigateur) | La page de démarrage |
| Bouton « Nouveau » | La page, avec le langage du design ouvert encadré. « Revenir à… » ne change rien |
| Brouillon gardé | L'éditeur, directement |
| Projet en ligne encore vide, ouvert depuis cette page | La page reste ouverte ; le modèle choisi sera rangé dans ce projet |

Si le design ouvert n'est pas enregistré en ligne, la page le dit, propose de
l'exporter, et le bouton devient « Remplacer et commencer ».

## Le langage

Il est gardé dans le design, puis transmis à Claude Code :

```mermaid
flowchart LR
    P["Page de démarrage"] -->|"target: flutter"| D["Design (0.2)"]
    O["Onglet Projet"] -->|"changer"| D
    D --> S["get_screen"]
    V["Profil du vrai projet<br/>(étape 6)"] -->|"passe avant le design"| S
    S -->|"profil de cible + brief"| CC["Claude Code"]
```

`get_screen` prend la première techno connue, dans cet ordre : l'argument
`target`, le [profil du vrai projet](22-import-projet.md), le choix fait ici.

| Langage | `target` | Guide WordMobile |
| --- | --- | --- |
| TypeScript, React Native | `react-native` | ✅ profil de cible |
| Dart, Flutter | `flutter` | ✅ profil de cible |
| Swift, SwiftUI | `swiftui` | 🧪 profil de cible, à essayer |
| Kotlin, Jetpack Compose | `jetpack-compose` | 🧪 profil de cible, à essayer |
| Kotlin Multiplatform | `kotlin-multiplatform` | 🧪 profil de cible, à essayer |
| .NET MAUI | `dotnet-maui` | 🧪 profil de cible, à essayer |
| Ionic / Capacitor | `ionic` | 🧪 profil de cible, à essayer |
| Je ne sais pas, choisissez pour moi (première carte, mise en avant) | absent | Claude Code reconnaît la techno lui-même |

Les guides se lisent, et une équipe ajoute le sien, dans
[le catalogue](42-catalogue-de-technos.md). Sans guide, le brief nomme la techno et demande de suivre les conventions du
projet. Le validateur accepte toute techno de la bonne forme (`^[a-z][a-z0-9-]{1,39}$`),
et refuse `target` dans une `0.1`.

## Les modèles

E-commerce, agent IA, SaaS, réseau social, messagerie, livraison de repas,
banque, tâches, sport, voyage, éducation, santé, musique, immobilier. Et
l'exemple blanc.

Chaque modèle est un design ordinaire : 7 à 20 écrans déjà
[reliés](26-parcours.md), où [tout ce qui se touche répond](47-modeles-complets.md), un thème clair et sombre, des textes d'exemple. Tout
se modifie. Les photos sont des emplacements, avec leur description.

### Ajouter un modèle

1. L'écrire avec `template({ … })` dans `apps/editor/src/model/templates/`. Le
   `Kit` fournit cartes, listes, champs, barres de graphique et bulles, avec
   des ids lisibles et uniques ; `pages.ts` fournit les pages courantes
   (partage, notifications, réglages, formulaire, discussion).
2. L'ajouter à `TEMPLATES` dans `index.ts`.
3. Lancer `pnpm --filter @wordmobile/editor test`.

## Tests

| Tests | Ce qui est vérifié |
| --- | --- |
| `test/templates.test.ts` | Pour chaque modèle : accepté par le validateur Rust, tous les écrans atteints et sans impasse, rien qui se touche sans effet, icônes dessinées, contraste d'au moins 4,5 en clair et en sombre |
| `test/start.test.tsx` | Langage obligatoire, modèle, exemple blanc, « Nouveau » puis retour, projet en ligne vide |
| Conformance (6 cas) | `target` permis et refusé, en Rust, WebAssembly et Zod |
| `crates/server/tests/mcp.rs` | `get_screen` suit le langage choisi ; l'argument `target` passe avant |
| `e2e/start.e2e.mjs` | Choix au clavier, modèle parcouru, enregistré, langage relu sur le serveur |

Dans les autres tests, `startBlank()` (`test/helpers.ts`) et `openBlank()`
(`e2e/open.mjs`) passent la page avec l'exemple blanc.

## Limites connues

- Les graphiques des modèles sont des barres faites de textes vides colorés,
  avec leurs valeurs dans le `role`.
- Les textes des modèles sont en français seulement.
