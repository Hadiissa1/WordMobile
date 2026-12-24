# Les comptes des clients

> État : ✅ construit le 24 décembre 2026. Essayé avec le vrai serveur écrit, sur une base PostgreSQL locale et dans la version web de l'application ; pas encore sur un téléphone.

Quand une base est choisie ([document 50](50-base-et-hebergement.md)) et que le design a une page de connexion, l'application écrite, dans les quatre technos, a de vrais comptes. Rien n'est à régler : tout est lu dans le dessin.

| Dans le dessin | Dans l'application |
| --- | --- |
| Un champ e-mail, un champ mot de passe, puis « Se connecter » | Connecte ; un refus est dit et l'écran reste |
| Les mêmes champs, puis « Créer mon compte » ou « S'inscrire » | Crée le compte. Le nom est gardé ; un second mot de passe doit être le même |
| Une page « Mot de passe oublié » : un champ e-mail et un bouton | Envoie un lien pour choisir un nouveau mot de passe |
| « Se déconnecter », bouton ou ligne | Ferme la session. Si personne n'est connecté, le bouton dit « Se connecter » |
| « Supprimer mon compte » | Efface le compte, après une question |
| Nom, e-mail et initiales d'une page de compte ou de profil | Ceux du client, ou « Non connecté » |
| Les initiales dans une pastille carrée ou ronde de cette page | On les touche pour choisir sa photo, puis pour l'enlever |
| Les lignes « Commande nº 1041 » avec leur prix | Les vraies commandes du client, au même dessin, avec leur détail |

Le code est dans `src/account.ts`, `lib/account.dart`, `App/Data/Account.swift` ou `data/Account.kt`. Sans l'adresse du serveur, les écrans restent ceux du dessin.

## Mot de passe oublié

1. Le client écrit son e-mail. L'application répond la même chose que l'adresse ait un compte ou non.
2. Il reçoit un lien vers une page du serveur (`server/src/passwords.ts`), qui s'ouvre dans n'importe quel navigateur, et y choisit son nouveau mot de passe.
3. Il revient se connecter dans l'application.

L'envoi passe par **Brevo** ou **Resend**, au choix du propriétaire (`server/src/email.ts`) : il met sa clé dans les réglages de son hébergeur, jamais dans le code. Les étapes sont dans `server/README.md`. Sans clé, l'application dit que l'envoi d'e-mails n'est pas prêt.

## Photo de profil

Le client connecté touche ses initiales et choisit une photo de son téléphone. L'application la coupe en carré et la réduit à 400 points avant de l'envoyer : le lieu et la date que le téléphone y écrit n'y sont plus. La base la garde (table `photos`), aucun autre service n'est à ouvrir. Les photos des articles se donnent avec `npm run photo` ([document 50](50-base-et-hebergement.md)).

## Sécurité

- Un mot de passe est gardé en empreinte **scrypt**, avec un sel propre à chacun, jamais en clair.
- La clé de session est tirée au hasard et dure 90 jours. La base n'en a que l'empreinte ; le téléphone la garde dans son coffre (`expo-secure-store`), la version web dans l'onglet.
- Dix essais ratés bloquent un compte un quart d'heure, même envoyés tous à la fois.
- Un lien de mot de passe oublié dure 30 minutes et sert une fois. La base n'en a que l'empreinte, et un client en reçoit trois par heure au plus. L'ouvrir ne l'use pas, car des messageries ouvrent les liens avant le client.
- Changer le mot de passe ferme toutes les sessions du client et éteint ses autres liens.
- L'adresse mise dans l'e-mail vient des réglages du serveur, jamais de la demande reçue : sinon, quelqu'un pourrait y mettre la sienne et recevoir la clé.
- Une photo pèse 1 Mo au plus. Le serveur lit son type dans le fichier et n'accepte que JPEG, PNG et WebP. Son adresse est tirée au hasard et change à chaque photo ; qui a cette adresse voit la photo. Elle s'efface avec le compte.
- Un client ne lit que son compte et ses commandes. Effacer un compte garde ses commandes sans dire de qui elles sont.
- On peut commander sans compte. Avec une session finie, l'achat est refusé et l'application demande de se reconnecter.

## Vérifications

| Quoi | Où |
| --- | --- |
| Inscription, connexion, session fermée, essais en rafale, mot de passe oublié, photos, commandes de chacun, sur les quatre hébergements | `scripts/check-server.mjs` |
| Le parcours d'un client dans l'application, avec le vrai serveur | `scripts/check-account.mjs` |
| Le code écrit, et rien de changé sans base | `test/services.test.tsx` |

## Limites

- Aucun e-mail n'est encore parti d'un vrai compte Brevo ou Resend : les essais ont un faux service. Sur Cloudflare, l'envoi n'est pas essayé.
- L'adresse e-mail n'est pas vérifiée à l'inscription, et l'inscription dit si une adresse a déjà un compte.
- L'e-mail et la page sont en français, sans le logo de l'application.
- Une photo se choisit parmi celles du téléphone, pas avec l'appareil photo. Une page dont le client est une image, sans initiales, garde celle du dessin.
- Pas de connexion avec Google, Apple ou un numéro de téléphone.
- Les adresses, les cartes et les favoris restent sur le téléphone.
- Dans le détail d'une commande, le numéro, le montant et l'état sont vrais ; l'adresse est celle du dessin.
- La clé du client est gardée par le téléphone : `expo-secure-store`, `flutter_secure_storage`, le trousseau de l'iPhone (`App/Data/Vault.swift`), le magasin de clés d'Android (`data/Vault.kt`). Sur un iPhone, le trousseau survit à l'application : réinstallée, elle retrouve le client connecté. Sur Cloudflare, le calcul de l'empreinte peut dépasser le temps permis par l'offre gratuite.
