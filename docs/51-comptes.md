# Les comptes des clients

> État : ✅ construit le 24 décembre 2026. Essayé avec le vrai serveur écrit, sur une base PostgreSQL locale et dans la version web de l'application ; pas encore sur un téléphone.

Quand une base est choisie ([document 50](50-base-et-hebergement.md)) et que le design a une page de connexion, l'application React Native écrite a de vrais comptes. Rien n'est à régler : tout est lu dans le dessin.

| Dans le dessin | Dans l'application |
| --- | --- |
| Un champ e-mail, un champ mot de passe, puis « Se connecter » | Connecte ; un refus est dit et l'écran reste |
| Les mêmes champs, puis « Créer mon compte » ou « S'inscrire » | Crée le compte. Le nom est gardé ; un second mot de passe doit être le même |
| « Se déconnecter », bouton ou ligne | Ferme la session. Si personne n'est connecté, le bouton dit « Se connecter » |
| « Supprimer mon compte » | Efface le compte, après une question |
| Nom, e-mail et initiales d'une page de compte ou de profil | Ceux du client, ou « Non connecté » |
| Les lignes « Commande nº 1041 » avec leur prix | Les vraies commandes du client, au même dessin, avec leur détail |

Le code est dans `src/account.ts`. Sans `EXPO_PUBLIC_API_URL`, les écrans restent ceux du dessin.

## Sécurité

- Un mot de passe est gardé en empreinte **scrypt**, avec un sel propre à chacun, jamais en clair.
- La clé de session est tirée au hasard et dure 90 jours. La base n'en a que l'empreinte ; le téléphone la garde dans son coffre (`expo-secure-store`), la version web dans l'onglet.
- Dix essais ratés bloquent un compte un quart d'heure, même envoyés tous à la fois.
- Un client ne lit que son compte et ses commandes. Effacer un compte garde ses commandes sans dire de qui elles sont.
- On peut commander sans compte. Avec une session finie, l'achat est refusé et l'application demande de se reconnecter.

## Vérifications

| Quoi | Où |
| --- | --- |
| Inscription, connexion, session fermée, essais en rafale, commandes de chacun, sur les quatre hébergements | `scripts/check-server.mjs` |
| Le parcours d'un client dans l'application, avec le vrai serveur | `scripts/check-account.mjs` |
| Le code écrit, et rien de changé sans base | `test/services.test.tsx` |

## Limites

- **Un mot de passe oublié ne se remplace pas** et l'adresse e-mail n'est pas vérifiée : il faut l'envoi d'e-mails, à construire.
- Pas de connexion avec Google, Apple ou un numéro de téléphone.
- Les adresses, les cartes et les favoris restent sur le téléphone.
- Dans le détail d'une commande, le numéro, le montant et l'état sont vrais ; l'adresse est celle du dessin.
- La clé du client est gardée par le téléphone : `expo-secure-store`, `flutter_secure_storage`, le trousseau de l'iPhone (`App/Data/Vault.swift`), le magasin de clés d'Android (`data/Vault.kt`). Sur un iPhone, le trousseau survit à l'application : réinstallée, elle retrouve le client connecté. Sur Cloudflare, le calcul de l'empreinte peut dépasser le temps permis par l'offre gratuite.
