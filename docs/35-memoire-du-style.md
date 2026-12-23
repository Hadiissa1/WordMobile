# 35. La mémoire du style (étape 15)

Chaque « Accepter » et chaque « Refuser » de l'outil [Relire](32-relire.md) dit
quelque chose de votre goût. WordMobile le retient, et l'IA en tient compte
dans les demandes suivantes.

![Outil Relire : en bas, « Votre style » et le goût retenu](captures/style.png)

## Le parcours

1. Relire une proposition de l'IA, comme d'habitude.
2. Quand **deux propositions différentes** vont dans le même sens, un goût
   apparaît dans **Votre style**, en bas des outils **IA** et **Relire** :
   « Vous aimez », « Vous évitez ».
3. Les demandes suivantes, quelle que soit leur sorte, l'emportent vers l'IA.
4. **✕** oublie un goût, **Tout oublier** efface la mémoire. La case
   « Apprendre de mes choix et en tenir compte » coupe les deux, dans ce
   navigateur.

Ctrl+Z sur une décision fait aussi oublier ce qu'elle a appris.

## Ce qui est retenu

Des traits qui valent d'un projet à l'autre, par famille d'éléments :

| Propriété | Valeurs |
| --- | --- |
| Coins | droits, légèrement arrondis, bien arrondis, en pilule |
| Marges intérieures, espace entre éléments | serré, moyen, large |
| Ombre, bordure | aucune, légère ou fine, marquée ou épaisse |
| Fond | couleur vive, clair, sombre |
| Bouton | principal, secondaire, discret |
| Titre (20 points et plus) | taille et graisse |
| Alignement d'une colonne ou d'une carte | au début, centré |
| Animations | sorte d'apparition, effet au toucher |
| Ajout | image, icône, dessin 2D, objet 3D, graphique |

**Jamais** de texte, de couleur exacte, de nom de token ni d'identifiant.
Un changement de texte ou de place n'apprend rien.

On retient la valeur d'arrivée (« en pilule ») et non le sens du changement
(« plus rond ») : sinon l'IA irait toujours plus loin.

## Comment un goût se forme

| Règle | Pourquoi |
| --- | --- |
| Une proposition relue = une voix par trait | Trois boutons arrondis d'un coup ne font pas un goût |
| Deux voix au moins, et trois sur quatre d'accord | Un choix isolé peut tenir à l'écran, pas à la personne |
| Seules les 8 dernières voix d'une propriété comptent | Un goût change |
| Une seule valeur aimée par propriété | « Droits » et « en pilule » à la fois n'aideraient pas l'IA |

Le calcul est dans `crates/server/src/style_memory.rs`, à la lecture : effacer
des leçons suffit à oublier.

## Ce que reçoit l'IA

Douze goûts au plus, à la suite du design :

```
<gouts>
- aime : Boutons : coins en pilule
- évite : Cartes : ombre marquée
</gouts>
```

La demande passe toujours avant, puis le thème du projet. Les goûts ne font pas
changer un élément que la demande ne vise pas. La réponse est vérifiée comme
toute autre.

## À qui elle appartient

À la **personne**, pas au projet ni à l'équipe : elle est la même dans tous ses
projets, et personne d'autre ne la lit, pas même un propriétaire. La base
l'impose par ses règles par ligne (table `style_lessons`). Elle disparaît avec
le compte. Les 1 000 dernières leçons environ sont gardées.

Le plan d'origine la rangeait dans un fichier de la machine. Elle est sur le
serveur, comme les designs depuis le passage au produit hébergé
([document 11](11-architecture-produit.md)) : elle suit la personne d'un
ordinateur à l'autre.

## API

Chaque réponse est la mémoire à jour : `{ preferences: [...], reviews }`.

| Route | Effet |
| --- | --- |
| `GET /v1/me/style` | Lire |
| `PUT /v1/me/style/decisions/{id}` | Un clic : `{ review_id, lessons: [{ family, trait, accepted }] }`, 80 leçons au plus. Le renvoyer ne compte pas deux fois |
| `DELETE /v1/me/style/decisions/{id}` | Ce clic a été annulé |
| `DELETE /v1/me/style/preferences/{famille}/{trait}` | Oublier un goût |
| `DELETE /v1/me/style` | Tout oublier |

`family` et `trait` viennent d'une liste fermée, `conformance/style-traits.json`,
que les tests des deux côtés vérifient. Tout le reste est refusé : rien d'écrit
par quelqu'un n'arrive à l'IA par ce chemin.

## Tests

| Où | Quoi |
| --- | --- |
| `crates/server/src/style_memory.rs` | Voix, seuils, goût qui change, liste partagée |
| `crates/server/tests/style_memory.rs` | API, isolation entre personnes, annulation, bornes |
| `crates/server/tests/ai.rs` | Les goûts arrivent à l'IA, sauf coupés, et jamais ceux d'un autre |
| `apps/editor/test/taste.test.tsx` | Traits tirés d'un changement, panneau, Ctrl+Z, panne |
| `apps/editor/e2e/taste.e2e.mjs` | Dans Chromium : apprendre, annuler, demander, oublier |

## Ce qui n'est pas encore fait

- Apprendre d'un écran ou d'un ajout appliqué directement, puis gardé ou annulé.
- Apprendre des retouches faites à la main.
- Écrire un goût soi-même.
- Une mémoire commune à une équipe, ou propre à un projet.
- Une décision prise hors connexion n'apprend rien.
- L'essai avec la vraie API de Claude : les tests utilisent un faux serveur.
