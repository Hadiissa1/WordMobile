# Ses propres photos

L'onglet « Photos », à gauche du studio, est le dossier d'images du projet. On y importe ses photos, puis on choisit l'endroit exact de chacune.

| Geste | Effet |
|---|---|
| « Importer des photos », ou glisser des fichiers dans le panneau | Les images entrent dans le dossier (40 au plus) |
| Toucher une photo, puis une image du téléphone | La photo prend la place de cette image |
| Toucher une photo, puis l'espace entre deux éléments | Une nouvelle image est ajoutée là, à la forme de la photo |
| Glisser une photo, ou un fichier de l'ordinateur, sur le téléphone | Même chose en un geste |
| Choisir une image, puis « Choisir la photo » | La photo touchée ensuite dans le dossier y va directement |
| Toucher le nom d'une photo | La renommer. Le design suit |
| La corbeille | La photo quitte le dossier et l'écran. « Annuler » la ramène |

La hauteur et le cadrage se règlent à droite, dans « Style ».

## Ce qui est gardé, et où

- Le design ne contient que le chemin : `"src": "photos/pizza-maison.jpg"`. Le même chemin sert dans l'éditeur, en ligne et dans l'application créée.
- À l'import, la photo est redessinée (1600 pixels au plus, moins de 1 Mio). Le lieu, la date et le modèle de l'appareil disparaissent donc avant tout envoi. Le serveur les retire une seconde fois (`crates/server/src/jpeg.rs`, `png.rs`).
- Sans compte, les photos restent dans ce navigateur (IndexedDB). Un fichier `.wordmobile.json` ne les contient pas : ouvert ailleurs, il montre leur place vide.
- Avec un projet en ligne, elles partent à l'enregistrement, juste après le design, et seulement celles qui ont changé (`src/photos/online.ts`).
- Le téléphone qui ouvre le QR code ne lit que les photos du design qu'il montre.

## Avec Claude ou ChatGPT

L'assistant relié à WordMobile ([document 18](18-serveur-mcp.md)) lit le dossier d'un projet en ligne, regarde chaque photo et la pose où on le demande :

1. importer les photos dans WordMobile, puis enregistrer le projet en ligne ;
2. écrire à Claude ou ChatGPT, par exemple : « Dans mon projet WordMobile Restaurant, mets chaque photo sur le bon plat » ;
3. garder le projet ouvert dans WordMobile : il se met à jour tout seul ([document 57](57-projet-a-jour.md)).

Une photo qui n'est pas dans le dossier est refusée : aucun trou n'arrive dans l'application.

## Dans l'application créée

| Langage | Dossier |
|---|---|
| React Native | `photos/` |
| Flutter | `photos/`, déclaré dans `pubspec.yaml` |
| SwiftUI | `App/Photos/` |
| Jetpack Compose | `app/src/main/assets/photos/` |

L'archive, le dossier relié et l'envoi vers GitHub écrivent les vraies images. Si ce navigateur n'a pas une photo, la page « Exporter » le dit et un carré gris la remplace : l'application se construit quand même.

## Limites

- Une photo HEIC s'importe depuis un iPhone ou Safari, qui la convertit. Les autres navigateurs ne savent pas la lire, et WordMobile le dit.
- Claude et ChatGPT posent les photos déjà importées, mais n'en ajoutent pas : une image jointe à la conversation ne passe pas dans le dossier.
- Les images sont dans PostgreSQL, comme les captures, tant que le stockage d'objets n'existe pas.
