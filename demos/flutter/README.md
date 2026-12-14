# Démo Flutter : l'écran Accueil de ShopyLine

Cette petite application Flutter reproduit l'écran **Accueil** (`home`) du
design [`examples/shopyline.wordmobile.json`](../../examples/shopyline.wordmobile.json),
en suivant le profil cible
[`crates/profiles/targets/flutter.json`](../../crates/profiles/targets/flutter.json).
Elle a été écrite par Codex (le CLI d'OpenAI), puis relue, testée et complétée
(voir [docs/21](../../docs/21-demo-deux-technos.md)).

| Clair | Sombre |
| --- | --- |
| ![Écran Accueil, thème clair](captures/accueil-clair.png) | ![Écran Accueil, thème sombre](captures/accueil-sombre.png) |

Captures prises sur la version web de l'application (393 × 852, la taille de
l'iPhone 15 du design).

## Ce qui vient du design

- `lib/tokens.dart` : couleurs (clair et sombre), espacements, rayons,
  typographie Inter (`height` = hauteur de ligne / taille) et animations, plus
  le thème Material 3 qui les utilise.
- `lib/main.dart` : l'écran. Chaque `Key` reprend l'`id` de l'élément du
  design (`hello`, `promo-cta`, `product-1`…). Animations : entrée de la
  bannière (`scaleIn`), entrée `fadeUp` décalée de 80 ms entre les cartes,
  effet `pressScale` à l'appui ; tout est coupé si le téléphone demande moins
  d'animations.
- `assets/fonts` : la police Inter (4 graisses), sous
  [licence SIL OFL](assets/fonts/OFL.txt).

Material vient du paquet `material_ui` : depuis Flutter 3.47, l'import
`package:flutter/material.dart` est déprécié au profit de ce paquet.

## Lancer

Flutter 3.47 ou plus récent, depuis `demos/flutter` :

```sh
flutter create --platforms=android,ios,web .   # une fois : dossiers de plateforme
flutter run
```

## Tests

```sh
flutter analyze
flutter test
```

`test/design_test.dart` lit directement le fichier du design et vérifie :

- que les tokens de `tokens.dart` sont exactement ceux du design ;
- que chaque élément du design existe à l'écran (même `id`) ;
- que tous les textes, le placeholder et les 4 onglets sont là, avec le bon
  onglet actif ;
- que les images ont la description (`alt`) du design.

`test/widget_test.dart` (écrit par Codex) vérifie en plus les icônes des
onglets et le carrousel horizontal. La CI lance l'analyse et les tests à chaque
PR (job « Démo Flutter »).

## Différences avec la démo React Native

Les deux démos suivent le même design, mais chaque profil laisse un peu de
choix :

- **Bouton « Voir les offres »** : ici un `OutlinedButton` à bord blanc, comme
  le dit le profil Flutter pour un bouton secondaire ; en React Native, un fond
  blanc avec texte orange.
- **Onglet actif** : la `NavigationBar` de Material 3 met une pastille orange
  derrière l'icône ; en React Native, l'icône et le texte passent en orange.
- **Images sans source** : emplacement de la couleur du fond ici, de la couleur
  `border` en React Native.
