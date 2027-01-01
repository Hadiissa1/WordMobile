# 15. Le serveur et l'API (fondations F2, F3 et F4)

> **État : ✅ Existe** (fondations F2, F3 et F4). Code : `crates/server` (Rust, Axum, PostgreSQL, Redis). Tout est prêt pour la mise en ligne sur Render + Supabase (F5, voir [mise en ligne](16-mise-en-ligne.md)) ; il n'est **pas encore en ligne**.
> F3 a ajouté : connexion des personnes par un fournisseur d'identité OIDC, invitations, gestion des membres, et **isolation des équipes par PostgreSQL lui-même** (sécurité au niveau des lignes).
> F4 a ajouté : **limites de débit partagées dans Redis** entre toutes les copies du serveur, **journal d'audit** des actions sensibles (en ajout seul, impossible à falsifier depuis l'API), secrets lisibles depuis des fichiers, et en-têtes de sécurité renforcés. Voir [Sécurité de base (F4)](#sécurité-de-base-f4). F5 a ajouté les contrôles au démarrage, l'observabilité et les sauvegardes : voir [mise en ligne](16-mise-en-ligne.md).

Le serveur est l'endroit où l'éditeur (✅ étape 2, voir [l'éditeur](17-editeur.md)) et Claude Code (✅ étape 3, par MCP, voir [le serveur MCP](18-serveur-mcp.md)) enregistrent et lisent les designs. Chaque design qui entre passe par le [validateur Rust](14-validateur-rust.md) avant d'approcher la base.

```mermaid
flowchart LR
    CLIENT["Client<br/>(curl, éditeur ✅, Claude Code 🔜)"]
    subgraph SRV["crates/server ✅"]
        direction TB
        MW["Protections communes<br/>limite par IP, taille, délai,<br/>en-têtes, id de requête"]
        AUD["Journal d'audit ✅<br/>(même transaction que l'action)"]
        AUTH["Jeton OIDC ou jeton d'API<br/>+ limite par compte"]
        ACL["Droits : membre de l'équipe ?<br/>rôle suffisant ?"]
        VAL["Validateur F1<br/>crates/validator ✅"]
        MW --> AUTH --> ACL --> VAL
        ACL --> AUD
    end
    REDIS[("Redis ✅<br/>compteurs de débit partagés")]
    IDP["Fournisseur d'identité OIDC<br/>(Supabase Auth, choisi)"]
    PG[("PostgreSQL ✅<br/>règles par ligne (RLS) ✅<br/>rôle wordmobile_app")]
    CLIENT -->|"HTTPS (Render, F5)<br/>HTTP en local"| MW
    AUTH -.->|"clés publiques (JWKS)"| IDP
    MW -.->|"débit par IP"| REDIS
    AUTH -.->|"débit par compte"| REDIS
    VAL --> PG
    AUD --> PG
```

## Lancer en local

Il faut Rust (stable) et un PostgreSQL 16. Redis est facultatif (sans lui, les compteurs de débit restent en mémoire). Le plus simple est Docker :

```bash
docker compose up -d                       # PostgreSQL et Redis locaux (docker-compose.yml)
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres
export REDIS_URL=redis://127.0.0.1:6379    # facultatif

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

Tous les réglages viennent des variables d'environnement (modèle : `crates/server/.env.example`). Aucun secret n'a de valeur par défaut, et ni la chaîne de connexion ni l'adresse de Redis ne sont jamais écrites dans les journaux.

Les secrets (`DATABASE_URL`, `REDIS_URL`) peuvent aussi être lus dans un fichier : `DATABASE_URL_FILE=/etc/secrets/database_url`. C'est la forme des « fichiers secrets » de Render, Docker et Kubernetes. Donner les deux formes à la fois est refusé au démarrage, pour ne pas se tromper de valeur.

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | (obligatoire) | Connexion PostgreSQL |
| `PORT` / `BIND_ADDR` | `127.0.0.1:8080` | `PORT` (donné par Render) fait écouter sur `0.0.0.0:PORT` |
| `DB_MAX_CONNECTIONS` | 10 | Connexions vers la base, par copie du serveur |
| `RATE_LIMIT_IP_PER_SEC` / `_BURST` | 20 / 60 | Débit par adresse IP |
| `RATE_LIMIT_USER_PER_SEC` / `_BURST` | 10 / 40 | Débit par compte |
| `KEEP_DESIGN_VERSIONS` | 100 | Révisions gardées par design |
| `TRUST_PROXY` | non | Lire l'IP dans `X-Forwarded-For` (uniquement derrière un proxy de confiance) |
| `TRUST_PROXY_HOPS` | 1 | Nombre de proxys de confiance : l'IP du client est la n-ième en partant de la droite (F5, voir [mise en ligne](16-mise-en-ligne.md#3-vérifier-ladresse-des-clients-limites-par-ip)) |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` | (vides) | Export des traces et métriques OpenTelemetry (F5, facultatif) |
| `LOG_FORMAT`, `RUST_LOG` | texte, `info` | `json` pour des journaux lisibles par une machine |
| `DB_APP_ROLE` | `wordmobile_app` | Rôle PostgreSQL de l'API, sans droit de contourner les règles par ligne |
| `OIDC_ISSUER` | (absent) | Active la connexion OIDC : émetteur attendu, par exemple `https://<ref>.supabase.co/auth/v1` |
| `OIDC_AUDIENCE` | (obligatoire avec OIDC) | Public attendu ; `authenticated` chez Supabase |
| `OIDC_JWKS_URL` | `<émetteur>/.well-known/jwks.json` | Où lire les clés publiques du fournisseur |
| `OIDC_ALGORITHMS` | `RS256,ES256,EdDSA` | Signatures acceptées (asymétriques uniquement ; `HS256` et `none` sont toujours refusés) |
| `OIDC_TRUST_EMAIL` | non | Croire l'adresse e-mail même sans `email_verified`, pour un fournisseur qui exige déjà sa confirmation |
| `REDIS_URL` | (absent) | Redis des limites de débit partagées ; `rediss://` pour une connexion chiffrée. Absent : compteurs en mémoire |
| `REDIS_PREFIX` | `wm:` | Préfixe des clés, pour mettre plusieurs environnements sur un même Redis |
| `REDIS_TIMEOUT_MS` | 250 | Attente maximum d'une réponse de Redis ; au-delà, les compteurs en mémoire prennent le relais |
| `PUBLIC_URL` | (absent) | Adresse publique du serveur, ex. `https://api.exemple.app` (étape 3). Annonce le serveur MCP aux clients OAuth (`/.well-known/oauth-protected-resource`). Absent : seuls les jetons donnés à la main marchent sur `/mcp` |

## L'API

Toutes les routes métier sont sous `/v1` et demandent un jeton dans `Authorization: Bearer ...` : soit le jeton du fournisseur d'identité (personne connectée depuis l'éditeur), soit un jeton d'API `wm_...` (scripts, Claude Code). Un jeton du fournisseur donné **à une application** par OAuth (il porte un `client_id`, par exemple Claude Code) est refusé sur `/v1` (403 `mcp_only`) : il n'ouvre que le serveur MCP.

| Méthode et route | Rôle minimum | Ce que ça fait |
| --- | --- | --- |
| `GET /health` | aucun | Le processus répond |
| `GET /ready` | aucun | La base répond (503 sinon) ; `rate_limits` dit où sont les compteurs : `redis`, `memory` ou `redis_unavailable` |
| `GET /v1/me` | compte | La personne connectée (avec `auth` : `oidc` ou `api_token`) |
| `PATCH /v1/me` | compte | Change son nom affiché (`{"display_name": "..."}`) |
| `POST /v1/me/logout-all` | compte | Refuse désormais tous ses jetons OIDC déjà émis |
| `GET /v1/me/audit?limit=&before=&action=` | compte | Journal de ses actions personnelles (jetons, déconnexion) |
| `GET /v1/orgs/{org}/audit?limit=&before=&action=` | propriétaire | Journal d'audit de l'équipe, du plus récent au plus ancien |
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
| `POST /v1/invitations/look` | compte | Montre une invitation sans l'accepter : qui invite, équipe, rôle, projets (`{"token": "wmi_..."}`) |
| `POST /v1/projects/{id}/move` | propriétaire des deux équipes | Déplace un projet (`{"org_id": "..."}`) ; sans `org_id`, dans une nouvelle équipe à son nom. Voir [travailler à plusieurs](59-travailler-a-plusieurs.md) |
| `GET /v1/orgs/{org}/projects?limit=&after=` | lecteur | Projets de l'équipe, paginés |
| `POST /v1/orgs/{org}/projects` | éditeur | Crée un projet (`{"name": "..."}`) |
| `GET /v1/projects/{id}` | lecteur | Un projet |
| `PATCH /v1/projects/{id}` | éditeur | Renomme |
| `DELETE /v1/projects/{id}` | propriétaire | Supprime le projet, son design et son historique |
| `GET /v1/projects/{id}/design` | lecteur | Design courant + révision (en-tête `ETag`). Avec `?known=4`, sans le document si la révision 4 est encore la dernière ([document 57](57-projet-a-jour.md)) |
| `PUT /v1/projects/{id}/design` | éditeur | Enregistre un design validé (voir plus bas) |
| `GET /v1/projects/{id}/design/versions?limit=&before=&named=` | lecteur | Historique (sans les documents) ; `named=true` : seulement les versions nommées |
| `GET /v1/projects/{id}/design/versions/{rev}` | lecteur | Une révision complète |
| `PATCH /v1/projects/{id}/design/versions/{rev}` | éditeur | Étape 8 : nomme une version (`{"label": "..."}`), ou retire son nom (`null`) |
| `GET`, `POST /v1/projects/{id}/variants`, `GET`, `DELETE /v1/projects/{id}/variants/{variante}` | lecteur / éditeur / lecteur / éditeur | Étape 8 : variantes d'un écran, voir [l'historique](24-historique-et-variantes.md#api) |
| `GET`, `PUT`, `DELETE /v1/projects/{id}/project-profile` | lecteur / éditeur / éditeur | Étape 6 : profil du vrai projet (thème et composants), voir [l'import](22-import-projet.md#api) |
| `GET /v1/projects/{id}/captures`, `GET`, `DELETE /v1/projects/{id}/captures/{écran}/{thème}` | lecteur / lecteur / éditeur | Étape 7 : captures de l'écran réel, voir [la comparaison](23-comparer-ecran-reel.md#api) |
| `POST /v1/captures` | lien d'envoi `wmu_...` | Étape 7 : envoi d'une capture PNG, une seule fois par lien |
| `POST /v1/validate` | compte | Valide un design sans l'enregistrer (rapport du validateur) |
| `POST /v1/projects/{id}/ai/jobs`, `GET /v1/ai/jobs/{id}`, `GET /v1/ai/usage` | éditeur / auteur / compte | Étape 4 : demandes à l'IA, voir [l'IA](20-ia.md#lapi) |
| `GET`, `DELETE /v1/me/style`, `PUT`, `DELETE /v1/me/style/decisions/{id}`, `DELETE /v1/me/style/preferences/{famille}/{trait}` | compte | Étape 15 : sa mémoire du style, voir [la mémoire du style](35-memoire-du-style.md#api) |
| `GET`, `POST`, `DELETE /v1/me/github`, `POST /v1/me/github/start`, `POST /v1/me/github/token` | compte (sauf `GET` : connexion dans l'éditeur, pas un jeton `wm_`) | Lien permanent avec GitHub, voir [GitHub](48-github.md#relier-github-une-fois) |
| `POST /v1/projects/{id}/phone-preview`, `GET`, `PUT`, `DELETE /v1/projects/{id}/phone-preview/{aperçu}` | éditeur (`DELETE` : lecteur, pour son propre lien) | Étape 11 : aperçu sur téléphone, voir [l'aperçu](27-apercu-telephone.md) |
| `GET /v1/phone-preview` | lien d'aperçu `wmp_...` | Étape 11 : ce que lit le téléphone |
| `PUT /v1/projects/{id}/phone-preview/{aperçu}/requests`, `PUT .../requests/{demande}` | éditeur, pour son propre lien | Étape 18 : accepter les demandes du téléphone, en prendre une et dire comment elle a fini, voir [la dictée](38-dictee-vocale.md) |
| `POST /v1/phone-preview/requests` | lien d'aperçu `wmp_...`, si l'éditeur l'accepte | Étape 18 : déposer une demande |
| `GET /v1/phone-preview/photos/{nom}` | lien d'aperçu `wmp_...` | Une photo du design montré, et aucune autre, voir [les photos](56-photos.md) |
| `GET /v1/projects/{id}/photos`, `GET /v1/projects/{id}/photos/{nom}` | lecteur | La liste des photos du projet, puis une photo |
| `PUT`, `DELETE /v1/projects/{id}/photos/{nom}` | éditeur | Enregistrer une photo (le corps est l'image, 1 Mio au plus), la retirer |
| `GET`, `PUT`, `DELETE /v1/projects/{id}/sample-data` | lecteur / éditeur / éditeur | Étape 19 : exemples de données du projet, voir [les données réelles](39-donnees-reelles.md) |
| `GET`, `PUT /v1/projects/{id}/code` | lecteur / éditeur | Code écrit à la main, voir [modifier le code](43-modifier-le-code.md#sur-le-serveur) |
| `GET /v1/projects/{id}/contract`, `GET`, `PUT`, `PATCH`, `DELETE .../contract/{écran}/{thème}`, `GET /v1/contract/{fichier}` | lecteur / éditeur pour écrire / lien `wmc_...` | Étape 20 : écrans validés, voir [le contrat de design](40-contrat-de-design.md) |
| `GET`, `PUT`, `DELETE /v1/orgs/{id}/targets[/{techno}]` | lecteur / propriétaire / propriétaire | Étape 21 : guides de techno d'une équipe, voir [le catalogue](42-catalogue-de-technos.md) |
| `POST /mcp` | lecteur | Serveur MCP pour Claude Code, lecture seule sauf l'envoi du profil de projet, des exemples de données et des captures (étapes 3, 6, 7 et 19, voir [le serveur MCP](18-serveur-mcp.md)) |
| `GET /.well-known/oauth-protected-resource[/mcp]` | aucun | Où demander un jeton pour le serveur MCP (RFC 9728) ; 404 sans `PUBLIC_URL` |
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
| 403 | `mcp_only` | Jeton donné à une application par OAuth : il ne sert qu'au serveur MCP |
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
| 429 | `rate_limited` | Trop de requêtes ; en-tête `Retry-After` (le même pour toutes les copies du serveur quand Redis est branché) |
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
- Chaque révision est gardée dans `design_versions`. Seules les 100 dernières sont gardées (réglable), plus celles qui ont un nom (étape 8, 50 au plus), pour que la base ne grossisse pas sans fin.
- Le corps est le document `.wordmobile.json` lui-même. Il est validé **avant** d'ouvrir la transaction, sur un fil dédié pour ne pas ralentir les autres requêtes.

## Comptes et connexion (F3)

WordMobile ne stocke **aucun mot de passe**. La personne se connecte chez un fournisseur d'identité OpenID Connect (mot de passe, passkey, double authentification), qui lui remet un jeton signé. Le serveur vérifie ce jeton à chaque requête. Il accepte n'importe quel fournisseur standard ; **Supabase Auth** est le fournisseur choisi (décision du 12 décembre 2026), puisque la base est déjà chez Supabase (passkeys en bêta, double authentification, offre gratuite). Le choix se fait par les réglages `OIDC_*`, sans changer le code.

```mermaid
sequenceDiagram
    participant P as Personne (éditeur)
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
- **Déconnecter partout** : `POST /v1/me/logout-all` refuse tous les jetons OIDC émis avant. « Se déconnecter » dans l'éditeur ferme aussi la session chez le fournisseur (✅ étape 2).
- **Jetons d'API `wm_...`** : inchangés. Une personne connectée par OIDC peut en créer pour Claude Code et ses scripts.

### Brancher Supabase Auth (au déploiement, voir [mise en ligne](16-mise-en-ligne.md))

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
4. **Quelques fonctions contrôlées** (`SECURITY DEFINER`, chemin de recherche figé, appelables seulement par `wordmobile_app`) pour ce qui se passe avant de savoir qui appelle : retrouver un jeton, première connexion, voir et accepter une invitation, créer une équipe, déplacer un projet.
5. **Supabase** : la migration retire aussi les droits que Supabase donne par défaut à ses rôles `anon` et `authenticated` sur le schéma public, et les règles ne s'appliquent qu'à `wordmobile_app` : l'API REST automatique de Supabase ne voit rien.

## Sécurité de base (F4)

### Limites de débit partagées (Redis)

Chaque requête compte deux fois : une fois pour l'**adresse IP** (avant tout le reste), une fois pour le **compte** (après l'authentification). Au-delà, le serveur répond 429 avec `Retry-After`.

- **Avec Redis** (`REDIS_URL`) : les compteurs sont dans Redis, donc **communs à toutes les copies** du serveur. Le calcul (algorithme GCRA : un débit moyen plus une rafale) est fait par un petit script dans Redis, en une seule opération, avec l'horloge de Redis. Deux copies ne peuvent donc pas laisser passer chacune leur rafale, même avec des requêtes simultanées.
- **Sans Redis, ou si Redis tombe** : chaque copie garde ses compteurs en mémoire. Le service continue de répondre et reste protégé ; un avertissement apparaît dans les journaux (au plus un toutes les 30 s), et `/ready` affiche `redis_unavailable`. Une demande à Redis attend 250 ms au plus. Le serveur se reconnecte seul.
- **IPv6** : les adresses sont comptées par bloc `/64`. Un client reçoit souvent tout un bloc et pourrait sinon changer d'adresse à chaque requête pour échapper à la limite.

```mermaid
flowchart LR
    R["Requête"] --> Q{"Redis répond<br/>en 250 ms ?"}
    Q -->|oui| SH["Compteur commun<br/>à toutes les copies"]
    Q -->|"non ou absent"| MEM["Compteur en mémoire<br/>de cette copie"]
    SH --> D{"Sous la limite ?"}
    MEM --> D
    D -->|oui| OK["Suite du traitement"]
    D -->|non| L["429 + Retry-After"]
```

Hébergement : Render propose un service compatible Redis (« Key Value ») ; il est décrit dans `render.yaml` (F5). Les compteurs ne durent que quelques secondes : Redis n'a pas besoin de sauvegarde.

### Journal d'audit

Les actions sensibles laissent une trace dans la table `audit_log` :

| Action | Quand |
| --- | --- |
| `account.created` | Première connexion OIDC, ou compte créé en ligne de commande (`via: system`) |
| `token.created`, `token.revoked` | Jeton d'API créé ou révoqué |
| `session.revoked_all` | « Déconnecter partout » |
| `org.created`, `org.renamed`, `org.deleted` | Équipe créée, renommée (ancien et nouveau nom), supprimée |
| `member.role_changed`, `member.removed`, `member.left` | Rôle changé (ancien et nouveau), membre retiré, départ volontaire |
| `invitation.created`, `invitation.revoked`, `invitation.accepted` | Cycle de vie d'une invitation |
| `project.created`, `project.renamed`, `project.deleted` | Projets |
| `project.moved` | Projet changé d'équipe : une ligne dans chaque journal (`way` : `out` ou `in`), sans nommer l'autre équipe |
| `project_code.saved` | Code écrit à la main enregistré : révision et nombre de fichiers, jamais le code |
| `project_photo.saved`, `project_photo.deleted` | Photo enregistrée ou retirée : son nom et son poids |

Les enregistrements de design ne sont pas dans le journal : ils ont déjà leur propre historique (révisions, auteur, date).

Chaque entrée garde : la date, **qui** (personne), **comment** (jeton d'API cité par son identifiant, ou connexion OIDC), **quoi** (action et cible), l'**équipe**, l'**adresse IP** et l'**identifiant de requête** (`x-request-id`, pour retrouver la requête dans les journaux du serveur), et quelques détails utiles. **Jamais** de jeton, de lien d'invitation ni d'adresse e-mail (une invitation note seulement si elle est réservée à une adresse).

Ce qui rend le journal fiable :

- **Même transaction que l'action.** Si l'action échoue, l'entrée disparaît ; si elle réussit, l'entrée existe forcément.
- **En ajout seul.** L'API n'a aucun droit d'écriture directe sur la table. Un déclencheur refuse toute modification, suppression ou vidage, **même au propriétaire des tables**.
- **Impossible à falsifier depuis l'API.** L'écriture passe par la fonction `wm_audit`, qui prend l'auteur dans la transaction : on ne peut écrire ni au nom d'un autre, ni dans le journal d'une équipe dont on n'est pas membre, ni en citant le jeton d'un autre, ni en se faisant passer pour le système.
- **Lecture filtrée par la base.** Les propriétaires lisent le journal de leur équipe ; chacun lit ses actions personnelles. Les règles par ligne l'imposent aussi.
- **Survit à l'équipe.** Pas de lien fort vers les équipes ni les personnes : supprimer une équipe ne supprime pas sa trace.
- L'identifiant de requête envoyé par un client n'est recopié que s'il est fait de lettres, de chiffres et de tirets (64 caractères au plus).

Données personnelles : le journal garde des adresses IP. Une durée de conservation (par exemple 1 an) et la purge correspondante seront fixées avec le registre RGPD, avant l'ouverture au public. La purge se fera par l'administrateur, en désactivant le déclencheur le temps de l'opération.

### Secrets

- Aucun secret dans le dépôt : `.env` et les fichiers de clés sont ignorés par git ; `crates/server/.env.example` ne contient que des valeurs locales sans danger.
- Secrets lus dans l'environnement **ou dans un fichier** (`*_FILE`), comme le proposent Render, Docker et Kubernetes.
- Secrets jamais écrits dans les journaux, ni dans l'affichage des réglages (`<secret>` à la place).
- À activer sur GitHub (gratuit pour un dépôt public) : *Settings → Code security → Secret scanning* et *Push protection*, qui bloquent un envoi contenant une clé connue. La CI avec audits de sécurité (`cargo-deny`, CodeQL, Dependabot) existe depuis F5 : voir [mise en ligne](16-mise-en-ligne.md#les-audits-de-sécurité-automatiques).

### En-têtes de sécurité

En plus de ceux de F2 (`nosniff`, `Content-Security-Policy: default-src 'none'`, `X-Frame-Options: DENY`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`), chaque réponse porte maintenant :

| En-tête | Effet |
| --- | --- |
| `Strict-Transport-Security: max-age=63072000; includeSubDomains` | Le navigateur n'utilise plus que HTTPS pendant deux ans (sans effet en HTTP local) |
| `Permissions-Policy` | Caméra, micro, position, paiement, USB désactivés |
| `Cross-Origin-Opener-Policy: same-origin` | Une autre page ne garde pas de lien vers cette fenêtre |
| `Cross-Origin-Resource-Policy: same-origin` | Une autre page ne peut pas embarquer ces réponses |
| `X-Permitted-Cross-Domain-Policies: none` | Aucun ancien lecteur (Flash, PDF) ne lit ces réponses |

### CORS : quels sites peuvent appeler l'API (étape 2)

Un navigateur n'autorise une page à appeler l'API que si le serveur le permet. Seules les adresses listées dans `CORS_ALLOWED_ORIGINS` (l'éditeur) le sont :

```bash
CORS_ALLOWED_ORIGINS=https://editeur.exemple.app,http://localhost:5173
```

- Origines **exactes**, séparées par des virgules, 20 au plus : `https://hôte` ou `https://hôte:port`, sans chemin. `http://` n'est accepté que pour `localhost`, `127.0.0.1` et une adresse IP privée ([téléphone en Wi-Fi](27-apercu-telephone.md#essayer-sur-son-réseau-wi-fi)). `*` et toute valeur mal formée **empêchent le démarrage**.
- Vide (par défaut) : aucun site ; seuls les clients hors navigateur (scripts, Claude Code) appellent l'API.
- **Aucun cookie** (`Access-Control-Allow-Credentials` absent) : l'éditeur envoie son jeton dans `Authorization`.
- En-têtes permis : `Authorization`, `Content-Type`, `If-Match`. En-têtes lisibles par l'éditeur : `ETag`, `Retry-After`, `X-Request-Id`.
- La couche CORS enveloppe la limite de débit : un refus 429 reste lisible par l'éditeur. Les requêtes de contrôle (`OPTIONS`) sont répondues sans toucher la base, et gardées 10 minutes en cache par le navigateur.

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
    PROJECTS ||--o{ SCREEN_VARIANTS : "variantes"

    ORGANIZATIONS ||--o{ INVITATIONS : "invite"
    ORGANIZATIONS ||..o{ AUDIT_LOG : "trace (sans lien fort)"

    USERS { uuid id text display_name text idp_issuer text idp_subject text email timestamptz disabled_at }
    ORGANIZATIONS { uuid id text name }
    MEMBERSHIPS { uuid org_id uuid user_id text role }
    API_TOKENS { uuid id bytea token_hash text prefix timestamptz expires_at timestamptz revoked_at }
    PROJECTS { uuid id uuid org_id text name }
    DESIGNS { uuid id uuid project_id jsonb document bigint revision }
    DESIGN_VERSIONS { uuid design_id bigint revision jsonb document text label }
    SCREEN_VARIANTS { uuid id uuid project_id text screen_id text name jsonb document }
    INVITATIONS { uuid id uuid org_id text role text email bytea token_hash timestamptz expires_at timestamptz accepted_at }
    AUDIT_LOG { bigint id timestamptz at uuid actor_id uuid org_id text action uuid target_id text via inet ip jsonb details }
```

Ce sont les tables du [modèle de données produit](11-architecture-produit.md#modèle-de-données-postgresql) utiles dès maintenant. Les tâches IA (`0005`), le profil de projet (`0006`), les captures (`0007`) et les variantes (`0008`) ont leurs propres documents. Les notes (étape 9) n'ont pas de table : elles sont dans le design. Les autres (propositions, accès MCP) viendront avec leurs étapes. Le journal d'audit (migration `0003`) n'a volontairement pas de lien fort vers les équipes : il survit à leur suppression.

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
| Débit | Limite par IP (IPv6 par bloc `/64`) **et** par compte (algorithme GCRA), réponse 429 avec `Retry-After` ; compteurs **partagés dans Redis** entre les copies, en mémoire si Redis manque (✅ F4) |
| Traçabilité | Journal d'audit en ajout seul, écrit dans la transaction de l'action, impossible à falsifier depuis l'API (✅ F4) |
| Secrets | Jamais dans le dépôt ni dans les journaux ; lisibles depuis un fichier (`*_FILE`) (✅ F4) |
| Charge | Délai de 15 s par requête ; validation hors du fil principal ; quotas par équipe ; base saturée → 503 au lieu de bloquer |
| Réponses | `nosniff`, `Content-Security-Policy: default-src 'none'`, `X-Frame-Options: DENY`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, et depuis F4 `Strict-Transport-Security`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` ; identifiant `x-request-id` pour suivre une requête dans les journaux |
| Erreurs | Jamais de détail interne (SQL, pile) dans une réponse ; une panique répond 500 sans tuer le serveur |
| Arrêt | Arrêt propre sur SIGTERM : les requêtes en cours se terminent avant le redéploiement |

**Limites connues**, traitées dans les fondations suivantes :

- Si Redis tombe, les compteurs repassent en mémoire, donc propres à chaque copie le temps de la panne (choix voulu : le service reste ouvert). Une bordure CDN/WAF pourra ajouter sa propre limite (🔜, quand le trafic le justifiera).
- Le fournisseur d'identité n'est pas encore branché sur un vrai service : il le sera à la mise en ligne (étapes dans [mise en ligne](16-mise-en-ligne.md)). Les tests utilisent un faux fournisseur avec des clés générées à chaque test.
- Le serveur n'envoie pas d'e-mail d'invitation (le propriétaire transmet le lien).
- Une personne avec un accès direct à la base en tant que propriétaire des tables (migrations, console Supabase) n'est pas limitée par les règles par ligne : c'est voulu pour l'administration ; ces accès restent hors de l'API.
- HTTPS fourni par Render à la mise en ligne. Les actions du journal d'audit sont comptées (`wordmobile.audit.events`) pour des alertes dans Grafana ([mise en ligne](16-mise-en-ligne.md#5-surveillance-facultatif-gratuit)).
- La durée de conservation du journal d'audit n'est pas encore fixée (à décider avec le registre RGPD, avant l'ouverture au public).
- CORS : seulement les adresses de `CORS_ALLOWED_ORIGINS`, jamais de cookies (voir [plus haut](#cors--quels-sites-peuvent-appeler-lapi-étape-2)).
- Sur Supabase, utiliser le **pooler en mode session** (port 5432) : le serveur refuse le mode transaction (port 6543), qui perdrait le rôle restreint fixé sur chaque connexion. Voir [mise en ligne](16-mise-en-ligne.md#1-supabase-base-et-connexion-des-personnes).

## Comment c'est testé

`cargo test -p wordmobile-server` lance **83 tests d'intégration** contre un vrai PostgreSQL (et Redis pour 3 d'entre eux), plus 15 tests unitaires. Chaque test crée sa propre base, neuve et migrée, puis la détruit, et utilise son propre préfixe de clés Redis : ils tournent en parallèle sans se gêner. L'API y tourne avec le rôle restreint `wordmobile_app`, comme en production.

Les tests Redis lisent `REDIS_URL`. Sans elle, ils sont sautés en local (avec un message) ; en CI, `WM_REQUIRE_REDIS=1` les fait échouer si Redis manque, pour qu'ils ne soient jamais sautés sans qu'on le voie.

- `tests/api.rs` (28) : l'API de F2 ;
- `tests/accounts.rs` (21) : connexion OIDC, invitations, membres, équipes ;
- `tests/rls.rs` (7) : la base **seule**, sans le code des routes, refuse l'accès d'une équipe à l'autre ;
- `tests/security.rs` (15) : journal d'audit, limites partagées dans Redis, en-têtes (F4) ;
- `tests/deploy.rs` (3) : contrôles au démarrage (F5) ;
- `tests/cors.rs` (6) : règles CORS pour l'éditeur (étape 2) ;
- `tests/mcp.rs` (6) : le serveur MCP (étape 3, détail dans [le serveur MCP](18-serveur-mcp.md#tests)) ;
- `tests/captures.rs` (6) : captures de l'écran réel (étape 7, détail dans [la comparaison](23-comparer-ecran-reel.md#tests)).
- `tests/history.rs` (6) : versions nommées et variantes (étape 8, détail dans [l'historique](24-historique-et-variantes.md#tests)).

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
| Journal d'audit | Chaque action sensible laisse la bonne entrée (auteur, cible, détails, jeton, id de requête, IP derrière le proxy) ; jamais d'e-mail ni de secret ; une action refusée (dernier propriétaire, 404) ne laisse rien ; lecture réservée aux propriétaires (éditeur 403, étranger 404) ; journal personnel séparé ; pagination et filtres ; le journal survit à l'équipe ; première connexion OIDC tracée une seule fois ; id de requête piégé ignoré |
| Journal inviolable | Modifier, effacer ou vider refusés même au propriétaire des tables ; écriture directe refusée à l'API ; `wm_audit` refuse l'équipe d'un autre, le jeton d'un autre, l'origine « système », l'absence de personne ; l'auteur est toujours la personne de la transaction ; un autre ne lit rien, même sans condition `WHERE` |
| Débit partagé (Redis) | Deux copies du serveur partagent le même compteur par IP et par compte ; 40 requêtes simultanées sur deux copies ne dépassent jamais la rafale ; `Retry-After` correct ; un compte n'est pas pénalisé par un autre ; Redis en panne → le service répond et la limite tient en mémoire ; `/ready` dit où sont les compteurs ; IPv6 compté par bloc `/64` |
| Secrets et en-têtes | Secret lu dans la variable ou dans un fichier, les deux refusés ensemble, fichier illisible refusé ; ni la base ni Redis n'apparaissent dans l'affichage des réglages ; nouveaux en-têtes sur toutes les réponses, y compris les erreurs |
| Base seule (RLS) | Connexion de l'API ni super-utilisateur ni `BYPASSRLS` ; toutes les tables sous règles ; sans personne, rien n'est visible ; chacun ne lit que son équipe, même en visant les identifiants de l'autre ; écritures chez l'autre : 0 ligne ou refus ; rôles appliqués par la base ; colonnes protégées (équipe d'un projet, identité) ; le réglage ne fuit pas d'une transaction à l'autre ; fonctions sensibles fermées au public et à chemin figé |

La CI (`.github/workflows/ci.yml`, job « Serveur Rust + PostgreSQL + Redis ») lance ces tests avec un PostgreSQL 16 et un Redis 7 à chaque push et PR. `cargo fmt` et `cargo clippy -D warnings` couvrent aussi le serveur.

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `src/main.rs` | Commandes `serve`, `migrate`, `create-user` ; arrêt propre |
| `src/app.rs` | Routes et protections communes (taille, délai, en-têtes, id de requête, panique) |
| `src/config.rs` | Réglages lus dans l'environnement |
| `src/db.rs` | Connexions (application avec `wordmobile_app`, administration), migrations, transaction « au nom de » |
| `src/auth.rs` | Authentification : jetons d'API (génération, empreinte) et jetons OIDC ; jetons d'application OAuth limités au serveur MCP |
| `src/oidc.rs` | Vérification des jetons du fournisseur d'identité, cache des clés |
| `src/ratelimit.rs` | Limites de débit par IP et par compte : Redis (script GCRA) ou mémoire |
| `src/audit.rs` | Écriture du journal d'audit, dans la transaction de l'action |
| `src/error.rs` | Forme unique des erreurs ; erreurs SQL jamais exposées |
| `src/extract.rs` | Lecture des entrées avec erreurs JSON propres ; nettoyage des noms |
| `src/validation.rs` | Appel du validateur F1 hors du fil principal |
| `src/routes/` | Une ressource par fichier ; `access.rs` porte la règle des droits |
| `src/mcp/` | Serveur MCP (étape 3) : transport, outils, brief (voir [le serveur MCP](18-serveur-mcp.md#organisation-du-code)) |
| `src/ai/`, `src/routes/ai.rs`, `migrations/0005_ai_jobs.sql` | IA (étape 4) : appel à Claude, consignes et vérifications, workers, file `ai_jobs` (voir [l'IA](20-ia.md)) |
| `src/screen_capture.rs`, `src/png.rs`, `src/routes/captures.rs`, `migrations/0007_screen_captures.sql` | Captures de l'écran réel (étape 7, voir [la comparaison](23-comparer-ecran-reel.md)) |
| `src/routes/phone_previews.rs`, `migrations/0009_phone_previews.sql`, `migrations/0014_phone_requests.sql` | Aperçu sur téléphone (étape 11, voir [l'aperçu](27-apercu-telephone.md)) et demandes dictées (étape 18, voir [la dictée](38-dictee-vocale.md)) |
| `src/sample_data.rs`, `src/routes/sample_data.rs`, `migrations/0015_sample_data.sql` | Exemples de données (étape 19, voir [les données réelles](39-donnees-reelles.md)) |
| `src/contract.rs`, `src/routes/contract.rs`, `contract/`, `migrations/0016_screen_contracts.sql` | Contrat de design (étape 20, voir [le contrat de design](40-contrat-de-design.md)) |
| `src/team_targets.rs`, `src/routes/team_targets.rs`, `migrations/0017_team_targets.sql` | Guides de techno d'une équipe (étape 21, voir [le catalogue](42-catalogue-de-technos.md)) |
| `src/routes/project_code.rs`, `migrations/0018_project_code.sql` | Code écrit à la main (voir [modifier le code](43-modifier-le-code.md)) |
| `src/routes/photos.rs`, `src/jpeg.rs`, `migrations/0020_project_photos.sql` | Photos du projet (voir [ses propres photos](56-photos.md)) |
| `src/style_memory.rs`, `src/routes/style_memory.rs`, `migrations/0011_style_memory.sql` | Mémoire du style (étape 15, voir [le document 35](35-memoire-du-style.md)) |
| `src/routes/variants.rs`, `migrations/0008_history_variants.sql` | Versions nommées et variantes (étape 8, voir [l'historique](24-historique-et-variantes.md)) |
| `migrations/` | Schéma SQL versionné ; `0002` : comptes, invitations, règles par ligne ; `0003` : journal d'audit |
