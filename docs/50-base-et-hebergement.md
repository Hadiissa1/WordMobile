# La base de données et l'hébergement au choix

> État : ✅ construit le 24 décembre 2026, à la demande de Hadi. Les quatre serveurs sont essayés sur une vraie base PostgreSQL, en local ; **pas encore dans un vrai compte** Vercel, Cloudflare, Render, Supabase ou Neon.

Une vraie application a un serveur et une base. Dans l'onglet **Projet**, sous le langage, la personne choisit les deux. WordMobile écrit alors aussi le serveur, dans le dossier `server/` du code : panneau Code, téléchargement, dossier relié et [envoi sur GitHub](48-github.md) le contiennent.

| Base de données | Hébergement du serveur |
| --- | --- |
| **PostgreSQL** : la sienne, n'importe où | **Vercel** |
| **Supabase** | **Cloudflare Workers**, relié à la base par Hyperdrive |
| **Neon** | **Render** |
| | **Docker** : son ordinateur ou son serveur, avec la base si elle est à soi |

Les douze combinaisons marchent avec le même code, car les trois bases parlent PostgreSQL. Sans choix, rien ne change : l'application marche seule.

## Ce qui est écrit

| Fichier | Rôle |
| --- | --- |
| `server/README.md` | Les étapes, pour la base et l'hébergement choisis |
| `server/db/schema.sql`, `seed.sql` | Les tables, et les articles dessinés avec leurs prix |
| `server/src/app.ts` | `GET /health`, `GET /articles`, `GET /articles/:id`, `POST /orders`, les [comptes](51-comptes.md) et le [paiement](52-paiement.md) (Hono) |
| `server/src/orders.ts` | Contrôle et enregistrement d'une commande |
| `server/src/db.ts`, `index.ts` | La connexion et le départ, propres à l'hébergement |
| `server/.env.example` | Les réglages à remplir, sans aucun secret |
| `wrangler.jsonc`, `Dockerfile` et `compose.yaml`, ou `render.yaml` | Selon l'hébergement |

### Les articles à l'écran

Dans les quatre technos, quand l'application connaît l'adresse du serveur, les écrans montrent les articles de la base (`src/catalog.ts`, `lib/catalog.dart`, `App/Data/Catalog.swift`, `data/Catalog.kt`) :

- **Changé** : le nom, la légende, le prix et la photo suivent, dans les listes, la fiche, la recherche et le panier. `npm run photo -- "Nom de l'article" photo.jpg`, depuis `server/`, met une photo dans la base ; `image_url` accepte aussi une adresse `https://`. Le montant affiché est celui que le serveur fait payer.
- **Retiré** (`available` à `false`, ou ligne effacée) : sa carte disparaît.
- **Ajouté** : il a une carte au dessin de la dernière de la liste, dans l'écran qui montre le plus d'articles, sa propre fiche, et la recherche le trouve.

Les articles sont relus à l'ouverture et au retour dans l'application. Si le serveur ne répond pas (une offre gratuite s'endort et met une minute à se réveiller), l'application redemande jusqu'à cinq fois ; en attendant, les derniers lus restent. Avec une base vide, ceux du dessin.

### La commande

Si le design a un panier et un bouton qui paie, ce bouton envoie la commande (`src/api.ts`, `lib/orders.dart`, `App/Data/Orders.swift`, `data/Orders.kt`). Si le serveur refuse ou si la connexion se coupe, l'application le dit et garde le panier.

### L'adresse du serveur

| Techno | Où la donner |
| --- | --- |
| React Native | `EXPO_PUBLIC_API_URL` dans `.env` |
| Flutter | `flutter run --dart-define=API_URL=https://votre-serveur` |
| SwiftUI | `App/Data/ServerAddress.swift` |
| Jetpack Compose | `data/ServerAddress.kt` |

Sans elle, l'application marche seule, avec ce qui est dessiné.

## Dans le format

`services` est facultatif, à la racine du design, en 0.2 seulement :

```json
{ "services": { "database": "supabase", "hosting": "vercel" } }
```

Les deux champs vont ensemble. Aucun autre n'est accepté : une adresse ou un mot de passe ne peut pas entrer dans un design. Claude et ChatGPT peuvent le donner à `create_project` ([plugin](18-serveur-mcp.md)).

## Sécurité

- **Les prix viennent de la base.** Le téléphone envoie des titres et des quantités ; un prix envoyé est ignoré.
- **Une commande ne se double pas** : chaque envoi porte une clé, gardée pour un nouvel essai.
- **Un client ne voit que ses commandes** ([comptes](51-comptes.md)). Les tables ont la sécurité par ligne, sans règle : l'API que Supabase ouvre sur la base ne les montre pas non plus.
- **Aucun secret dans les fichiers.** `.env` est ignoré par Git ; Render, Vercel et Cloudflare gardent l'adresse de la base chez eux.
- Entrées bornées (32 Ko, 50 lignes, 99 par ligne), requêtes toujours paramétrées, erreurs internes jamais renvoyées.

## Vérifications

| Quoi | Où |
| --- | --- |
| Chaque base, hébergement et techno : fichiers complets | `test/services.test.tsx` |
| Les quatre serveurs, lancés sur PostgreSQL : articles, commandes, doublons, refus | `scripts/check-server.mjs` |
| Docker : le serveur et sa base démarrent ensemble | CI, « Serveur des applications » |
| Un achat dans l'application écrite : refus, coupure, puis commande reçue | `scripts/check-order.mjs` |
| Prix, nom, retrait, ajout, recherche, fiche, panier, hors connexion, réveil du serveur | `scripts/check-catalog.mjs` |
| En Flutter : le même parcours entier, avec le vrai serveur et un faux Stripe | `scripts/check-flutter/serveur_test.dart` |
| En Jetpack Compose et en SwiftUI (simulateur iPhone) : le même parcours | `scripts/check-compose/ServeurTest.kt`, `scripts/check-swiftui/Achat.swift` |
| `services` permis et refusé (5 cas) | `conformance/cases.json` |

## Limites

- Une photo d'article se donne avec une commande, une à la fois ; il n'y a pas d'écran pour le propriétaire. Le paiement a [ses propres limites](52-paiement.md).
- Aucun vrai compte d'hébergement, ni vrai téléphone, n'a encore servi à un essai.
- Un article ajouté n'apparaît que dans une liste. Le reste de sa fiche (description, avis, couleurs) est celui du dessin.
- Seuls les articles qui ouvrent une fiche suivent la base ; les autres textes restent ceux du dessin.
- Les articles sont lus en une fois, 500 au plus.
- Le serveur refuse les demandes en masse d'un même visiteur (20 commandes en dix minutes, dix comptes par heure ; `src/limits.ts`). Une attaque venue de milliers d'adresses s'arrête chez l'hébergeur. L'adresse du visiteur est celle que donne chaque hébergeur ; avec Docker derrière un relais, elle se règle dans `CLIENT_IP_HEADER`.
- MySQL, MongoDB, Firebase et D1 de Cloudflare ne sont pas proposés.
