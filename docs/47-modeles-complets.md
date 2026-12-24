# Des modèles où tout répond

> État : ✅ construit le 24 décembre 2026. Demandé par Hadi : vérifier que les exemples marchent tous comme la boutique, pour les boutons, les ajouts à l'écran et le code.

Les 14 modèles de départ ([document 30](30-demarrer-un-projet.md)) n'ont plus de bouton sans effet.

## Ce qui a changé

- **Des pages** derrière les menus, les cloches, les réglages, les partages et les formulaires. Une ligne qui ne fait qu'informer (« Livraison offerte ») a le rôle `information` : elle se lit et ne se touche pas.
- **Des filtres qui filtrent** : voyage, immobilier, cours, menu du restaurant, tâches, agenda et bibliothèque.
- **Livraison de repas** a un panier : « + » ajoute un plat, les totaux suivent, payer le vide ([document 45](45-panier-et-memoire.md)).
- **La bonne fiche** pour une opération, une facture, un document, un membre, un genre ou un cours ([document 46](46-fiche-de-chaque-article.md)).
- « Créer les pages manquantes » ne compte plus les lignes à choisir ni celles du panier, et nomme une page d'après la personne, pas ses initiales.

## Vérifications

`e2e/touch.mjs` lit dans chaque design tout ce qui se touche, le touche, et vérifie le résultat : la page ouverte est la bonne, la puce s'allume et filtre, le cœur se remplit, la recherche garde ou cache, le message part, la ligne quitte le panier.

| Essai | Où |
| --- | --- |
| `e2e/touch.e2e.mjs` | Aperçu de l'éditeur |
| `scripts/check-touch.mjs` | Applications React Native générées, version web |
| `test/templates.test.ts` | Aucun élément touchable sans effet |
| `test/codegen.test.ts` | Tableau, graphique, diagramme, dessin et 3D ajoutés à chaque modèle : écrits dans les quatre langages |

Flutter, SwiftUI et Compose sont compilés et chaque écran y est dessiné ; les touchers complets n'y sont joués que pour la boutique et la messagerie.

## Limites

- Ce qui est tapé dans un formulaire n'est pas ajouté à une liste : « Créer la tâche » referme la page.
- Un choix ne suit pas sur la page suivante : l'heure d'un rendez-vous, le bénéficiaire d'un virement. Les pages de confirmation ne les répètent donc pas. La réservation d'un séjour garde le prix dessiné.
- Les réglages choisis ne sont pas gardés après une fermeture.
- Tous les restaurants ont le même menu.
