# La bibliothèque « Idées »

Dans le studio, l'onglet « Idées », à gauche, a trois rayons :

| Rayon | Ce qu'on y fait |
|---|---|
| Animer | Six mouvements pour une page ou pour toute l'application, treize pour l'élément choisi. Un clic applique, le téléphone rejoue, « Annuler » défait |
| Styles | Quatorze styles, montrés sur sa propre page. Les textes et les pages ne changent pas |
| Demandes | Neuf demandes prêtes à copier pour Claude ou ChatGPT relié à WordMobile, et une place pour adapter une demande trouvée ailleurs |

## Comment c'est fait

- `src/model/library.ts` n'écrit que les champs `motion` du format ([doc 19](19-animations.md)). Le code des quatre langages joue donc ces animations sans travail en plus.
- Le format a gagné quatre apparitions (`slideLeft`, `slideRight`, `dropIn`, `flipIn`) et une boucle (`float`). Un design qui les utilise doit être lu par un serveur à jour.
- La barre du haut et le menu ne bougent jamais. Une animation qui n'a pas de sens sur l'élément choisi est grisée.
- `src/model/presets.ts` : chaque nouveau style est vérifié en clair et en sombre (contraste d'au moins 4,5).

## Les sites d'idées

Motionsites, UI UX Pro Max et Prompt Motion sont cités en liens, rien n'en est repris : leurs contenus appartiennent à leurs auteurs, et ils sont écrits pour des sites web. On peut y copier une demande que l'on a le droit d'utiliser. WordMobile l'entoure alors d'une consigne : adapter au téléphone, garder ses contenus, ignorer ce qui ne parle pas de l'apparence.
