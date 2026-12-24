# 12. Un outil universel : cibles et adaptateurs

> **Décision du 12 décembre 2026 :** WordMobile n'est pas lié à ShopyLine. C'est un produit **pour tous les projets, tous les langages et tous les développeurs**. ShopyLine devient un exemple parmi d'autres.
> Ce document était une proposition. **✅ Existe depuis l'étape 3** : le format des profils de cible (`wordmobile-target-profile/3` : `/2` avec les animations, `/3` avec les liens entre écrans ; `crates/profiles`), les profils **React Native et Flutter** (choix de Hadi, 12 décembre 2026) et les outils `list_targets`, `get_target_profile` et `get_screen` avec sa cible (voir [le serveur MCP](18-serveur-mcp.md)). **✅ Existe depuis l'étape 6** : le profil de projet, `push_project_profile` et `get_screen` avec le profil de projet ([document 22](22-import-projet.md)). **🔜 Encore prévu** : les autres changements du format (`component`, `project.targets`…). **✅ Existe depuis l'étape 21** : cinq autres technos et les guides d'équipe ([document 42](42-catalogue-de-technos.md)).

## Le principe

Le format de design décrit déjà une **intention**, pas du code : « une colonne, un titre, un bouton principal de couleur `color.primary` ». C'est ce qui le rend universel. Ce qui manquait, c'est une façon propre de dire à Claude Code **comment** traduire cette intention dans une techno donnée.

La réponse : des **profils**, qui sont des fichiers de données, jamais du code exécuté par WordMobile.

| Profil | Décrit | Écrit par | Exemple |
| --- | --- | --- | --- |
| **Profil de cible** | Comment une techno exprime chaque élément et chaque mise en page | L'équipe WordMobile, puis la communauté | `flutter` : `column` → `Column`, `button` (primary) → `FilledButton` |
| **Profil de projet** | Comment **ce** projet précis fait les choses : fichier de thème, composants maison, conventions | Claude Code, à l'import (étape 6) | « Les boutons de ce projet utilisent `AppButton` dans `lib/ui/app_button.dart` » |

Au moment d'appliquer un écran, Claude Code reçoit **trois choses** : le design, le profil de cible et le profil de projet. Il écrit ensuite le code dans le style du projet.

```mermaid
flowchart LR
    D["Design<br/>(intention, format WordMobile)"]
    T["Profil de cible<br/>ex. flutter, swiftui, web-react"]
    P["Profil de projet<br/>composants et thème du projet"]
    CC["Claude Code"]
    CODE["Code dans le projet<br/>(la techno du projet)"]

    D --> CC
    T --> CC
    P --> CC
    CC --> CODE
```

## Ce que contient un profil de cible

Exemple de correspondances pour cinq technos. Ce tableau est une **base de départ** : les profils publiés disent s'ils ont été essayés dans une application ([document 42](42-catalogue-de-technos.md)).

| Format WordMobile | React Native | Flutter | SwiftUI | Jetpack Compose | Web (React) |
| --- | --- | --- | --- | --- | --- |
| `column` | `View` (flexDirection column) | `Column` | `VStack` | `Column` | `div` en flex colonne |
| `row` | `View` (flexDirection row) | `Row` | `HStack` | `Row` | `div` en flex ligne |
| `gap` | `gap` | `spacing` (Flutter récent) ou `SizedBox` | `spacing:` | `Arrangement.spacedBy` | `gap` |
| `justify: between` | `justifyContent: space-between` | `MainAxisAlignment.spaceBetween` | `Spacer()` entre les enfants | `Arrangement.SpaceBetween` | `justify-content: space-between` |
| `scroll` | `ScrollView` | `SingleChildScrollView` / `ListView` | `ScrollView` | `verticalScroll` / `LazyColumn` | `overflow: auto` |
| `text` | `Text` | `Text` | `Text` | `Text` | `p` / `h1`… |
| `button` | `Pressable` | `FilledButton` / `TextButton` | `Button` | `Button` / `TextButton` | `button` |
| `input` | `TextInput` | `TextField` | `TextField` / `SecureField` | `TextField` | `input` |
| `image` | `Image` | `Image` | `Image` / `AsyncImage` | `Image` / `AsyncImage` (Coil) | `img` |
| Unité des tailles | dp | dp (logique) | pt | dp | px (ou rem) |

Un profil contient aussi :

- **Où vivent les tokens** dans cette techno (fichier de thème, `ThemeData`, `Color` assets, variables CSS…).
- **Comment prendre une capture** de l'écran réel, pour l'aller-retour (étape 7).
- **Quel outil de test visuel** utiliser pour le contrat de design (étape 20, ✅ [document 40](40-contrat-de-design.md)) : l'outil de la techno prend la capture, un même vérificateur la compare partout.
- **Les limites connues** : ce que la techno ne sait pas faire directement, et le contournement conseillé.

Le format réel (✅ étape 3) suit ce plan : `detect`, `units`, `tokens`, `elements` (avec les variantes), `layout`, `style`, `screenshot`, `visual_tests`, `limits`, `accessibility`, `docs`. Le détail et les règles de vérification sont dans [le serveur MCP](18-serveur-mcp.md#les-profils-de-cible) ; les fichiers sont dans `crates/profiles/targets/`.

## Pourquoi des profils en données, pas des plugins en code

| Option | Avantage | Problème |
| --- | --- | --- |
| **Profils en données** (recommandé) | Aucun code étranger ne tourne sur les serveurs ; un profil se valide comme un design ; facile à relire et à contribuer | Moins puissant qu'un programme |
| Plugins en code exécutés par WordMobile | Très puissants | Chaque plugin est une porte d'entrée pour un attaquant ; contraire à l'exigence de sécurité forte |

La puissance vient de toute façon de **Claude Code**, qui écrit le code. Le profil ne fait que le guider. Les profils sont donc des fichiers JSON validés par un schéma, versionnés, réservés à leurs projets pour ceux d'une équipe, et relus avant publication pour ceux de la communauté.

## Import de n'importe quel projet (étape 6, généralisée)

1. Claude Code ouvre le projet du développeur, quelle que soit sa techno.
2. Il détecte la techno (fichiers `package.json`, `pubspec.yaml`, `Package.swift`, `build.gradle.kts`…).
3. Il lit le thème et les composants maison, et les envoie à WordMobile avec `push_project_profile`.
4. WordMobile valide ce profil et l'enregistre avec le projet.
5. L'éditeur dessine alors avec les couleurs, polices et composants **du projet**.

Si la techno n'a pas encore de profil de cible, WordMobile le dit clairement et Claude Code travaille sans, à partir du design seul.

## Ce qui change dans le format

| Changement | Pourquoi |
| --- | --- |
| `project.targets` : la liste des technos du projet (`["flutter"]`, `["react-native", "web-react"]`…) | Un même design peut viser plusieurs technos |
| `device` devient une **surface** extensible : téléphones d'abord, puis tablette, web, bureau | « Tous les projets » ne sont pas que mobiles (proposition, à confirmer) |
| `component` : un élément peut pointer vers un composant du profil de projet | Dessiner avec les briques du projet (étape 6) |
| Unités neutres (points logiques), converties par le profil de cible | dp, pt et px ne sont pas la même chose |

Ces changements sont encore 🔜. La version 0.2 du format existe depuis le 13 décembre 2026, avec les animations seulement ([document 19](19-animations.md)) ; ces champs viendront avec leurs étapes.

## Nouveaux outils MCP

| Outil | Sens | Rôle |
| --- | --- | --- |
| `list_targets` ✅ | WordMobile → Claude Code | Technos prises en charge et version de leur profil |
| `get_target_profile(cible)` ✅ | WordMobile → Claude Code | Le profil d'une techno |
| `get_screen(id, cible)` ✅ | WordMobile → Claude Code | Le design + le profil de cible et le profil de projet en un appel |
| `push_project_profile` ✅ | Claude Code → WordMobile | Techno détectée, thème, composants du projet (étape 6) |

## Impact sur la feuille de route

| Étape | Avant | Maintenant |
| --- | --- | --- |
| 3 ✅ | Serveur MCP | Serveur MCP **+ format des profils de cible + profils React Native et Flutter** (fait) |
| 5 | Démo ShopyLine | **Démo sur deux projets de technos différentes** (ShopyLine peut en être un) |
| 6 ✅ | Import de ShopyLine | **Import de n'importe quel projet** : détection de la techno + profil de projet ([document 22](22-import-projet.md)) |
| 7, 20 | Captures et tests | Méthode de capture et de test **fournie par chaque profil de cible** |
| 19 | Données réelles de ShopyLine | **Données réelles du projet**, quel qu'il soit |
| 21 ✅ | — | **Catalogue de profils ouvert** : cinq autres technos, guides d'équipe, contributions relues ([document 42](42-catalogue-de-technos.md)) |

## Questions ouvertes

| Question | Proposition |
| --- | --- |
| Ajouter tablette, web et bureau comme surfaces ? | Oui, après le mobile ; garder le nom WordMobile ou non est une décision produit |
| Qui peut publier un profil de cible ? | ✅ Décidé à l'étape 21 : une équipe pour ses projets ; au catalogue, par une PR relue ([document 42](42-catalogue-de-technos.md)) |
