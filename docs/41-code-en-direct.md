# Le code en direct

> État : ✅ construit pour React Native, Flutter, Jetpack Compose et SwiftUI. Demandé par Hadi le 24 décembre 2026 : « on ajoute un bouton dans l'écran, en même temps il est ajouté dans un code ».

WordMobile ne fait pas des images d'applications. Pendant qu'on dessine, il écrit le projet mobile : mêmes écrans, même thème, même navigation. Ce projet se télécharge et se lance.

```mermaid
flowchart LR
  M["Modification à la main<br/>ou par l'IA"] --> D["Design<br/>(JSON validé)"]
  D --> T["Écran du studio"]
  D --> G["Générateur<br/>(dans le navigateur)"]
  G --> P["Panneau Code"]
  G --> Z["Projet .zip"]
  G --> F["Dossier relié"]
  F --> A["Expo, Flutter, Android Studio<br/>ou Xcode"]
```

![La vue « Les deux » : l'écran, et les lignes du bouton choisi](captures/code-en-direct.png)

## Ce qu'on peut faire

- **Voir le code s'écrire.** Au-dessus du téléphone, trois vues : **Téléphone**, **Les deux** (d'office sur un écran large) ou **Code**. Le choix est gardé. Dans une petite fenêtre, « Les deux » met le code sous le téléphone. Les lignes qui viennent de changer s'allument.
- **Passer de l'écran au code et retour.** Choisir un élément montre ses lignes ; cliquer une ligne choisit l'élément.
- **Écrire dans le code** : l'écran change en même temps ([document 43](43-modifier-le-code.md)).
- **Télécharger le projet**, depuis le panneau ou la page Exporter. Le `README.md` du projet donne les commandes.
- **Envoyer sur GitHub**, depuis la page Exporter ([document 48](48-github.md)).
- **Relier un dossier** (Chrome ou Edge sur ordinateur). Chaque changement y est écrit. Si l'application tourne depuis ce dossier avec Expo ou Flutter, elle se met à jour toute seule ; avec Android Studio ou Xcode, il faut relancer. Après un rechargement de la page, il faut choisir le dossier à nouveau.

| Techno choisie | Code |
| --- | --- |
| React Native, ou rien de choisi | ✅ Expo SDK 58, React Navigation, Reanimated |
| Flutter | ✅ Flutter 3.47 ou plus, `material_ui` |
| Jetpack Compose (Android) | ✅ Kotlin 2.4, Material 3, Navigation Compose, Android 8 ou plus |
| SwiftUI (iPhone, iPad) | ✅ iOS 17 ou plus, projet Xcode 16 ou plus, sans dépendance |
| Kotlin Multiplatform, .NET MAUI, Ionic | 🔜 le panneau le dit, et propose de voir l'écran dans une des quatre autres |

### Sur un vrai téléphone, avec React Native

L'application gratuite Expo Go ouvre le projet sans Mac et sans compte développeur Apple. Elle n'accepte que la dernière version du SDK d'Expo : le projet écrit par WordMobile doit la suivre, sinon Expo Go refuse de l'ouvrir. Quand le clavier s'ouvre, l'écran se raccourcit et les champs du bas restent visibles. La barre d'onglets s'efface pendant la frappe, et faire défiler la page ferme le clavier.

## Sans IA, sans réseau

Le code vient directement du design, par des règles. Le même design donne toujours le même code, en quelques millisecondes, sans clé et sans rien envoyer. L'IA change le design ; le code suit, comme pour une modification à la main. Un changement de l'IA encore à relire n'est pas dans le design, donc pas dans le code.

Si le design a un problème de format, le panneau garde le dernier code correct et le signale.

## Le projet écrit

| | React Native | Flutter | Jetpack Compose | SwiftUI |
| --- | --- | --- | --- | --- |
| Écrans, un fichier chacun | `src/screens` | `lib/screens` | `…/screens` | `App/Screens` |
| Thème (clair et sombre) | `src/theme/tokens.ts` | `lib/theme.dart` | `…/theme` | `App/Theme` |
| Bouton, champ, graphique… | `src/components` | `lib/widgets` | `…/components` | `App/Components` |
| Navigation | `src/navigation` | `lib/navigation.dart` | `…/navigation` | `App/Navigation` |

`…` est le dossier du paquet Kotlin : `app/src/main/kotlin/com/example/<nom>`.

- L'id d'un élément devient son `testID` (React Native), sa `Key` (Flutter), son `testTag` (Compose) ou son `accessibilityIdentifier` (SwiftUI) : un test du projet retrouve l'élément du design.
- Les états d'un écran ([document 34](34-etats.md)) deviennent un réglage `status` de cet écran.
- Une note ouverte devient un commentaire « À faire » ; une donnée reliée ([document 39](39-donnees-reelles.md)) un commentaire « Donnée ».
- Seuls les composants utilisés sont écrits. Ils viennent de vrais fichiers, dans `apps/editor/kits`.

## Le dossier relié

WordMobile ne touche qu'à ce qu'il a écrit. `wordmobile.generated.json` garde l'empreinte SHA-256 de chaque fichier.

- Un fichier **changé ailleurs** (par vous, par Claude Code) n'est ni remplacé ni supprimé. Le panneau le dit. Un écran repris à la main n'est donc plus mis à jour par WordMobile.
- Un dossier qui contient déjà autre chose reçoit un **sous-dossier** au nom du projet.
- Un dossier qui contient un autre projet WordMobile est refusé.
- Ouvrir un autre design, ou changer de techno, coupe le lien.

## Sécurité

Un design peut venir d'un inconnu. Ses textes ne deviennent jamais du code : ils passent par `tsString`, `dartString`, `kotlinString`, `swiftString`, `comment` ou `Names` (`src/codegen/common.ts`), et les tests essaient des textes piégés. Seules les images en `https` sont reprises. Les chemins qui sortent du dossier sont refusés, même s'ils viennent du manifeste.

## Organisation du code

| Fichier (`apps/editor`) | Rôle |
| --- | --- |
| `src/codegen/reactNative.ts`, `flutter.ts`, `compose.ts`, `swiftui.ts` | Un générateur par techno |
| `src/codegen/blocks.ts`, `flex.ts`, `shapes.ts` | Ce que Compose et SwiftUI partagent : écriture du code, mise en page, dessins |
| `src/codegen/common.ts` | Textes, noms, thème complet, ce que tous partagent |
| `src/codegen/folder.ts`, `zip.ts`, `lines.ts` | Dossier relié, archive, lignes nouvelles et couleurs |
| `src/ui/CodePane.tsx`, `useCode.ts` | Le panneau |
| `kits/` : `react-native`, `flutter`, `compose`, `swiftui` | Les composants livrés avec le projet |

Ajouter une techno : un fichier dans `src/codegen`, un dossier dans `kits`, une ligne dans `CODE_TARGETS`, `codeTargetOf` et `generateProject`.

## Vérifications

`scripts/generate.mjs` écrit sur le disque les 14 modèles, l'exemple ShopyLine et `test/tout.wordmobile.json`, un design qui utilise tous les éléments. L'intégration continue compile ensuite ces 16 projets :

- React Native : types stricts sur tous les projets, les applications des modèles assemblées par Expo (version web) et touchées bouton par bouton, et celle qui contient tous les éléments assemblée aussi pour iPhone ;
- Flutter : analyse sans remarque, puis chaque écran dessiné en 393 × 852 et 320 × 568, clair et sombre. Un seul débordement fait échouer ;
- Jetpack Compose : les mêmes dessins, avec Robolectric, puis le projet complet assemblé en APK. Un élément qui dépasse ou un texte écrasé fait échouer ;
- SwiftUI, sur un Mac : compilation, les mêmes dessins dans le simulateur, icônes d'Apple vérifiées une à une, puis le projet Xcode construit tel qu'il est livré.

Compose et SwiftUI notent aussi la place de chaque élément, dans le journal : elle se compare à celle de l'aperçu.

```sh
cd apps/editor
node scripts/generate.mjs flutter /tmp/projets
node scripts/check-flutter.mjs /tmp/projets
cd /tmp/projets/_ensemble && flutter pub get && flutter analyze && flutter test
```

SwiftUI se vérifie sur un Mac de GitHub, une ressource rare. L'intégration continue n'en demande un que si le code Swift écrit, ou sa vérification, a changé depuis le dernier essai réussi ; `relance-mac.yml` remet dans la file un essai annulé faute de Mac.

`e2e/code.e2e.mjs` ajoute un bouton dans l'éditeur et vérifie que ses lignes, et elles seules, arrivent dans le code et dans le dossier.

## Limites

- Essayé sur un vrai téléphone Android en React Native, avec Expo Go. Le reste a été compilé et affiché dans les tests de Flutter et d'Android, et dans le simulateur d'iPhone.
- Les données restent celles du design ; la recherche et les filtres y cherchent ([document 44](44-boutons-et-recherche.md)). Brancher une API reste le travail du projet, par exemple avec Claude Code.
- Les icônes sont celles de Feather (et les couverts de Material), de Material ou d'Apple : proches de l'aperçu, pas identiques. En Compose, ce sont celles de l'aperçu.
- La police est téléchargée depuis Google Fonts quand elle y est connue ; sinon celle du téléphone est utilisée. En Compose et en SwiftUI, il faut poser ses fichiers dans le projet ; son `README.md` dit où.
- En Flutter et en Compose, deux objets 3D qui se traversent peuvent être mal superposés.
- En SwiftUI, le geste « glisser pour revenir » n'existe pas : le bouton retour, si.
- En Compose et en SwiftUI, une bordure est dessinée sur l'espace intérieur, au lieu de s'y ajouter : un point d'écart.
- Le code se change dans le panneau, et l'écran suit ([document 43](43-modifier-le-code.md)). Changé dans le dossier avec un autre éditeur, il ne revient pas dans le design.
