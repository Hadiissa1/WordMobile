# 33. L'interface du studio

L'interface suit la maquette de Hadi, gardée dans [`design/`](../design) :
`WordMobile.fig` (24 pages du studio, puis 16 modèles) et
`WordMobile-Studio.html`, le prototype qui se clique. La maquette sert de
base, et Hadi a choisi un mélange : « un chose entre les 2 c'est mieux ». Le
studio garde donc la sobriété de la première interface et prend à la maquette
son identité et ses pages. Les fonctions des étapes 1 à 13 y sont toutes.

![Le studio : calques à gauche, écrans en onglets, téléphone et barre IA au centre, style et outils à droite](captures/studio.png)

## Ce qui vient de la maquette

| Maquette | Dans l'éditeur |
| --- | --- |
| 01 Studio | Logo, violet, police Inter, barre « Décrivez une modification » sous le téléphone |
| 02 Composants | Onglet **Composants** : la palette, avec la recherche et le nombre de composants |
| 03 Thème, 04 Mouvement | Onglets **Style**, **Thème** et **Animation** en haut à droite |
| 08 et 09 Aperçu | **Aperçu** : plein écran sombre, iPhone 15 ou Pixel 8, les liens marchent |
| 10 à 12 Export, Claude Code | **Exporter** : brief à copier, commande `claude mcp add`, fichier à télécharger |
| Langage, galerie | Deux pages, `/langage` avec l'exemple « Première visite ? », puis `/modeles` et ses illustrations ([doc 30](30-demarrer-un-projet.md)) |
| Scénario de Lina | **Scénario guidé**, joué dans le vrai studio |

## Ce qui vient de la première interface

- Les écrans en onglets au-dessus du téléphone : la colonne de gauche reste
  libre pour les calques et les composants.
- Un fond gris uni et des barres fines : le téléphone est plus grand.
- La palette avec un composant par ligne, son nom et son terme anglais.
- Les champs blancs à bord fin et les titres de section gris.

## Ce que la maquette n'avait pas

- **La colonne d'icônes, à gauche,** porte Pages, Ajouter et Contenu, puis les outils : IA, Parcours, Notes,
  Vérifier, Relire, Projet, Comparer, Historique.
  Au départ, elle montre IA, Parcours, Vérifier et Projet ; « Plus » montre les
  autres et le navigateur s'en souvient. Un outil ouvert, ou qui a des notes ou
  des changements à relire, reste toujours visible.
- **Petite fenêtre d'ordinateur** : la gauche et la droite restent, plus
  étroites. Une partie à la fois, avec les boutons du bas, seulement sous
  640 px (téléphone).
- **Le style du 25 décembre 2026**, choisi par Hadi sur maquette : un grand
  téléphone sur un fond clair, des cartes blanches autour.
  - **Pages** montre l'application en images (`PagesPanel.tsx`) ; une vignette
    n'est dessinée que lorsqu'elle est visible. Ailleurs, et sur un téléphone,
    les écrans restent en onglets au-dessus du téléphone.
  - **Une petite barre** se pose au-dessus de l'élément choisi
    (`SelectionBar.tsx`) : IA, écrire dedans, couleur, copie, enlever.
  - **À droite**, le style du texte se choisit sur des tuiles « Aa », les
    couleurs sur des ronds, et la page ouverte par un bouton se voit en image.
  - **En haut** : téléphone, code ou les deux, clair ou sombre, aperçu, export.
- **Des dessins d'exemple** remplacent les photos que le design n'a pas encore
  (`src/model/photos.ts`), choisis d'après la description de l'image. Ils sont
  les mêmes dans l'éditeur, l'aperçu et le code des quatre langages
  (`src/codegen/photos.ts`) : l'application écrite n'emporte que ceux que ses
  textes appellent. Une vraie photo prend leur place ; une description sans mot
  connu garde un cadre avec son texte.
- **Des mots simples** : les éléments portent leur texte, les couleurs et les
  tailles un nom français (`tokenName`, `src/ui/fields.tsx`). L'identifiant et
  le rôle sont en bas du panneau, sous « Pour les développeurs ».
- **Le zoom** est en bas à droite du téléphone.
- **La barre de zone** ([doc 29](29-zone-et-visuels.md)) est posée sur la
  barre IA : à la main au-dessus, avec l'IA en dessous.

## La barre IA

La demande porte sur la place vide choisie, sinon sur l'élément sélectionné,
sinon sur tout l'écran. Elle part tout de suite si un projet en ligne est
ouvert. Sinon le texte attend dans l'onglet IA. La réponse se garde ou s'annule
dans cet onglet, comme avant ([doc 20](20-ia.md)).

## Le scénario guidé

Six étapes sur le modèle e-commerce. La carte sombre avance quand la chose est
vraiment faite : bouton sélectionné, style changé, panier atteint dans l'aperçu,
page Exporter ouverte. Il remplace le design ouvert, et prévient si celui-ci
n'est pas enregistré en ligne.

## Où est le code

| Fichier | Rôle |
| --- | --- |
| `src/ui/editor.css` | Couleurs (`:root`), formes, colonnes |
| `src/ui/App.tsx` | Le studio ; `TOOLS` liste les outils de la barre d'icônes |
| `src/ui/Brand.tsx` | Logo et icônes de l'interface |
| `src/ui/ModelArt.tsx` | Illustrations des modèles, une par `id` |
| `src/ui/PreviewPage.tsx`, `ExportPage.tsx`, `Guide.tsx` | Les pages posées sur le studio |
| `src/model/brief.ts`, `guide.ts` | Le texte du brief, les étapes du scénario |

La police Inter (licence SIL OFL) vient du paquet `@fontsource-variable/inter` :
l'éditeur la sert lui-même, la CSP reste à `font-src 'self'`.

Tests : `test/studio.test.tsx` et `e2e/studio.e2e.mjs`.

## Pas encore fait

- Les poignées de la maquette autour de l'élément choisi : la taille se règle
  dans l'onglet Style.
- « Générer 3 variantes » : l'IA fait une proposition à la fois.
- Quatre modèles de la maquette absents de nos 14 : rendez-vous, événements,
  mobilité et portfolio.
