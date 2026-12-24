# 21. Démo sur deux technos (étape 5)

L'étape 5 montre qu'un même design WordMobile devient un vrai écran dans deux
technos différentes, sans rien changer au design. Le design de départ est
l'écran **Accueil** de ShopyLine
([`examples/shopyline.wordmobile.json`](../examples/shopyline.wordmobile.json)),
et les deux technos sont les deux premiers profils cibles : React Native et
Flutter ([document 12](12-universel-cibles-et-adaptateurs.md)).

```mermaid
flowchart LR
    D["Design ShopyLine<br/>examples/shopyline.wordmobile.json"]
    D --> B1["Brief React Native<br/>(profil react-native)"]
    D --> B2["Brief Flutter<br/>(profil flutter)"]
    B1 --> A1["demos/react-native<br/>Expo + Reanimated"]
    B2 --> A2["demos/flutter<br/>Material 3 (écrite par Codex)"]
    D -. "les tests relisent le design" .-> A1
    D -. "les tests relisent le design" .-> A2
```

## Où en est-on

| Partie | État |
| --- | --- |
| Démo React Native (`demos/react-native`) | ✅ écran, thème clair et sombre, animations, 12 tests (dont 4 pour son profil de projet, étape 6), job CI |
| Démo Flutter (`demos/flutter`) | ✅ écrite par Codex (CLI d'OpenAI) sur l'ordinateur de Hadi, relue et complétée ici : 10 tests, job CI |
| Captures côte à côte | ✅ ci-dessous |

| React Native | Flutter |
| --- | --- |
| ![Accueil en React Native](../demos/react-native/captures/accueil-clair.png) | ![Accueil en Flutter](../demos/flutter/captures/accueil-clair.png) |
| ![Accueil en React Native, sombre](../demos/react-native/captures/accueil-sombre.png) | ![Accueil en Flutter, sombre](../demos/flutter/captures/accueil-sombre.png) |

## Comment une démo est faite

Chaque démo suit ce qu'un assistant de code fait dans un vrai projet après
avoir lu le brief du serveur MCP ([document 18](18-serveur-mcp.md)) :

1. **Tokens** : un fichier de thème recopie les couleurs (claires et sombres),
   espacements, rayons, polices et animations du design, rangé là où le profil
   le suggère (`src/theme/tokens.ts` en React Native, `lib/tokens.dart` en
   Flutter).
2. **Écran** : chaque élément du design devient le composant indiqué par le
   profil (`card` → `View`, `input` de type recherche → `TextInput` avec une
   loupe, `tabbar` → ligne de boutons sans navigateur…).
3. **Animations** : les effets du format 0.2 ([document 19](19-animations.md))
   passent par la bibliothèque du profil (Reanimated 4 en React Native,
   `FadeTransition`, `ScaleTransition` et `AnimatedScale` en Flutter).
4. **Repères** : chaque élément à l'écran garde l'`id` du design (`testID` en
   React Native, `Key` en Flutter), ce qui permet aux tests de vérifier que rien n'a été oublié.

## Ce que vérifient les tests

Les tests de chaque démo lisent **le fichier du design lui-même**, pas une
copie :

- les tokens de l'app sont exactement ceux du design ;
- chaque élément du design existe à l'écran, avec le même `id` ;
- tous les textes, le placeholder de recherche et les onglets sont là, avec le
  bon onglet actif ;
- les images portent la description (`alt`) du design.

Si le design change sans que l'écran suive, la CI échoue. Les tests ne
vérifient pas le rendu. La démo React Native le fait avec le
[contrat de design](40-contrat-de-design.md), pas encore la démo Flutter.

## Démo React Native ✅

Dossier [`demos/react-native`](../demos/react-native/README.md) : Expo SDK 58,
React Native 0.88, Reanimated 4.7, Ionicons, police Inter.

- Lancer : `npm install` puis `npx expo start`.
- Tests : `npm run typecheck` et `npm test` (Jest avec `jest-expo` et React
  Native Testing Library).
- CI : job « Démo React Native » (installation, types, tests, compilation de la
  version web).

## Démo Flutter ✅

Dossier [`demos/flutter`](../demos/flutter/README.md) : Flutter 3.50 (3.47 au
minimum), Material 3 par le paquet `material_ui`, police Inter embarquée.

- Lancer : `flutter create --platforms=android,ios,web .` une fois, puis
  `flutter run`.
- Tests : `flutter analyze` et `flutter test`.
- CI : job « Démo Flutter » (format, analyse, tests), avec Flutter 3.50.3.

### Comment Codex a été utilisé

Choix de Hadi : Codex tourne sur son ordinateur, connecté à son compte
ChatGPT, plutôt qu'avec une clé de l'API OpenAI (payante à l'usage).

1. Une session à distance sur l'ordinateur de Hadi a cloné le dépôt et lancé
   `codex exec` avec la consigne : reproduire l'écran Accueil d'après le design
   et le profil Flutter, avec des tests et un README.
2. Codex a écrit l'écran, les tokens et 2 tests. Flutter n'étant pas installé
   sur cet ordinateur, rien n'avait été exécuté.
3. La branche `codex/step5-flutter-demo` a été envoyée sur GitHub (accord de
   Hadi), puis fusionnée ici en gardant le commit de Codex.
4. Relecture et compléments : passage au paquet `material_ui` (l'import
   `flutter/material.dart` est déprécié depuis Flutter 3.47, l'analyse le
   signalait), `Key` aux `id` du design, description d'image isolée pour les
   lecteurs d'écran, et `test/design_test.dart` qui relit le design comme en
   React Native.

Le code de Codex tenait la route : l'analyse et ses 2 tests sont passés au
premier lancement, une fois l'import Material corrigé.

## Ce que les démos ont appris sur le format

Ces points serviront aux prochaines étapes ; rien n'est changé dans le format
pour l'instant.

- **Images sans source** : le design ne donne qu'un `alt` ; les démos
  affichent un emplacement à la bonne taille. Les vraies images arriveront avec
  les données réelles du projet (étape 19).
- **Mode sombre incomplet** : l'exemple ne redéfinit en sombre que `surface`,
  `background` et `text`. `border` reste clair et se voit trop en sombre. L'onglet
  [Vérifier](31-verifier.md) (étape 12) le signale maintenant et propose les
  couleurs manquantes ; l'exemple, lu par les deux démos, est resté tel quel.
- **Bouton secondaire sur fond primaire** : les deux démos ne l'ont pas rendu
  pareil. React Native : fond blanc, texte orange (le profil laisse le choix
  « fond transparent ou surface »). Flutter : `OutlinedButton` à bord et texte
  blancs. Le design ne dit pas comment un bouton secondaire se comporte sur un
  fond coloré ; les profils pourraient le préciser.
- **Onglet actif** : Material 3 ajoute une pastille derrière l'icône, React
  Native colore seulement l'icône et le texte. C'est le style normal de chaque
  techno, le design ne le fixe pas.
- **Flutter bouge vite** : depuis Flutter 3.47, Material est un paquet à part
  (`material_ui`). Le profil Flutter devra le mentionner ; c'est le genre de
  changement que le catalogue de profils ouvert (étape 21) devra suivre.
- **En-tête et onglets** : sans navigateur dans le projet, les profils
  demandent une simple ligne de boutons. Dans un projet qui a déjà un
  navigateur, l'assistant de code doit utiliser le sien.
