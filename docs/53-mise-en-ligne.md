# Mettre l'application en ligne, pas à pas

> État : ✅ construit le 25 décembre 2026, après la première vraie mise en ligne d'une application (« Essai Livraison », Supabase et Render). Les autres combinaisons suivent les pages des hébergeurs, mais n'ont pas encore servi en vrai.

Le code écrit avait déjà son serveur et ses étapes dans `server/README.md`. Il fallait un ordinateur, un terminal et `npm`. Page **Exporter**, **Commencer pas à pas** ouvre maintenant les mêmes étapes dans WordMobile, faisables depuis un téléphone.

| Étape | Ce que WordMobile donne |
| --- | --- |
| Choisir la base et l'hébergement | Un bouton pour Supabase et Render, gratuits pour commencer ; les autres restent proposés |
| Envoyer le code sur GitHub | Le formulaire du [document 48](48-github.md) |
| Créer la base | Le lien, et ce qu'il faut garder |
| Créer les tables et les articles | Un bouton qui copie `schema.sql` et `seed.sql`, à coller dans l'éditeur SQL : ni terminal ni `npm` |
| Mettre le serveur en ligne | Les gestes chez l'hébergeur choisi, et où copier l'adresse de la base |
| Vérifier le serveur | Des liens vers `/health` et `/articles`, une fois l'adresse donnée |
| Relier l'application | La ligne à copier, avec l'adresse, selon la techno |
| L'ouvrir en version web (React Native) | Les réglages d'un site statique gratuit |
| Paiement et e-mails | Facultatif : renvoie au README du serveur |

« C'est fait » ouvre l'étape suivante. Les étapes faites et l'adresse du serveur restent dans le navigateur, par nom de projet.

## Les secrets

WordMobile ne demande jamais le mot de passe de la base, ni une clé. L'adresse du serveur est la seule chose écrite ici ; une adresse avec un mot de passe, ou qui n'est pas en `https://`, est refusée et pas gardée. Le certificat de Supabase est public : `render.yaml` le contient déjà.

## Où est quoi

| Fichier | Rôle |
| --- | --- |
| `apps/editor/src/model/launch.ts` | Les étapes, selon la base, l'hébergement et la techno |
| `apps/editor/src/ui/LaunchPage.tsx` | La page |
| `apps/editor/test/launch.test.tsx` | Toutes les combinaisons, l'adresse refusée, la page |

## Limites

- WordMobile ne crée aucun compte et ne clique pas à votre place chez l'hébergeur.
- « C'est fait » croit la personne : seule la page de contrôle dit si le serveur répond.
- Un autre navigateur ne connaît pas les étapes déjà faites.
- Docker demande un ordinateur et un terminal.
