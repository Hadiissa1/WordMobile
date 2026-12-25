# Serveur de Essai Livraison

Écrit par WordMobile avec l'application : base **Supabase**, hébergement **Render**.

| Adresse | Ce qu'elle fait |
| --- | --- |
| `GET /health` | Le serveur et la base répondent |
| `GET /articles`, `GET /articles/:id` | Les articles en vente |
| `POST /orders`, `GET /orders/:id` | Enregistre une commande, avec les prix de la base ; dit où en est son paiement |
| `POST /payments/webhook` | Reçoit les avis de paiement de Stripe |
| `POST /account`, `GET /account`, `DELETE /account` | Crée un compte, le lit avec ses commandes, l'efface |
| `POST /session`, `DELETE /session` | Connecte, déconnecte |
| `PUT /account/photo`, `DELETE /account/photo` | Garde la photo de profil du client, l'enlève |
| `GET /photos/:id` | Une photo de profil ou d'article |
| `POST /password/forgot`, `/password` | Envoie un lien de mot de passe oublié ; la page où il mène |

## 1. La base

Créez un projet sur https://supabase.com/dashboard. Le bouton **Connect** donne l'adresse de la base ; **Database Settings > SSL Configuration** donne son certificat. Puis :

```sh
npm install
cp .env.example .env   # remplissez-le
npm run db:setup       # crée les tables et y met 3 articles
```

## 2. L'essayer

`npm run dev`, puis ouvrez http://localhost:3000/articles.

## 3. Le mettre en ligne

1. Envoyez le projet sur GitHub. `render.yaml`, à sa racine, décrit le serveur.
2. Sur https://dashboard.render.com, choisissez **New > Blueprint** puis ce dépôt.
3. Render demande `DATABASE_URL` : collez-la là, pas dans le dépôt. Le certificat public de Supabase (`DATABASE_CA`) est déjà dans `render.yaml`.

## 4. Le relier à l'application

Dans le dossier de l'application, créez un fichier `.env` avec l'adresse du serveur, puis relancez Expo :

```
EXPO_PUBLIC_API_URL=https://votre-serveur
```

Le bouton qui paie envoie la commande (`src/api.ts`).

Sans cette adresse, l'application marche seule, comme dans WordMobile.

## 5. Encaisser par carte

Le client paie sur la page de Stripe, puis revient dans l'application. Aucun numéro de
carte ne passe par ce serveur. Vérifiez d'abord que Stripe ouvre des comptes dans votre
pays : https://stripe.com/global.

1. Dans le tableau de bord de Stripe, en **mode test**, copiez la clé secrète (`sk_test_…`)
   dans `STRIPE_SECRET_KEY`, dans les variables d'environnement de Render. Jamais dans le code.
2. Ajoutez un webhook vers `https://votre-serveur/payments/webhook`, avec les événements
   `checkout.session.completed`, `checkout.session.expired`,
   `checkout.session.async_payment_succeeded` et `checkout.session.async_payment_failed`.
   Mettez son secret (`whsec_…`) dans `STRIPE_WEBHOOK_SECRET`.
3. Payez avec la carte d'essai `4242 4242 4242 4242`. La commande passe à « paid ».
4. Pour de vrais paiements, remplacez les deux valeurs par celles du mode réel.

Sans ces réglages, une commande est enregistrée « pending », à encaisser vous-même.
Un contenu numérique vendu dans une application iPhone ou Android doit en général passer
par le paiement d'Apple ou de Google : cette page convient aux objets et aux services réels.

## 6. Mot de passe oublié

Le client écrit son e-mail dans l'application et reçoit un lien vers une page de ce serveur,
où il choisit un nouveau mot de passe. Il faut un compte chez un service d'envoi d'e-mails :

| Service | Clé | Expéditeur |
| --- | --- | --- |
| Brevo, https://www.brevo.com | Une clé API | Une adresse vérifiée chez eux |
| Resend, https://resend.com | Une clé API | Une adresse d'un domaine à vous, vérifié chez eux |

Donnez ces réglages dans les variables d'environnement de Render :

- `EMAIL_SERVICE` : `brevo` ou `resend`
- `EMAIL_KEY` : la clé API. Jamais dans le code.
- `EMAIL_FROM` : `Essai Livraison <bonjour@votre-domaine>`

Sans eux, l'application répond que l'envoi d'e-mails n'est pas prêt. Si un e-mail ne part pas,
la raison est dans les journaux du serveur.

## 7. Les photos

Un client connecté touche ses initiales, sur la page de son compte, pour choisir sa photo.
L'application la réduit, et la base la garde.

Pour donner une photo à un article (JPEG, PNG ou WebP, 1 Mo au plus) :

```sh
npm run photo -- "Nom de l'article" photo.jpg
```

La photo est publiée telle quelle : enlevez-en d'abord le lieu de prise de vue, que les
téléphones y écrivent souvent. Vous pouvez aussi mettre l'adresse `https://` d'une image dans
`image_url`, dans la table `articles`.

## À savoir

- Les commandes sont dans les tables `orders` et `order_lines`. Un client connecté ne voit que les siennes.
- La colonne `details` de `orders` garde ce que le client a répondu en commandant : nom, adresse,
  téléphone, consigne. Sans nom ni adresse, une commande qui les demande est refusée. Ce sont des
  données personnelles : une fois la commande livrée, passez-la à « shipped », et effacez-les quand
  vous n'en avez plus besoin (`update orders set details = '[]' where …`).
- **N'envoyez que les commandes « paid »**, ou « pending » si vous encaissez à la livraison.
  « unpaid » et « expired » ne sont pas payées ; « processing » attend un virement.
- Un remboursement se fait dans Stripe.
- Les mots de passe sont gardés en empreinte (scrypt). Dix essais ratés bloquent un
  compte un quart d'heure. Un lien de mot de passe oublié sert une fois, pendant 30 minutes, et
  un client en reçoit trois par heure au plus.
- Le total compte les articles et la table `fees` (livraison, service), remplie depuis le
  dessin. Si vous changez ces frais, changez aussi `fees` dans `src/cartItems.ts` de l'application.
- Un même visiteur envoie 20 commandes au plus en dix minutes, crée dix comptes par heure, essaie
  30 connexions en dix minutes. Au-delà, le serveur répond 429. Ces limites se règlent dans
  `src/limits.ts` ; le compte est dans la table `visits`, effacée au fil du temps.
- Ces limites arrêtent une personne ou un robot, pas une attaque venue de milliers
  d'adresses : celle-là s'arrête chez l'hébergeur.
