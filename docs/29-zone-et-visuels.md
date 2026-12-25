# 29. Choisir une zone, y ajouter 2D, 3D, diagrammes et tableaux

✅ Existe. On désigne sur le téléphone la partie à modifier, ou une place vide,
et on y travaille des deux façons : à la main ou avec l'IA.

![Une place vide entourée sous la bannière, remplie par l'IA avec un diagramme](captures/zone.png)

## Choisir

| Geste sur le téléphone | Ce qui est choisi |
| --- | --- |
| Cliquer sur un élément | Cet élément |
| Cliquer sur une partie vide d'un conteneur | La place la plus proche, marquée **+ ici** |
| **▭ Entourer une zone** autour d'un élément | Cet élément (couvert à 60 % au moins) |
| Entourer plusieurs éléments | Le plus petit conteneur qui les contient tous |
| Entourer du vide | La place, avec la taille du rectangle |

La barre sous le téléphone propose alors :

| Choix | À la main | Avec l'IA |
| --- | --- | --- |
| Une place vide | Dessin 2D, Objet 3D, Diagramme, Graphique, Tableau, Image, Texte, Bouton, ou **Autre…** (toute la palette) | **✦ Avec l'IA** : décrire ce qu'on veut à cet endroit |
| Un élément | La petite barre au-dessus de lui : écrire dedans, couleur, copie, enlever ; l'onglet Style ; **+ Ajouter après** ou **dedans** | **✦ Modifier avec l'IA**, contenu compris |

Une place est désignée par son conteneur et **l'élément qui la précède**, pas
par un numéro : elle reste juste si le design bouge pendant que l'IA travaille.
Si ce voisin a disparu, l'ajout va à la fin du conteneur ; si le conteneur a
disparu, l'éditeur le dit et ne change rien. Échap oublie la place.

L'écran reste en Flexbox : un ajout se range **entre** les éléments, il ne
flotte pas à une position libre. Un rectangle donne donc l'ordre et la taille.

## Les cinq types visuels

Ajoutés au format 0.2 (refusés dans une `0.1`), communs à toutes les technos.
Aucun ne porte de lien ; `alt` est obligatoire sauf pour le tableau, dont le
texte se lit déjà.

| Type | Contenu | Bornes |
| --- | --- | --- |
| `drawing` | `view` (repère) et `shapes` : `rect`, `ellipse`, `line`, `polygon`, `path`, `text` | 200 formes |
| `scene` | `objects` : `box`, `sphere`, `cylinder`, `cone`, `torus`, avec `size`, `position`, `rotation`, `color` ; `camera`, `spin` | 50 volumes |
| `chart` | `kind` (`bar`, `line`, `area`, `donut`) et `data` (nom, valeur positive, couleur) | 50 valeurs |
| `table` | `columns` et `rows` (une case par colonne) | 8 colonnes, 100 lignes |
| `diagram` | `nodes` (`box`, `pill`, `diamond`), `links` (avec texte), `direction` | 30 nœuds, 60 liens |

```json
{ "id": "steps", "type": "diagram", "alt": "Étapes de la livraison",
  "nodes": [{ "id": "paid", "label": "Payée", "shape": "pill" }, { "id": "sent", "label": "Expédiée" }],
  "links": [{ "from": "paid", "to": "sent", "label": "24 h" }] }
```

Les couleurs acceptent les tokens (`color.primary`) : un dessin suit le thème
et le mode sombre. En 3D, `y` est vers le haut et les angles sont en degrés.

Un design reste **des données** : ni SVG brut, ni HTML, ni fichier 3D externe.
Un tracé `path` n'accepte que des commandes et des nombres.

## Dans l'éditeur

- **Aperçu** : dessin et diagramme en SVG, graphique et tableau en HTML. La 3D
  est calculée en JavaScript (`src/model/scene3d.ts`, tampon de profondeur),
  sans WebGL ni bibliothèque. Le diagramme se place tout seul
  (`src/model/diagram.ts`), boucles comprises.
- **Réglages** : `src/ui/VisualEditors.tsx`. Retirer une étape retire ses
  flèches ; ajouter une colonne ajoute une case à chaque ligne.
- **Zone** : toute la décision est dans `src/model/zone.ts`, sans navigateur.
- **Comparer** ([document 23](23-comparer-ecran-reel.md)) : les visuels ne sont pas
  jugés, comme les photos ; seul le tableau l'est.

## Avec l'IA

Deux demandes de plus que dans le [document 20](20-ia.md) (migration `0010`) :

| `kind` | Envoyé | Ce que le serveur vérifie |
| --- | --- | --- |
| `edit` | `element_id` | L'élément garde son identifiant ; son contenu peut changer ; le design reste valide |
| `insert` | `place` : `parent_id`, `after_id` (absent : en premier), `width`, `height` | Un seul nouvel élément, à cette place ; le reste ne bouge pas ; le design reste valide |

Un identifiant déjà pris est renommé. Les notes et les liens ne partent pas à
l'IA et restent sur les éléments gardés ; si l'IA retire un élément qui en
portait, l'éditeur annonce combien sont partis avec lui.

## Pour Claude Code

Le brief résume chaque visuel et liste ses couleurs. Les profils de cible disent
comment le rendre en React Native et en Flutter ; une vraie scène 3D y demande
une bibliothèque, que le profil nomme.

## Tests

`conformance/cases.json` (mêmes cas en Rust, WebAssembly et Zod),
`crates/server/tests/ai.rs`, `apps/editor/test/zone.test.tsx`, et
`apps/editor/e2e/zone.e2e.mjs` (vrai navigateur, vrai serveur, faux Claude).

## Ce qui n'est pas encore fait

- L'IA n'a été essayée ici qu'avec le faux Claude : la qualité des dessins du
  vrai modèle reste à juger.
- Importer une image, un SVG ou un modèle 3D existant ; textures et ombres.
- Valeurs négatives et plusieurs séries dans un graphique.
- Glisser une forme ou un volume à la souris : les réglages sont des champs.
