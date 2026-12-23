# 33. L'interface du studio

L'interface suit la maquette de Hadi, gardée dans [`design/`](../design) :
`WordMobile.fig` (24 pages du studio, puis 16 modèles) et
`WordMobile-Studio.html`, le prototype qui se clique. La maquette sert de
base : les fonctions des étapes 1 à 12 y ont trouvé leur place.

![Le studio : écrans et calques à gauche, téléphone et barre IA au centre, style et outils à droite](captures/studio.png)

## Ce qui vient de la maquette

| Maquette | Dans l'éditeur |
| --- | --- |
| 01 Studio | Barre du haut, écrans puis arborescence à gauche, téléphone sur fond à points, barre « Décrivez une modification » dessous |
| 02 Composants | Onglet **Composants** : la palette en deux colonnes, avec la recherche |
| 03 Thème, 04 Mouvement | Onglets **Style**, **Thème** et **Animation** en haut à droite |
| 08 et 09 Aperçu | **Aperçu** : plein écran sombre, iPhone 15 ou Pixel 8, les liens marchent |
| 10 à 12 Export, Claude Code | **Exporter** : brief à copier, commande `claude mcp add`, fichier à télécharger |
| Langage, galerie | Page de démarrage en deux temps, une illustration par modèle ([doc 30](30-demarrer-un-projet.md)) |
| Scénario de Lina | **Scénario guidé**, joué dans le vrai studio |

## Ce que la maquette n'avait pas

- **La barre d'icônes de droite** porte les outils : IA, Parcours, Notes,
  Vérifier, Relire, Projet, Comparer, Historique.
- **La pastille au-dessus du téléphone** porte le zoom, le thème clair ou
  sombre, « Rejouer les animations » et « Sur téléphone ».
- **La barre de zone** ([doc 29](29-zone-et-visuels.md)) partage le cadre de la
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
