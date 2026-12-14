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
    B2 --> A2["demos/flutter<br/>Material 3"]
    D -. "les tests relisent le design" .-> A1
    D -. "les tests relisent le design" .-> A2
```

## Où en est-on

| Partie | État |
| --- | --- |
| Démo React Native (`demos/react-native`) | ✅ écran, thème clair et sombre, animations, 8 tests, job CI |
| Démo Flutter (`demos/flutter`) | 🔜 en cours, construite avec Codex (CLI d'OpenAI) sur l'ordinateur de Hadi |
| Captures côte à côte | 🔜 quand la démo Flutter sera là |

## Comment une démo est faite

Chaque démo suit ce qu'un assistant de code fait dans un vrai projet après
avoir lu le brief du serveur MCP ([document 18](18-serveur-mcp.md)) :

1. **Tokens** : un fichier de thème recopie les couleurs (claires et sombres),
   espacements, rayons, polices et animations du design, rangé là où le profil
   le suggère (`src/theme/tokens.ts` en React Native).
2. **Écran** : chaque élément du design devient le composant indiqué par le
   profil (`card` → `View`, `input` de type recherche → `TextInput` avec une
   loupe, `tabbar` → ligne de boutons sans navigateur…).
3. **Animations** : les effets du format 0.2 ([document 19](19-animations.md))
   passent par la bibliothèque du profil (Reanimated 4 en React Native).
4. **Repères** : chaque élément à l'écran garde l'`id` du design (`testID` en
   React Native), ce qui permet aux tests de vérifier que rien n'a été oublié.

## Ce que vérifient les tests

Les tests de chaque démo lisent **le fichier du design lui-même**, pas une
copie :

- les tokens de l'app sont exactement ceux du design ;
- chaque élément du design existe à l'écran, avec le même `id` ;
- tous les textes, le placeholder de recherche et les onglets sont là, avec le
  bon onglet actif ;
- les images portent la description (`alt`) du design.

Si le design change sans que l'écran suive, la CI échoue. Les tests ne
vérifient pas encore le rendu au pixel près : la comparaison de captures est
prévue avec le contrat de design (étape 20).

## Démo React Native ✅

Dossier [`demos/react-native`](../demos/react-native/README.md) : Expo SDK 58,
React Native 0.88, Reanimated 4.7, Ionicons, police Inter.

- Lancer : `npm install` puis `npx expo start`.
- Tests : `npm run typecheck` et `npm test` (Jest avec `jest-expo` et React
  Native Testing Library).
- CI : job « Démo React Native » (installation, types, tests, compilation de la
  version web).

## Démo Flutter 🔜

Dossier `demos/flutter`, préparé par Codex depuis l'ordinateur de Hadi sur la
branche `codex/step5-flutter-demo`, puis relu et intégré ici. Ce document sera
complété avec la façon de la lancer, ses tests et son job CI.

## Ce que les démos ont appris sur le format

Ces points serviront aux prochaines étapes ; rien n'est changé dans le format
pour l'instant.

- **Images sans source** : le design ne donne qu'un `alt` ; les démos
  affichent un emplacement à la bonne taille. Les vraies images arriveront avec
  les données réelles du projet (étape 19).
- **Mode sombre incomplet** : l'exemple ne redéfinit en sombre que `surface`,
  `background` et `text`. `border` reste clair et se voit trop en sombre. À
  traiter avec l'étape 12 (sombre, tailles, accessibilité), par exemple par un
  avertissement quand une couleur utilisée n'a pas de version sombre.
- **Bouton secondaire sur fond primaire** : le profil React Native laisse le
  choix « fond transparent ou surface » ; sur la bannière orange, seul le fond
  surface reste lisible. Le profil pourrait le dire.
- **En-tête et onglets** : sans navigateur dans le projet, les profils
  demandent une simple ligne de boutons. Dans un projet qui a déjà un
  navigateur, l'assistant de code doit utiliser le sien.
