# Démo React Native : l'écran Accueil de ShopyLine

Cette petite application Expo reproduit l'écran **Accueil** (`home`) du design
[`examples/shopyline.wordmobile.json`](../../examples/shopyline.wordmobile.json),
en suivant le profil cible
[`crates/profiles/targets/react-native.json`](../../crates/profiles/targets/react-native.json).
C'est ce que Claude Code ferait dans un vrai projet React Native après avoir lu
le brief du serveur MCP (étape 5 de la feuille de route, voir
[docs/21](../../docs/21-demo-deux-technos.md)).

| Clair | Sombre |
| --- | --- |
| ![Écran Accueil, thème clair](captures/accueil-clair.png) | ![Écran Accueil, thème sombre](captures/accueil-sombre.png) |

Captures prises sur la version web de l'application (393 × 852, la taille de
l'iPhone 15 du design).

## Ce qui vient du design

- `src/theme/tokens.ts` : couleurs (clair et sombre), espacements, rayons,
  typographie Inter et animations, recopiés du design.
- `src/screens/HomeScreen.tsx` : l'écran. Chaque `testID` reprend l'`id` de
  l'élément du design (`hello`, `promo-cta`, `product-1`…).
- `src/components/` : en-tête, bannière promo, carte produit, barre d'onglets,
  et les animations (`motion.tsx` : entrée `scaleIn` de la bannière, entrée
  `fadeUp` décalée de 80 ms entre les cartes, effet `pressScale` à l'appui).

Bibliothèques choisies selon le profil : Reanimated 4 pour les animations,
Ionicons (inclus avec Expo) pour les icônes, `@expo-google-fonts/inter` pour
la police.

## Lancer

```bash
npm install
npx expo start        # puis i (iOS), a (Android) ou w (web)
```

## Tests

```bash
npm run typecheck
npm test
```

Les tests lisent directement le fichier du design et vérifient :

- que les tokens de `tokens.ts` sont exactement ceux du design ;
- que chaque élément du design existe à l'écran (même `id`) ;
- que tous les textes, le placeholder et les 4 onglets sont là, avec le bon
  onglet actif ;
- que les images ont la description (`alt`) du design.

Si quelqu'un modifie le design sans mettre l'écran à jour (ou l'inverse), les
tests échouent. La CI les lance à chaque PR (job « Démo React Native »), et
compile aussi la version web.

## Contrat de design

`wordmobile/contract/` contient l'image de référence de l'écran (clair et
sombre) et le vérificateur, tels que WordMobile les donne à Claude Code
([docs/40](../../docs/40-contrat-de-design.md)). La CI reprend les captures et
échoue si l'écran a changé :

```bash
npm run export:web && npm run capture && npm run contract
```

Ces références servent d'exemple : elles viennent d'un projet d'essai, pas
d'une validation par un vrai utilisateur.

## Ce que la démo a appris sur le format

- **Images sans source** : le design ne donne qu'un `alt`. L'écran affiche un
  emplacement gris à la bonne taille, comme le dit le profil.
- **Mode sombre incomplet** : le design ne redéfinit en sombre que `surface`,
  `background` et `text`. `border` reste donc clair, ce qui se voit sur la
  ligne sous l'en-tête et sur les emplacements d'images.
- **Bouton secondaire sur fond primaire** : le profil dit « fond transparent ou
  surface ». Sur la bannière orange, seul le fond surface reste lisible.
- **En-tête et onglets** : sans navigateur dans le projet, le profil demande
  une simple ligne de boutons. Dans un projet qui a React Navigation ou
  expo-router, Claude Code utiliserait leurs composants.
