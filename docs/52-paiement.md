# Le paiement

> État : ✅ construit le 24 décembre 2026. Essayé de bout en bout avec un faux Stripe, le vrai serveur écrit et la version web de l'application ; **jamais avec un vrai compte Stripe ni sur un téléphone**.

Quand une base est choisie ([document 50](50-base-et-hebergement.md)) et que le design a un panier et un bouton qui paie, l'application React Native écrite sait encaisser. Le client paie par carte sur la page de **Stripe**, puis revient dans l'application. Aucun numéro de carte ne passe par l'application ni par le serveur.

Le propriétaire de l'application met deux clés dans les réglages de son hébergeur ; les étapes sont dans `server/README.md`. Sans elles, une commande est enregistrée « pending », à encaisser soi-même.

## Ce qui se passe

1. Le bouton envoie le panier. Le serveur calcule le montant avec les prix de sa base et ouvre une page de paiement.
2. Le client paie, ou renonce : son panier est alors gardé.
3. Le serveur demande le résultat à Stripe, et Stripe le lui envoie aussi : un client qui perd sa connexion après avoir payé a bien sa commande.
4. La page de remerciement s'ouvre, au vrai numéro de la commande.

Si l'écran a un choix comme « Paiement à la livraison », il est suivi : pas de page de paiement, et la commande reste « pending ».

| État | Sens |
| --- | --- |
| `pending` | À encaisser à la livraison |
| `unpaid`, `expired` | Le client n'a pas payé |
| `processing` | Un virement est en route |
| `paid` | Payée |

## Ce que le client dit de sa commande

Le nom, l'adresse, le téléphone ou la consigne partent avec la commande, dans la colonne `details` de la table `orders`, sous le nom qu'ils ont à l'écran. L'application prend :

- les champs et les choix de la page qui paie ;
- ceux des pages par où l'on passe forcément avant, depuis le panier (une « note pour le restaurant », une page d'adresse).

Une commande qui demande un nom, une adresse, un téléphone ou un e-mail et n'en reçoit pas est refusée : « Remplissez « Adresse ». ». Un champ dit « facultatif » peut rester vide. Un champ de carte ou d'IBAN n'est jamais envoyé, et un numéro de carte tapé ailleurs ne garde que ses quatre derniers chiffres. Aucune adresse du serveur ne relit ces réponses. Quand un client efface son compte, elles s'effacent de ses commandes, sauf celles qui restent à livrer.

La règle est dans `src/model/form.ts` (`details`), la même pour les quatre langages.

## Sécurité

- **Le montant vient de la base.** Le client voit le même : si un prix a changé entre-temps, l'achat est refusé et dit pourquoi.
- **On ne paie pas deux fois** : la même commande renvoyée garde la même page de paiement.
- Les avis de Stripe sont vérifiés par leur signature, et le montant payé est comparé à celui de la commande.
- Après le paiement, le serveur ne renvoie que vers l'application ou sa version web, jamais vers un autre site.
- Les monnaies sans centimes (franc CFA) ou à trois décimales (dinar tunisien) sont comptées comme Stripe les attend.

## Vérifications

| Quoi | Où |
| --- | --- |
| Double envoi, abandon, avis faux, en retard ou d'un autre montant, page finie, frais, monnaies | `scripts/check-server.mjs`, sur Vercel, Render et Docker |
| Un client renonce, paie, puis choisit de payer à la livraison | `scripts/check-account.mjs` |

## Limites

- Un choix d'adresse (« Maison ») envoie son nom, pas la rue écrite dessous.
- Stripe n'ouvre pas de compte dans tous les pays (https://stripe.com/global). Aucun autre moyen de paiement n'est écrit pour l'instant.
- Sur Cloudflare, le serveur a le même code, mais le paiement n'y est pas essayé.
- Les frais (livraison, service) sont ceux du dessin, les mêmes pour chaque commande. Une remise dessinée n'est pas comptée.
- Les remboursements se font dans Stripe et ne changent pas l'état de la commande.
- Un contenu numérique vendu dans une application doit en général passer par le paiement d'Apple ou de Google.
- En Flutter, la page de Stripe s'ouvre dans l'application, qui demande toutes les trois secondes si c'est payé. Sur certains téléphones Android, le client ferme lui-même la page.
