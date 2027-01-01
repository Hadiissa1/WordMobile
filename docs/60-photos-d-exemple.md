# Les photos d'exemple

Une image sans photo montre une vraie photo d'exemple, choisie d'après sa description : « Photo : Sac en toile » montre un sac. C'est vrai dans les modèles, l'éditeur, l'aperçu, le téléphone et l'application créée. Dès que la personne pose sa propre photo ([document 56](56-photos.md)), la sienne la remplace.

Une description sans mot connu garde un cadre avec son texte.

## Où elles sont

| Quoi | Où |
|---|---|
| Les mots reconnus et le fichier de chacun | `src/model/photos.ts` |
| Les images, 1000 pixels de large | `public/exemples/` |
| Les vignettes, 320 pixels | `public/exemples/petit/` |
| Auteur, page et licence de chacune | `public/exemples/credits.json` |

Les cartes des modèles (`src/ui/ModelArt.tsx`) montrent deux vrais écrans de chacun, donc les mêmes photos.

Une page ne charge que les images visibles, et la petite version quand elle suffit.

## Dans l'application créée

L'application n'emporte que les photos que ses textes appellent, dans le même dossier que celles de la personne, sous le nom `exemple-….jpg`. Un fichier (`photos.ts`, `photos.dart`, `Photos.swift`, `Photos.kt`) relie les mots aux images.

## En ajouter une

1. Choisir une photo CC0 ou du domaine public, sans visage reconnaissable, marque ni texte. L'application créée la redistribue : une licence qui l'interdit ne convient pas.
2. La ranger dans les deux tailles, avec sa ligne dans `credits.json`.
3. Ajouter ses mots dans `PHOTOS`, les plus précis d'abord.

`test/photos.test.tsx` vérifie que chaque photo a ses deux tailles et son crédit.
