# 15. Le serveur et l'API (fondations F2 et F3)

> **État : ✅ Existe** (fondations F2 et F3). Code : `crates/server` (Rust, Axum, PostgreSQL). Le serveur tourne en local ; il n'est **pas encore déployé** (🔜 F5, sur Render + Supabase).
> F3 a ajouté : connexion des personnes par un fournisseur d'identité OIDC, invitations, gestion des membres, et **isolation des équipes par PostgreSQL lui-même** (sécurité au niveau des lignes). Ce qui arrive ensuite : limites partagées dans Redis et journal d'audit (🔜 F4), déploiement et observabilité (🔜 F5).

Le serveur est l'endroit où l'éditeur (🔜 étape 2) et Claude Code (🔜 étape 3, par MCP) enregistrent et lisent les designs. Chaque design qui entre passe par le [validateur Rust](14-validateur-rust.md) avant d'approcher la base.

```mermaid
flowchart LR
    CLIENT["Client<br/>(curl, éditeur 🔜, Claude Code 🔜)"]
    subgraph SRV["crates/server ✅"]
        direction TB
        MW["Protections communes<br/>limite par IP, taille, délai,<br/>en-têtes, id de requête"]
        AUTH["Jeton OIDC ou jeton d'API<br/>+ limite par compte"]
        ACL["Droits : membre de l'équipe ?<br/>rôle suffisant ?"]
        VAL["Validateur F1<br/>crates/validator ✅"]
        MW --> AUTH --> ACL --> VAL
    end
    IDP["Fournisseur d'identité OIDC<br/>(Supabase Auth, choisi)"]
    PG[("PostgreSQL ✅<br/>règles par ligne (RLS) ✅<br/>rôle wordmobile_app")]
    CLIENT -->|"HTTPS 🔜 (F5)<br/>HTTP en local"| MW
    AUTH -.->|"clés publiques (JWKS)"| IDP
    VAL --> PG
```

## Lancer en local

Il faut Rust (stable) et un PostgreSQL 16. Le plus simple est Docker :

```bash
docker compose up -d                       # PostgreSQL local (docker-compose.yml)
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres

cargo run -p wordmobile-server -- create-user "Hadi"   # compte + équipe + jeton (affiché une fois)
cargo run -p wordmobile-server -- serve                # http://127.0.0.1:8080
```

Le serveur applique lui-même les migrations au démarrage (avec le rôle de connexion), puis ouvre ses connexions de travail avec le rôle restreint `wordmobile_app`. `migrate` applique les migrations sans lancer le serveur. Le rôle de connexion doit pouvoir créer un rôle (c'est le cas de `postgres` en local et sur Supabase).

Sans réglage OIDC, seuls les jetons d'API `wm_...` sont acceptés : c'est suffisant pour développer. Pour la connexion des personnes, voir [Comptes et connexion](#comptes-et-connexion-f3).

Essai rapide :

```bash
TOKEN=wm_...                    # le jeton affiché par create-user
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8080/v1/orgs
curl -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
     -d '{"name":"ShopyLine"}' http://127.0.0.1:8080/v1/orgs/<org_id>/projects
curl -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
     --data-binary @examples/shopyline.wordmobile.json \
     http://127.0.0.1:8080/v1/projects/<project_id>/design
```

### Réglages

Tous les réglages viennent des variables d'environnement (modèle : `crates/server/.env.example`). Aucun secret n'a de valeur par défaut, et la chaîne de connexion n'est jamais écrite dans les journaux.

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | (obligatoire) | Connexion PostgreSQL |
| `PORT` / `BIND_ADDR` | `127.0.0.1:8080` | `PORT` (donné par Render) fait écouter sur `0.0.0.0:PORT` |
| `DB_MAX_CONNECTIONS` | 10 | Connexions vers la base, par copie du serveur |
| `RATE_LIMIT_IP_PER_SEC` / `_BURST` | 20 / 60 | Débit par adresse IP |
| `RATE_LIMIT_USER_PER_SEC` / `_BURST` | 10 / 40 | Débit par compte |
| `KEEP_DESIGN_VERSIONS` | 100 | Révisions gardées par design |
| `TRUST_PROXY` | non | Lire l'IP dans `X-Forwarded-For` (uniquement derrière un proxy de confiance) |
| `LOG_FORMAT`, `RUST_LOG` | texte, `info` | `json` pour des journaux lisibles par une machine |
| `DB_APP_ROLE` | `wordmobile_app` | Rôle PostgreSQL de l'API, sans droit de contourner les règles par ligne |
| `OIDC_ISSUER` | (absent) | Active la connexion OIDC : émetteur attendu, par exemple `https://<ref>.supabase.co/auth/v1` |
| `OIDC_AUDIENCE` | (obligatoire avec OIDC) | Public attendu ; `authenticated` chez Supabase |
| `OIDC_JWKS_URL` | `<émetteur>/.well-known/jwks.json` | Où lire les clés publiques du fournisseur |
| `OIDC_ALGORITHMS` | `RS256,ES256,EdDSA` | Signatures acceptées (asymétriques uniquement ; `HS256` et `none` sont toujours refusés) |
| `OIDC_TRUST_EMAIL` | non | Croire l'adresse e-mail même sans `email_verified`, pour un fournisseur qui exige déjà sa confirmation |

## L'API

Toutes les routes métier sont sous `/v1` et demandent un jeton dans `Authorization: Bearer ...` : soit le jeton du fournisseur d'identité (personne connectée depuis l'éditeur), soit un jeton d'API `wm_...` (scripts, Claude Code).

| Méthode et route | Rôle minimum | Ce que ça fait |
| --- | --- | --- |
| `GET /health` | aucun | Le processus répond |
| `GET /ready` | aucun | La base répond (503 sinon) |
| `GET /v1/me` | compte | La personne connectée (avec `auth` : `oidc` ou `api_token`) |
| `PATCH /v1/me` | compte | Change son nom affiché (`{"display_name": "..."}`) |
| `POST /v1/me/logout-all` | compte | Refuse désormais tous ses jetons OIDC déjà émis |
| `GET /v1/orgs` | compte | Ses équipes et son rôle dans chacune |
| `POST /v1/orgs` | compte | Crée une équipe (on en devient propriétaire ; 20 au plus) |
| `GET /v1/orgs/{org}` | lecteur | Une équipe et son rôle dedans |
| `PATCH /v1/orgs/{org}` | propriétaire | Renomme l'équipe |
| `DELETE /v1/orgs/{org}` | propriétaire | Supprime l'équipe, ses projets, designs, historique et invitations |
| `GET /v1/orgs/{org}/members` | lecteur | Membres et rôles |
| `PATCH /v1/orgs/{org}/members/{user}` | propriétaire | Change un rôle (`{"role": "editor"}`) |
| `DELETE /v1/orgs/{org}/members/{user}` | propriétaire, ou soi-même | Retire un membre, ou quitte l'équipe |
| `GET /v1/orgs/{org}/invitations` | propriétaire | Invitations en attente (jamais le lien entier) |
| `POST /v1/orgs/{org}/invitations` | propriétaire | Crée une invitation (`role`, `email` facultatif, `expires_in_days` de 1 à 30, 7 par défaut) ; le lien `wmi_...` n'est montré qu'une fois |
| `DELETE /v1/orgs/{org}/invitations/{id}` | propriétaire | Révoque une invitation |
| `POST /v1/invitations/accept` | compte | Rejoint l'équipe (`{"token": "wmi_..."}`) |
| `GET /v1/orgs/{org}/projects?limit=&after=` | lecteur | Projets de l'équipe, paginés |
| `POST /v1/orgs/{org}/projects` | éditeur | Crée un projet (`{"name": "..."}`) |
| `GET /v1/projects/{id}` | lecteur | Un projet |
| `PATCH /v1/projects/{id}` | éditeur | Renomme |
| `DELETE /v1/projects/{id}` | propriétaire | Supprime le projet, son design et son historique |
| `GET /v1/projects/{id}/design` | lecteur | Design courant + révision (en-tête `ETag`) |
| `PUT /v1/projects/{id}/design` | éditeur | Enregistre un design validé (voir plus bas) |
| `GET /v1/projects/{id}/design/versions?limit=&before=` | lecteur | Historique (sans les documents) |
| `GET /v1/projects/{id}/design/versions/{rev}` | lecteur | Une révision complète |
| `POST /v1/validate` | compte | Valide un design sans l'enregistrer (rapport du validateur) |
| `GET /v1/tokens` | compte | Ses jetons actifs (jamais le jeton entier) |
| `POST /v1/tokens` | compte | Nouveau jeton (montré une seule fois ; 1 à 365 jours) |
| `DELETE /v1/tokens/{id}` | compte | Révoque un de ses jetons |

### Les erreurs

Toutes les erreurs ont la même forme, avec un `code` stable pour les machines et un `message` en français :

```json
{ "error": { "code": "revision_conflict", "message": "le design a changé depuis votre lecture...", "current_revision": 4 } }
```

| Statut | `code` | Quand |
| --- | --- | --- |
| 400 | `bad_request` | Corps ou paramètres mal formés, champ inconnu, nom vide ou trop long |
| 401 | `unauthorized` | Jeton absent, inconnu, expiré, révoqué, ou compte désactivé |
| 403 | `forbidden` | Membre de l'équipe, mais rôle insuffisant |
| 403 | `email_mismatch` | Invitation réservée à une autre adresse e-mail vérifiée |
| 404 | `not_found`, `no_design` | Introuvable, **ou appartient à une autre équipe** (on ne révèle pas qu'il existe) |
| 404 | `invalid_invitation` | Invitation inconnue, expirée, révoquée ou déjà utilisée (une seule réponse pour les quatre cas) |
| 409 | `quota_exceeded` | Trop de projets, d'équipes, de jetons, d'invitations en attente ou de membres |
| 409 | `already_member` | Invitation acceptée par quelqu'un qui est déjà membre |
| 409 | `last_owner` | Le changement laisserait l'équipe sans propriétaire |
| 412 | `revision_conflict` | Le design a changé depuis la lecture |
| 413 | `payload_too_large` | Corps de plus de 2 Mio |
| 415 | `unsupported_media_type` | Le corps n'est pas annoncé comme JSON |
| 422 | `invalid_design` | Design refusé par le validateur ; `issues` donne la liste (mêmes codes que le [validateur](14-validateur-rust.md#le-résultat)) |
| 428 | `revision_required` | Écriture sur un design existant sans `If-Match` |
| 429 | `rate_limited` | Trop de requêtes ; en-tête `Retry-After` |
| 503 | `unavailable` | Base saturée ou trop lente, ou clés du fournisseur d'identité injoignables ; réessayer |

### Enregistrer un design sans écraser celui d'un autre

Deux personnes (ou une personne et Claude Code) peuvent modifier le même design. Le serveur utilise un **contrôle de concurrence optimiste** : chaque écriture dit quelle révision elle remplace.

```mermaid
sequenceDiagram
    participant A as Éditeur A
    participant S as Serveur
    participant B as Éditeur B
    A->>S: GET design
    S-->>A: révision 3 (ETag "3")
    B->>S: GET design
    S-->>B: révision 3
    A->>S: PUT design, If-Match "3"
    S-->>A: 200, révision 4
    B->>S: PUT design, If-Match "3"
    S-->>B: 412 revision_conflict, current_revision 4
    Note over B: relit la révision 4,<br/>refait sa modification
```

- Premier design d'un projet : `PUT` **sans** `If-Match` → 201, révision 1.
- Ensuite : `If-Match: "N"` obligatoire (428 sinon). Une requête envoyée deux fois ne crée donc jamais deux révisions : la seconde reçoit 412.
- Chaque révision est gardée dans `design_versions`. Seules les 100 dernières sont gardées (réglable), pour que la base ne grossisse pas sans fin.
- Le corps est le document `.wordmobile.json` lui-même. Il est validé **avant** d'ouvrir la transaction, sur un fil dédié pour ne pas ralentir les autres requêtes.

## Comptes et connexion (F3)

WordMobile ne stocke **aucun mot de passe**. La personne se connecte chez un fournisseur d'identité OpenID Connect (mot de passe, passkey, double authentification), qui lui remet un jeton signé. Le serveur vérifie ce jeton à chaque requête. Il accepte n'importe quel fournisseur standard ; **Supabase Auth** est le fournisseur choisi (décision du 12 décembre 2026), puisque la base est déjà chez Supabase (passkeys en bêta, double authentification, offre gratuite). Le choix se fait par les réglages `OIDC_*`, sans changer le code.

```mermaid
sequenceDiagram
    participant P as Personne (éditeur 🔜)
    participant I as Fournisseur d'identité
    participant S as Serveur WordMobile
    participant DB as PostgreSQL
    P->>I: connexion (passkey, mot de passe, 2FA)
    I-->>P: jeton signé (JWT, courte durée)
    P->>S: GET /v1/orgs, Authorization: Bearer <jeton>
    S->>S: vérifie signature (JWKS en cache), iss, aud, exp, nbf, sub
    S->>DB: wm_login_oidc(émetteur, sujet, nom, e-mail vérifié)
    Note over DB: première fois : crée le compte<br/>et son équipe personnelle
    DB-->>S: personne, désactivée ?, sessions révoquées ?
    S->>DB: transaction « au nom de » la personne
    DB-->>S: seulement les lignes de ses équipes
    S-->>P: 200
```

- **Vérifications du jeton** : signature avec les clés publiques du fournisseur ; algorithme dans une liste fermée de signatures asymétriques (`none` et `HS256` toujours refusés, même déguisés) ; émetteur et public exacts ; expiration et début de validité (30 s de tolérance d'horloge) ; sujet présent ; 8 Kio au plus.
- **Clés du fournisseur** : téléchargées une fois et gardées en mémoire 6 heures. Une clé inconnue (rotation chez le fournisseur) déclenche un rechargement, **au plus un toutes les 30 secondes** : une avalanche de faux jetons ne transforme pas le serveur en attaquant du fournisseur. Document limité à 64 Kio, 5 s maximum, pas de redirection. Fournisseur injoignable : 503, pas 401.
- **Compte** : reconnu par le couple (émetteur, sujet), jamais par l'adresse e-mail. L'adresse n'est gardée que si le fournisseur la dit vérifiée. Nom affiché nettoyé (caractères de contrôle retirés, 100 caractères au plus).
- **Déconnecter partout** : `POST /v1/me/logout-all` refuse tous les jetons OIDC émis avant. La déconnexion chez le fournisseur reste à faire côté éditeur (🔜 étape 2).
- **Jetons d'API `wm_...`** : inchangés. Une personne connectée par OIDC peut en créer pour Claude Code et ses scripts.

### Brancher Supabase Auth (au déploiement, 🔜 F5)

```bash
OIDC_ISSUER=https://<ref>.supabase.co/auth/v1
OIDC_AUDIENCE=authenticated
# OIDC_JWKS_URL vaut par défaut <émetteur>/.well-known/jwks.json, ce qui convient à Supabase.
OIDC_ALGORITHMS=ES256,RS256
```

Le projet Supabase doit utiliser des **clés de signature asymétriques** (« JWT Signing Keys », ES256 ou RS256). L'ancien secret partagé (HS256) n'est pas accepté : il permettrait à quiconque le connaît de fabriquer des jetons ([Supabase, JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys)).

### Invitations

```mermaid
sequenceDiagram
    participant A as Propriétaire
    participant S as Serveur
    participant B as Personne invitée
    A->>S: POST /v1/orgs/{org}/invitations {role, email?}
    S-->>A: 201 + lien secret wmi_... (montré une fois)
    A-->>B: transmet le lien (message, e-mail...)
    B->>S: se connecte, puis POST /v1/invitations/accept {token}
    S-->>B: 200 {org_id, role}
    Note over S: invitation consommée :<br/>personne d'autre ne peut la réutiliser
```

- Lien de 256 bits aléatoires ; seule son empreinte SHA-256 est en base ; **usage unique** ; expire après 7 jours par défaut (30 au plus) ; révocable.
- Facultatif : `email` réserve l'invitation à une adresse. Seule une personne dont le fournisseur a **vérifié** cette adresse peut l'accepter ; un essai avec une autre adresse ne consomme pas l'invitation.
- Inconnue, expirée, révoquée ou déjà utilisée : la même réponse 404, pour ne rien apprendre à qui essaie des liens au hasard.
- Quotas : 50 invitations en attente et 200 membres par équipe.
- Le serveur **n'envoie pas d'e-mail** : le propriétaire transmet le lien lui-même. L'envoi automatique pourra venir avec l'éditeur.

### Membres et rôles

| Rôle | Peut |
| --- | --- |
| `viewer` (lecteur) | Lire projets, designs, historique, membres |
| `editor` (éditeur) | + créer et renommer des projets, enregistrer des designs |
| `owner` (propriétaire) | + supprimer des projets, inviter, changer les rôles, retirer des membres, renommer ou supprimer l'équipe |

Une équipe garde toujours au moins un propriétaire : la base refuse le dernier départ ou la dernière rétrogradation (409 `last_owner`), même si deux propriétaires se rétrogradent l'un l'autre au même instant. Un membre retiré perd l'accès **à la requête suivante** : les droits sont relus à chaque fois.

## Isolation des équipes par la base (sécurité au niveau des lignes)

En F2, l'isolation reposait sur le code Rust. Depuis F3, **PostgreSQL l'impose aussi** : c'est une seconde barrière, indépendante. Même si une route oubliait de vérifier les droits, la base ne rendrait ni ne modifierait aucune ligne d'une autre équipe.

```mermaid
flowchart LR
    REQ["Requête de Bob"] --> RUST["1ʳᵉ barrière : code Rust<br/>membre ? rôle suffisant ?"]
    RUST --> TX["Transaction au nom de Bob<br/>wordmobile.user_id = Bob"]
    TX --> RLS["2ᵉ barrière : règles PostgreSQL<br/>sur chaque ligne"]
    RLS -->|"lignes des équipes de Bob"| OK["Résultat"]
    RLS -. "lignes d'Ada" .-> NO["Invisibles,<br/>écriture refusée"]
```

Comment c'est fait (migration `0002_accounts_rls.sql`) :

1. **Un rôle restreint.** L'API travaille avec le rôle `wordmobile_app` : pas super-utilisateur, pas de droit de contourner les règles (`NOBYPASSRLS`), et seulement les droits SQL utiles, **colonne par colonne** (par exemple, on peut renommer un projet mais pas changer son équipe).
2. **Une transaction par requête, au nom de la personne.** Le réglage `wordmobile.user_id` est local à la transaction : il disparaît avec elle et ne passe jamais à la requête suivante qui réutilise la connexion. Sans lui, aucune ligne n'est visible.
3. **Des règles sur les 8 tables** : on lit les lignes de ses équipes ; on écrit selon son rôle ; on ne signe qu'en son propre nom (`created_by`, `updated_by`) ; ses jetons et rien d'autre ; les invitations ne sont visibles que des propriétaires.
4. **Quelques fonctions contrôlées** (`SECURITY DEFINER`, chemin de recherche figé, appelables seulement par `wordmobile_app`) pour ce qui se passe avant de savoir qui appelle : retrouver un jeton, première connexion, accepter une invitation, créer une équipe.
5. **Supabase** : la migration retire aussi les droits que Supabase donne par défaut à ses rôles `anon` et `authenticated` sur le schéma public, et les règles ne s'appliquent qu'à `wordmobile_app` : l'API REST automatique de Supabase ne voit rien.

## La base de données

Les migrations sont dans `crates/server/migrations/` et embarquées dans le binaire. Une migration publiée n'est jamais modifiée : on en ajoute une nouvelle.

```mermaid
erDiagram
    USERS ||--o{ MEMBERSHIPS : "est membre"
    ORGANIZATIONS ||--o{ MEMBERSHIPS : "a"
    USERS ||--o{ API_TOKENS : "possède"
    ORGANIZATIONS ||--o{ PROJECTS : "possède"
    PROJECTS ||--o| DESIGNS : "design courant"
    DESIGNS ||--o{ DESIGN_VERSIONS : "historique"

    ORGANIZATIONS ||--o{ INVITATIONS : "invite"

    USERS { uuid id text display_name text idp_issuer text idp_subject text email timestamptz disabled_at }
    ORGANIZATIONS { uuid id text name }
    MEMBERSHIPS { uuid org_id uuid user_id text role }
    API_TOKENS { uuid id bytea token_hash text prefix timestamptz expires_at timestamptz revoked_at }
    PROJECTS { uuid id uuid org_id text name }
    DESIGNS { uuid id uuid project_id jsonb document bigint revision }
    DESIGN_VERSIONS { uuid design_id bigint revision jsonb document }
    INVITATIONS { uuid id uuid org_id text role text email bytea token_hash timestamptz expires_at timestamptz accepted_at }
```

Ce sont les tables du [modèle de données produit](11-architecture-produit.md#modèle-de-données-postgresql) utiles dès maintenant. Les autres (commentaires, propositions, captures, accès MCP, tâches IA, journal d'audit) viendront avec leurs étapes.

- **Contraintes en base** : rôle parmi `owner` / `editor` / `viewer`, noms de 1 à 100 caractères, empreinte de jeton de 32 octets, révision ≥ 1, document JSON objet. Même un bug dans le code ne peut pas écrire ces valeurs absurdes.
- **Suppressions en cascade** : supprimer un projet supprime son design et son historique ; supprimer une personne supprime ses jetons et ses adhésions.
- **Délais par connexion** : 5 s maximum par requête SQL, 3 s pour attendre un verrou, 10 s pour une transaction oubliée.

## Sécurité

| Protection | Comment |
| --- | --- |
| Jetons | 256 bits aléatoires ; seule l'**empreinte SHA-256** est en base ; montrés une seule fois ; expiration obligatoire (90 jours par défaut, 365 au plus) ; révocables ; 20 actifs au plus par compte |
| Connexion | Fournisseur OIDC ; aucun mot de passe chez WordMobile ; signatures asymétriques seulement ; clés en cache, rechargement limité |
| Droits | Vérifiés à chaque requête d'après l'équipe et le rôle ; une ressource d'une autre équipe répond 404 |
| Isolation | **Seconde barrière dans PostgreSQL** : rôle `wordmobile_app` sans contournement, règles sur chaque ligne, droits colonne par colonne |
| Invitations | Lien de 256 bits, empreinte seule en base, usage unique, expiration, adresse vérifiée si demandée |
| SQL | Aucune requête construite avec une valeur venue du client : tout passe en paramètres liés (`$1`...). Un test enregistre `x'); DROP TABLE projects; --` comme simple nom |
| Entrées | Champs inconnus refusés ; noms nettoyés et bornés ; corps limité à 2 Mio ; designs validés par F1 (taille, profondeur, nombre d'éléments) |
| Débit | Limite par IP **et** par compte (algorithme GCRA), réponse 429 avec `Retry-After` ; mémoire des compteurs nettoyée chaque minute |
| Charge | Délai de 15 s par requête ; validation hors du fil principal ; quotas par équipe ; base saturée → 503 au lieu de bloquer |
| Réponses | `nosniff`, `Content-Security-Policy: default-src 'none'`, `X-Frame-Options: DENY`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer` ; identifiant `x-request-id` pour suivre une requête dans les journaux |
| Erreurs | Jamais de détail interne (SQL, pile) dans une réponse ; une panique répond 500 sans tuer le serveur |
| Arrêt | Arrêt propre sur SIGTERM : les requêtes en cours se terminent avant le redéploiement |

**Limites connues**, traitées dans les fondations suivantes :

- Les compteurs de débit sont **en mémoire**, donc propres à chaque copie du serveur. Avec plusieurs copies, ils passeront dans Redis (🔜 F4), et la bordure CDN/WAF ajoutera sa propre limite (🔜 F5).
- Le fournisseur d'identité n'est pas encore branché sur un vrai service : il le sera au déploiement (🔜 F5). Les tests utilisent un faux fournisseur avec des clés générées à chaque test.
- Le serveur n'envoie pas d'e-mail d'invitation (le propriétaire transmet le lien).
- Une personne avec un accès direct à la base en tant que propriétaire des tables (migrations, console Supabase) n'est pas limitée par les règles par ligne : c'est voulu pour l'administration ; ces accès restent hors de l'API.
- Pas encore de journal d'audit (🔜 F4), ni de HTTPS (fourni par l'hébergeur, 🔜 F5).
- Sur Supabase, utiliser la chaîne de connexion **directe ou en mode session** : le mode transaction du pooler ne convient pas aux requêtes préparées. À vérifier au déploiement (🔜 F5).

## Comment c'est testé

`cargo test -p wordmobile-server` lance **53 tests d'intégration** contre un vrai PostgreSQL, plus 4 tests unitaires. Chaque test crée sa propre base, neuve et migrée, puis la détruit : ils tournent en parallèle sans se gêner. L'API y tourne avec le rôle restreint `wordmobile_app`, comme en production.

- `tests/api.rs` (28) : l'API de F2 ;
- `tests/accounts.rs` (18) : connexion OIDC, invitations, membres, équipes ;
- `tests/rls.rs` (7) : la base **seule**, sans le code des routes, refuse l'accès d'une équipe à l'autre.

| Famille | Ce qui est vérifié |
| --- | --- |
| Authentification | Sans jeton, jeton inconnu, tronqué, allongé, mauvais schéma, expiré, révoqué, compte désactivé → 401 ; jetons stockés en empreinte ; on ne révoque pas le jeton d'un autre ; quotas |
| Isolation | Une personne d'une autre équipe reçoit 404 sur **toutes** les routes d'un projet, en lecture comme en écriture, et rien ne change |
| Rôles | Lecteur lit sans écrire ; éditeur écrit sans supprimer ; propriétaire supprime |
| Designs | Aller-retour identique ; révisions ; 428 sans `If-Match` ; 412 sur révision dépassée ; designs invalides refusés avec les codes du validateur ; JSON imbriqué 100 000 fois ; corps de 3 Mio ; mauvais `Content-Type` |
| Concurrence | 8 écritures simultanées sur la même révision : **une seule** gagne ; 6 premières écritures simultanées : une seule crée le design |
| Entrées | Noms vides, trop longs, caractères de contrôle, champs inconnus, mauvais types, pagination hors bornes, texte qui ressemble à du SQL |
| Base | Les contraintes refusent les données absurdes même sans passer par l'API ; les migrations se rejouent sans effet ; suppression en cascade |
| Débit | 429 + `Retry-After` par IP et par compte ; un compte n'est pas pénalisé par un autre |
| Réponses | En-têtes de sécurité et `x-request-id` sur toutes les réponses, y compris les erreurs |
| Connexion OIDC | Première connexion = compte + équipe personnelle ; 8 premières connexions simultanées = un seul compte ; jetons refusés : expiré, pas encore valide, mauvais émetteur ou public, sans sujet ni expiration, autre clé avec le même `kid`, clé inconnue, sans signature, `alg: none`, `HS256` signé avec la clé publique, algorithme changé, trop long ; adresse non vérifiée ignorée ; compte désactivé ; « déconnecter partout » ; clés téléchargées une fois et pas plus d'un rechargement pour 30 jetons à clé inconnue ; fournisseur en panne = 503 |
| Invitations | Accepter puis travailler dans l'équipe ; usage unique ; expirée, révoquée, inventée = 404 ; réservée à une adresse : autre adresse, adresse non vérifiée ou compte sans adresse refusés sans consommer l'invitation ; déjà membre ; quotas d'invitations et de membres ; seuls les propriétaires gèrent |
| Membres | Rôles changés par un propriétaire seulement ; accès coupé dès le retrait ; dernier propriétaire protégé, même contre deux rétrogradations simultanées ; on peut partir de soi-même |
| Base seule (RLS) | Connexion de l'API ni super-utilisateur ni `BYPASSRLS` ; toutes les tables sous règles ; sans personne, rien n'est visible ; chacun ne lit que son équipe, même en visant les identifiants de l'autre ; écritures chez l'autre : 0 ligne ou refus ; rôles appliqués par la base ; colonnes protégées (équipe d'un projet, identité) ; le réglage ne fuit pas d'une transaction à l'autre ; fonctions sensibles fermées au public et à chemin figé |

La CI (`.github/workflows/ci.yml`, job « Serveur Rust + PostgreSQL ») lance ces tests avec un PostgreSQL 16 à chaque push et PR. `cargo fmt` et `cargo clippy -D warnings` couvrent aussi le serveur.

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `src/main.rs` | Commandes `serve`, `migrate`, `create-user` ; arrêt propre |
| `src/app.rs` | Routes et protections communes (taille, délai, en-têtes, id de requête, panique) |
| `src/config.rs` | Réglages lus dans l'environnement |
| `src/db.rs` | Connexions (application avec `wordmobile_app`, administration), migrations, transaction « au nom de » |
| `src/auth.rs` | Authentification : jetons d'API (génération, empreinte) et jetons OIDC |
| `src/oidc.rs` | Vérification des jetons du fournisseur d'identité, cache des clés |
| `src/ratelimit.rs` | Limites de débit par IP et par compte |
| `src/error.rs` | Forme unique des erreurs ; erreurs SQL jamais exposées |
| `src/extract.rs` | Lecture des entrées avec erreurs JSON propres ; nettoyage des noms |
| `src/validation.rs` | Appel du validateur F1 hors du fil principal |
| `src/routes/` | Une ressource par fichier ; `access.rs` porte la règle des droits |
| `migrations/` | Schéma SQL versionné ; `0002` : comptes, invitations, règles par ligne |
