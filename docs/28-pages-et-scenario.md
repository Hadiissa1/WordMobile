# 28. Une page derrière chaque bouton, et le scénario

Un bouton qui ne mène nulle part laisse un design à moitié fini. Ici, un clic
crée les pages manquantes, les relie, puis un scénario montre l'application
utilisée du début à la fin.

![Le scénario se joue : le prochain toucher est éclairé, l'étape est surlignée](captures/scenario.png)

## Créer les pages

| Où | Effet |
| --- | --- |
| Onglet **Parcours**, « Créer les pages et les relier » | Tout ce qui se touche sans lien reçoit une page |
| **Propriétés** d'un élément, « Créer sa page » | Cet élément seulement, et les pages que la sienne ouvre |

Sans IA, donc gratuit et immédiat (`apps/editor/src/model/pages.ts`). Tout
s'annule avec un seul Ctrl+Z.

- **Ce qui compte** : boutons, onglets, icônes de barre de titre, cartes et
  lignes qui se touchent (effet au toucher, ou rôle « carte… », « ligne de
  liste »), images et icônes au rôle « bouton… ».
- **Quelle page** : le libellé d'abord (français et anglais), puis l'icône,
  puis l'écran de départ. « Voir les offres » donne une liste ; « Payer », une
  confirmation. Un libellé inconnu donne une page à son nom.
- **L'existant d'abord** : un écran « Mon panier » déjà dessiné est relié, pas
  recréé. Une « Fiche produit » dessinée sert à tous les produits.
- **Pas d'impasse** : les boutons des pages créées mènent tous quelque part.
- **Même style** : tokens, appareil, thème, et barre d'onglets pour les pages
  des onglets. Les noms et prix des produits du design sont repris.

Le design d'exemple (2 écrans, 11 zones sans lien) passe à 34 écrans.

## Le scénario

Tiré des liens (`apps/editor/src/model/scenario.ts`), il suit toujours le
design ; il n'est pas enregistré dedans.

| Version | Contenu |
| --- | --- |
| Principal | Le chemin d'une personne qui va au bout : chercher, choisir, panier, payer, revenir |
| Visite complète | Passe par tous les écrans atteignables |

**Jouer** éclaire chaque toucher, puis le fait. Un clic sur une étape y va ;
toucher l'aperçu rend la main. **Télécharger** donne le texte (`.md`).

## Tests

| Tests | Commande |
| --- | --- |
| Pages, scénario, éditeur (14) | `pnpm --filter @wordmobile/editor test` |
| Icônes reliées (5 cas) | `cargo test -p wordmobile-validator` ; aussi en WebAssembly et Zod |
| Bout en bout | `apps/editor/e2e/pages.e2e.mjs` : création, scénario joué, aucune page qui déborde, liens lus par un client MCP |

## Limites connues

- Les pages créées sont un **point de départ** : textes d'exemple, en français.
- Au-delà de 60 pages créées, les boutons du même genre en partagent une.
- Claude Code reçoit les pages et les liens, pas le texte du scénario.
