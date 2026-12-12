# 15. Le serveur et l'API (fondation F2)

> **État : ✅ Existe** (fondation F2). Code : `crates/server` (Rust, Axum, PostgreSQL). Le serveur tourne en local ; il n'est **pas encore déployé** (🔜 F5, sur Render + Supabase).
> Ce qui arrive ensuite : connexion OIDC et invitations (🔜 F3), sécurité au niveau des lignes PostgreSQL (🔜 F3), limites partagées dans Redis et journal d'audit (🔜 F4), déploiement et observabilité (🔜 F5).

Le serveur est l'endroit où l'éditeur (🔜 étape 2) et Claude Code (🔜 étape 3, par MCP) enregistrent et lisent les designs. Chaque design qui entre passe par le [validateur Rust](14-validateur-rust.md) avant d'approcher la base.

```mermaid
flowchart LR
    CLIENT["Client<br/>(curl, éditeur 🔜, Claude Code 🔜)"]
    subgraph SRV["crates/server ✅"]
        direction TB
        MW["Protections communes<br/>limite par IP, taille, délai,<br/>en-têtes, id de requête"]
        AUTH["Jeton d'accès<br/>+ limite par compte"]
        ACL["Droits : membre de l'équipe ?<br/>rôle suffisant ?"]
        VAL["Validateur F1<br/>crates/validator ✅"]
        MW --> AUTH --> ACL --> VAL
    end
    PG[("PostgreSQL ✅<br/>migrations embarquées")]
    CLIENT -->|"HTTPS 🔜 (F5)<br/>HTTP en local"| MW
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

Le serveur applique lui-même les migrations au démarrage. `migrate` les applique sans lancer le serveur.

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

## L'API

Toutes les routes métier sont sous `/v1` et demandent un jeton : `Authorization: Bearer wm_...`.

| Méthode et route | Rôle minimum | Ce que ça fait |
| --- | --- | --- |
| `GET /health` | aucun | Le processus répond |
| `GET /ready` | aucun | La base répond (503 sinon) |
| `GET /v1/me` | compte | La personne connectée |
| `GET /v1/orgs` | compte | Ses équipes et son rôle dans chacune |
| `POST /v1/orgs` | compte | Crée une équipe (on en devient propriétaire ; 20 au plus) |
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
| 404 | `not_found`, `no_design` | Introuvable, **ou appartient à une autre équipe** (on ne révèle pas qu'il existe) |
| 409 | `quota_exceeded` | Trop de projets, d'équipes ou de jetons |
| 412 | `revision_conflict` | Le design a changé depuis la lecture |
| 413 | `payload_too_large` | Corps de plus de 2 Mio |
| 415 | `unsupported_media_type` | Le corps n'est pas annoncé comme JSON |
| 422 | `invalid_design` | Design refusé par le validateur ; `issues` donne la liste (mêmes codes que le [validateur](14-validateur-rust.md#le-résultat)) |
| 428 | `revision_required` | Écriture sur un design existant sans `If-Match` |
| 429 | `rate_limited` | Trop de requêtes ; en-tête `Retry-After` |
| 503 | `unavailable` | Base saturée ou trop lente ; réessayer |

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

    USERS { uuid id text display_name text idp_subject timestamptz disabled_at }
    ORGANIZATIONS { uuid id text name }
    MEMBERSHIPS { uuid org_id uuid user_id text role }
    API_TOKENS { uuid id bytea token_hash text prefix timestamptz expires_at timestamptz revoked_at }
    PROJECTS { uuid id uuid org_id text name }
    DESIGNS { uuid id uuid project_id jsonb document bigint revision }
    DESIGN_VERSIONS { uuid design_id bigint revision jsonb document }
```

Ce sont les tables du [modèle de données produit](11-architecture-produit.md#modèle-de-données-postgresql) utiles dès maintenant. Les autres (commentaires, propositions, captures, accès MCP, tâches IA, journal d'audit) viendront avec leurs étapes.

- **Contraintes en base** : rôle parmi `owner` / `editor` / `viewer`, noms de 1 à 100 caractères, empreinte de jeton de 32 octets, révision ≥ 1, document JSON objet. Même un bug dans le code ne peut pas écrire ces valeurs absurdes.
- **Suppressions en cascade** : supprimer un projet supprime son design et son historique ; supprimer une personne supprime ses jetons et ses adhésions.
- **Délais par connexion** : 5 s maximum par requête SQL, 3 s pour attendre un verrou, 10 s pour une transaction oubliée.

## Sécurité

| Protection | Comment |
| --- | --- |
| Jetons | 256 bits aléatoires ; seule l'**empreinte SHA-256** est en base ; montrés une seule fois ; expiration obligatoire (90 jours par défaut, 365 au plus) ; révocables ; 20 actifs au plus par compte |
| Droits | Vérifiés à chaque requête d'après l'équipe et le rôle ; une ressource d'une autre équipe répond 404 |
| SQL | Aucune requête construite avec une valeur venue du client : tout passe en paramètres liés (`$1`...). Un test enregistre `x'); DROP TABLE projects; --` comme simple nom |
| Entrées | Champs inconnus refusés ; noms nettoyés et bornés ; corps limité à 2 Mio ; designs validés par F1 (taille, profondeur, nombre d'éléments) |
| Débit | Limite par IP **et** par compte (algorithme GCRA), réponse 429 avec `Retry-After` ; mémoire des compteurs nettoyée chaque minute |
| Charge | Délai de 15 s par requête ; validation hors du fil principal ; quotas par équipe ; base saturée → 503 au lieu de bloquer |
| Réponses | `nosniff`, `Content-Security-Policy: default-src 'none'`, `X-Frame-Options: DENY`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer` ; identifiant `x-request-id` pour suivre une requête dans les journaux |
| Erreurs | Jamais de détail interne (SQL, pile) dans une réponse ; une panique répond 500 sans tuer le serveur |
| Arrêt | Arrêt propre sur SIGTERM : les requêtes en cours se terminent avant le redéploiement |

**Limites connues**, traitées dans les fondations suivantes :

- Les compteurs de débit sont **en mémoire**, donc propres à chaque copie du serveur. Avec plusieurs copies, ils passeront dans Redis (🔜 F4), et la bordure CDN/WAF ajoutera sa propre limite (🔜 F5).
- La connexion des personnes se fait par jeton créé en ligne de commande. La connexion OIDC (passkeys, double authentification) et les invitations arrivent en F3.
- Pas encore de sécurité au niveau des lignes PostgreSQL : l'isolation repose sur le code (testé). Elle devient une double barrière en F3.
- Pas encore de journal d'audit (🔜 F4), ni de HTTPS (fourni par l'hébergeur, 🔜 F5).
- Sur Supabase, utiliser la chaîne de connexion **directe ou en mode session** : le mode transaction du pooler ne convient pas aux requêtes préparées. À vérifier au déploiement (🔜 F5).

## Comment c'est testé

`cargo test -p wordmobile-server` lance **28 tests d'intégration** contre un vrai PostgreSQL (`crates/server/tests/api.rs`). Chaque test crée sa propre base, neuve et migrée, puis la détruit : ils tournent en parallèle sans se gêner.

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

La CI (`.github/workflows/ci.yml`, job « Serveur Rust + PostgreSQL ») lance ces tests avec un PostgreSQL 16 à chaque push et PR. `cargo fmt` et `cargo clippy -D warnings` couvrent aussi le serveur.

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `src/main.rs` | Commandes `serve`, `migrate`, `create-user` ; arrêt propre |
| `src/app.rs` | Routes et protections communes (taille, délai, en-têtes, id de requête, panique) |
| `src/config.rs` | Réglages lus dans l'environnement |
| `src/db.rs` | Connexion (délais SQL) et migrations |
| `src/auth.rs` | Jetons : génération, empreinte, vérification |
| `src/ratelimit.rs` | Limites de débit par IP et par compte |
| `src/error.rs` | Forme unique des erreurs ; erreurs SQL jamais exposées |
| `src/extract.rs` | Lecture des entrées avec erreurs JSON propres ; nettoyage des noms |
| `src/validation.rs` | Appel du validateur F1 hors du fil principal |
| `src/routes/` | Une ressource par fichier ; `access.rs` porte la règle des droits |
| `migrations/` | Schéma SQL versionné |
