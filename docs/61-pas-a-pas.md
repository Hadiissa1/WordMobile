# « Pas à pas » : les vidéos d'explication

> État : ✅ construit le 2 janvier 2027, à la demande de Hadi.

`/pas-a-pas` réunit toutes les vidéos, rangées en six parties : Commencer, Dessiner, Demander à l'IA, Essayer, Publier, S'organiser. Une vidéo s'ouvre dans une fenêtre, avec ses étapes écrites : toucher une étape y mène. `?video=photos` ouvre une vidéo, `#dessiner` mène à une partie.

| Où | Ce qu'on y trouve |
|---|---|
| Page d'accueil, « Voyez comment ça marche » | Un bouton par partie, puis ses vidéos |
| Page d'accueil, ailleurs | Un bouton vidéo sous chaque avantage, les modèles et chaque question (`Watch`, `src/ui/Film.tsx`) |
| Chaque nouvelle étape du travail | « Voir en vidéo » (`src/ui/Explain.tsx`) : langage, modèle, Pages, Ajouter, Photos, Idées, le code, Parcours, Vérifier, Aperçu, Exporter, mise en ligne, Mes projets, Équipe |

Les parties simples (contenu, style, activité, compte) n'ont pas de bouton. Rien ne se télécharge avant qu'on touche une vidéo.

## Ajouter une vidéo

1. Filmer et monter ([docs/54](54-page-d-accueil.md#refaire-les-vidéos)) : le mp4 et le jpg vont dans `public/videos`.
2. Écrire ses étapes dans `src/model/videoSteps.json`. Pour une scène de `film.mjs` : `python3 apps/editor/scripts/videos/montage.py /tmp/prises --etapes`. Pour « claude » et « github », qui ont leur propre montage, à la main.
3. Ajouter une ligne dans `src/model/videos.ts`. `test/home.test.tsx` vérifie que chaque vidéo a son fichier, son image et ses étapes.

Après un nouveau montage, refaire aussi les étapes : leurs instants viennent des prises.
