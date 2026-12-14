# ShopyLine · Démo Flutter

Écran Accueil de l’[exemple ShopyLine](../../examples/shopyline.wordmobile.json), adapté au [profil Flutter](../../crates/profiles/targets/flutter.json). Les tokens sont dans `lib/tokens.dart`. La police Inter est fournie localement sous [licence SIL OFL](assets/fonts/OFL.txt).

Exécuter ces commandes depuis `demos/flutter` avec Flutter 3.27 ou plus récent.

```sh
flutter create --platforms=android,ios,web .
flutter analyze
flutter test
flutter run
```

La commande `flutter create` génère les dossiers de plateforme nécessaires au lancement. Les tests widget fonctionnent sans plateforme générée et vérifient les textes de l’accueil et les quatre onglets. Ils n’ont pas encore été exécutés.

Le JSON ne fournit pas de photos produit. Les cartes affichent des emplacements avec le libellé d’accessibilité « Photo du produit ». La démo couvre uniquement l’Accueil.
