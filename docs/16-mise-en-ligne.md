# 16. Mise en ligne, surveillance et sauvegardes (fondation F5)

> **État : ✅ Prêt dans le dépôt, 🔜 à brancher.** Tout ce qui se décrit en fichiers est fait et testé par la CI : image Docker, blueprint Render, contrôles de sécurité au démarrage, observabilité, sauvegardes chiffrées avec restauration vérifiée, audits de sécurité. Ce qui reste demande les comptes du propriétaire (Supabase, Render, GitHub) : ce sont les étapes cochables plus bas. **Rien n'est en ligne tant qu'elles ne sont pas faites.**

## Vue d'ensemble

```mermaid
flowchart LR
    U["Navigateur, Claude Code"] -->|"HTTPS"| R["Render<br/>(TLS, proxy)"]
    subgraph RENDER["Render, Francfort"]
        R --> API["wordmobile-api<br/>image Docker ✅"]
        API --> KV[("Key Value<br/>limites de débit")]
    end
    subgraph SUPA["Supabase, Francfort"]
        AUTH["Supabase Auth<br/>(connexion, passkeys)"]
        POOL["Pooler<br/>mode session :5432"] --> PG[("PostgreSQL<br/>sécurité par ligne")]
    end
    API -->|"TLS"| POOL
    API -->|"clés publiques"| AUTH
    GH["GitHub Actions"] -->|"chaque nuit"| BK["Sauvegarde chiffrée<br/>+ restauration testée ✅"]
    BK --> POOL
    API -.->|"OTLP (facultatif)"| OBS["Grafana Cloud<br/>traces, métriques"]
```

| Pièce | Fichier | État |
| --- | --- | --- |
| Image du serveur | `Dockerfile`, `.dockerignore` | ✅ 48 Mo, sans shell, utilisateur sans droits ; construite et démarrée par la CI |
| Description Render | `render.yaml` | ✅ Service web + Key Value, région Francfort, offre gratuite |
| Contrôles au démarrage | `crates/server/src/db.rs`, migration `0004` | ✅ Voir plus bas |
| Journaux, traces, métriques | `crates/server/src/telemetry.rs` | ✅ Journaux toujours ; OpenTelemetry si configuré |
| Sauvegardes | `scripts/backup.sh`, `scripts/restore-check.sh`, `.github/workflows/backup.yml` | ✅ Testées par la CI ; 🔜 à activer (un secret, partie 4) |
| Audits de sécurité | `deny.toml`, `.github/workflows/codeql.yml`, `.github/dependabot.yml` | ✅ À chaque PR |

## Mise en ligne, pas à pas

Compter environ une heure la première fois. Tout se fait dans les tableaux de bord, sans installer d'outil.

### 1. Supabase (base et connexion des personnes)

- [ ] Créer un projet, **région Francfort** (`eu-central-1`), avec un mot de passe de base long et aléatoire, gardé dans un gestionnaire de mots de passe.
- [ ] **Fermer l'API REST automatique** : *Integrations → Data API → Overview*, désactiver **Enable Data API**. WordMobile ne s'en sert pas : tout passe par le serveur Rust. Le serveur referme de toute façon les droits de cette API au démarrage (voir plus bas), mais la couper supprime la porte elle-même ([Supabase, Data API](https://supabase.com/docs/guides/database/data-api)).
- [ ] **Forcer le chiffrement** : *Database → Settings → SSL Configuration*, activer **Enforce SSL on incoming connections** ([Supabase, SSL](https://supabase.com/docs/guides/platform/ssl-enforcement)).
- [ ] **Clés de signature asymétriques** pour les jetons de connexion : *Authentication → JWT Keys* (« JWT Signing Keys »), passer à ES256 ou RS256. L'ancien secret partagé HS256 est refusé par le serveur ([Supabase, JWT Signing Keys](https://supabase.com/docs/guides/auth/signing-keys)).
- [ ] Copier la **chaîne de connexion du pooler en mode session** : *Connect → Session pooler*. Elle ressemble à `postgresql://postgres.<ref>:<mot de passe>@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`.

Pourquoi le **mode session** : Render n'a pas d'IPv6 en sortie, et la connexion directe de Supabase n'existe qu'en IPv6 sur l'offre gratuite ; il faut donc le pooler ([Render, Supabase](https://render.com/articles/how-to-connect-a-render-service-to-supabase-postgres)). Le **mode transaction** (port 6543) est exclu : le serveur fixe un rôle restreint sur chaque connexion (`SET ROLE`), qui serait perdu ou, pire, appliqué à un autre client. **Le serveur refuse de démarrer** avec une adresse en port 6543 ou `pgbouncer=true`.

### 2. Render (le serveur)

- [ ] *New → Blueprint*, choisir le dépôt `Hadiissa1/WordMobile`. Render lit `render.yaml` et propose deux services : `wordmobile-api` et `wordmobile-limits`.
- [ ] Renseigner les valeurs demandées (une seule fois) :
  - `DATABASE_URL` : la chaîne du pooler en mode session, telle que Supabase la montre, avec `[YOUR-PASSWORD]` ;
  - `DATABASE_PASSWORD` : le mot de passe de la base, seul ;
  - `OIDC_ISSUER` : `https://<ref>.supabase.co/auth/v1`.

  Le serveur contient le certificat racine public de Supabase : il chiffre et vérifie la connexion sans autre réglage. Il prend son adresse publique chez Render (`PUBLIC_URL` ne sert qu'avec un nom de domaine à soi). Le reste (`CORS_ALLOWED_ORIGINS`, IA, traces) s'ajoute ensuite dans *Environment*.
- [ ] Vérifier : `https://<service>.onrender.com/ready` répond `{"status":"ready","rate_limits":"redis"}`.

Si `/ready` échoue avec une erreur de certificat dans les journaux Render, ajouter `?sslmode=require` à la fin de `DATABASE_URL` : la connexion reste chiffrée, mais le certificat n'est plus vérifié. C'est un pis-aller à signaler.

Déploiements : `autoDeployTrigger: checksPass` fait que Render ne déploie un commit de `main` que **si la CI est verte**. Le service gratuit s'endort après 15 minutes sans trafic et met environ une minute à se réveiller ([Render, offre gratuite](https://render.com/docs/free)).

### 2 bis. L'éditeur (Vercel ou Cloudflare)

L'éditeur est un site de fichiers. `scripts/build-editor.sh` le construit, et installe Rust chez l'hébergeur s'il manque. Il refuse de construire si un réglage manque ou si une clé secrète est donnée à la place de la clé publique.

Ces trois adresses sont publiques et écrites dans `scripts/editor-online.env`. Pour un autre serveur ou un autre projet Supabase, les changer là, ou les donner chez l'hébergeur, qui passe en premier :

| Réglage | Valeur |
| --- | --- |
| `VITE_API_URL` | `https://<service>.onrender.com` (partie 2) |
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | *Supabase → Project Settings → API Keys* : la clé **publique** `sb_publishable_...` |

**Avec Vercel** (`vercel.json`) :

- [ ] *Add New → Project*, importer `Hadiissa1/WordMobile`, laisser **Root Directory** à la racine, puis **Deploy**. Seule la branche `main` est ensuite mise en ligne.

**Ou avec Cloudflare** (`wrangler.jsonc`) :

- [ ] *Workers & Pages → Create → Import a repository*, choisir `WordMobile`, garder le nom `wordmobile` (le même que dans le fichier), garder les réglages proposés (**Build command** `pnpm run build`, **Deploy command** `npx wrangler deploy`), puis déployer. Cloudflare construit l'éditeur lui-même.

Ensuite, avec l'adresse obtenue :

- [ ] Sur Render, `CORS_ALLOWED_ORIGINS` = `https://<éditeur>`, sans `/` à la fin.
- [ ] Sur Supabase, *Authentication → URL Configuration* : **Site URL** = `https://<éditeur>`, et `https://<éditeur>/**` dans **Redirect URLs**.
- [ ] **Connexion avec GitHub**. Sans elle, l'envoi d'e-mails inclus dans Supabase est limité à quelques messages par heure et aux membres de votre équipe Supabase ([limites](https://supabase.com/docs/guides/auth/rate-limits)). Sur GitHub, créer une *OAuth App* (*Settings → Developer settings*) avec **Redirect URI** (ou *Authorization callback URL*) = `https://<projet>.supabase.co/auth/v1/callback` ; copier son identifiant et son secret dans Supabase, *Authentication → Providers → GitHub*. Le secret ne va nulle part ailleurs. Le bouton apparaît seul : l'éditeur demande à Supabase quels fournisseurs sont activés (`VITE_SUPABASE_PROVIDERS` ne sert que si Supabase ne répond pas).
- [ ] **Connexion avec Google**, gratuite. Dans [Google Cloud](https://console.cloud.google.com/auth/clients), un projet, puis *Google Auth Platform* : public **External**, droits `openid`, e-mail et profil seulement, et un client **Web application** avec **Authorized JavaScript origin** = `https://<éditeur>` et **Authorized redirect URI** = `https://<projet>.supabase.co/auth/v1/callback`. Dans *Branding*, donner la page d'accueil (`https://<éditeur>/accueil`) et la page de confidentialité (`https://<éditeur>/confidentialite`, `src/ui/PrivacyPage.tsx`, adresse de contact `VITE_CONTACT_EMAIL` dans `scripts/editor-online.env`), puis passer l'application **In production** : en test, seules les adresses inscrites à la main peuvent entrer. Copier l'identifiant et le secret dans Supabase, *Authentication → Providers → Google* ([Supabase, Google](https://supabase.com/docs/guides/auth/social-login/auth-google)).
- [ ] **Connexion avec Apple** : demande un compte Apple Developer payant, le même que pour publier sur l'App Store. Le secret du client web est à refaire tous les six mois. À brancher au moment de la publication ([Supabase, Apple](https://supabase.com/docs/guides/auth/social-login/auth-apple)).
- [ ] **E-mail ouvert à tous** : donner à Supabase un service d'envoi (*Authentication → Emails → SMTP Settings*, [liste](https://supabase.com/docs/guides/auth/auth-smtp)). Ensuite seulement, les modèles d'e-mail deviennent modifiables sur l'offre gratuite : écrire le code `{{ .Token }}` dans *Magic link* **et** *Confirm sign up* (le premier e-mail d'une personne), puis mettre `VITE_SUPABASE_EMAIL=code` dans `scripts/editor-online.env`. Un code marche même si l'e-mail est lu dans une autre application ou sur un autre appareil ; un lien, non.
- [ ] Vérifier : ouvrir l'éditeur, **Se connecter**, puis enregistrer un design en ligne.

La construction est essayée sur une machine sans Rust ; pas encore chez Vercel ni chez Cloudflare.

### 3. Vérifier l'adresse des clients (limites par IP)

Render est un proxy : l'adresse du client arrive dans l'en-tête `X-Forwarded-For`. Le serveur prend la n-ième adresse **en partant de la droite** (`TRUST_PROXY_HOPS`, 1 par défaut), car tout ce qui est plus à gauche peut être inventé par le client. Render ne documente pas précisément le nombre d'adresses qu'il ajoute ; il faut donc le vérifier une fois :

- [ ] Mettre temporairement `RUST_LOG=info,wordmobile_server::ratelimit=debug`, faire une requête depuis son propre ordinateur, regarder dans les journaux quelle position de la liste porte sa propre adresse IP, puis régler `TRUST_PROXY_HOPS` en conséquence (1 si c'est la dernière, 2 si c'est l'avant-dernière) et remettre `RUST_LOG=info`.

### 4. Sauvegardes (chaque nuit, chiffrées, restauration testée)

L'offre gratuite de Supabase **ne fait aucune sauvegarde** (elles commencent avec l'offre Pro) ([Supabase, sauvegardes](https://supabase.com/docs/guides/platform/backups)). Le workflow `Sauvegarde` s'en charge.

```mermaid
sequenceDiagram
    participant GH as GitHub Actions (3 h 17 UTC)
    participant S as Supabase
    participant T as PostgreSQL vide (dans le job)
    GH->>S: pg_dump (schéma public + comptes auth)
    GH->>T: restauration complète
    GH->>GH: même nombre de lignes par table ?<br/>sécurité par ligne toujours active ?
    GH->>GH: chiffrement age (clé publique)
    Note over GH: artefact gardé 30 jours,<br/>illisible sans la clé privée
```

Un seul réglage est secret, et le propriétaire le colle lui-même :

- [ ] GitHub, *Settings → Secrets and variables → Actions → New repository secret* : `BACKUP_DATABASE_PASSWORD` = le mot de passe de la base, seul (le même que `DATABASE_PASSWORD` sur Render). Le changer aux deux endroits s'il change dans Supabase.
- [ ] *Actions → Sauvegarde → Run workflow* pour un premier essai ; il doit finir vert avec un artefact `sauvegarde-chiffree`.

Le reste est public et écrit dans `scripts/backup.env` : l'adresse de la base et la **clé publique** age, qui sert seulement à fermer les sauvegardes. La **clé privée**, qui les ouvre, est chez le propriétaire : `Documents/WordMobile sauvegardes/wordmobile-backup.key`, hors du dépôt et hors de GitHub. **Sans elle, les sauvegardes sont illisibles, pour tout le monde** : en garder une copie ailleurs (gestionnaire de mots de passe, clé USB). Pour une nouvelle clé : `age-keygen -o wordmobile-backup.key`, puis mettre la clé publique affichée (`age1...`) dans `scripts/backup.env` ; garder l'ancienne 30 jours.

**Si un réglage manque ou si la base ne répond pas, le workflow échoue** et GitHub envoie un e-mail. Avant le 1er janvier 2027, il se terminait en vert sans rien enregistrer.

Ce qui est vérifié à **chaque** sauvegarde : la restauration complète dans une base vide, le nombre exact de lignes de chaque table, la sécurité au niveau des lignes sur chaque table, l'historique des migrations. Une sauvegarde qui ne se restaure pas fait échouer le workflow, et GitHub envoie un e-mail.

Les comptes Supabase Auth (schéma `auth`) sont sauvegardés à part (`auth.dump`, données seules). Le fichier est relu en entier et le nombre de comptes comparé ; leur restauration n'est pas testée automatiquement, car ce schéma appartient à Supabase.

#### Restaurer après un incident

1. Télécharger l'artefact, puis `age -d -i wordmobile-backup.key wordmobile-....tar.age | tar -xf - -C sauvegarde/`.
2. Créer une base **vide** (nouveau projet Supabase ou PostgreSQL local), puis `TARGET_URL=postgres://... scripts/restore-check.sh sauvegarde/`. Le script refuse une base qui n'est pas vide.
3. Mettre la nouvelle adresse dans `DATABASE_URL` sur Render. Au démarrage, le serveur refait tous ses contrôles.

La CI répète ce scénario à chaque PR sur une base de test : sauvegarde, restauration, redémarrage du serveur sur la base restaurée **avec les mêmes jetons d'accès**, et détection d'une sauvegarde incomplète.

### 5. Surveillance (facultatif, gratuit)

Sans réglage, le serveur écrit déjà **une ligne de journal JSON par requête** (méthode, modèle de route, statut, durée, identifiant de requête), visible dans *Render → Logs*.

Pour les **traces et métriques**, créer un compte [Grafana Cloud](https://grafana.com/docs/grafana-cloud/send-data/otlp/send-data-otlp/) (offre gratuite), puis *Connections → OpenTelemetry* : Grafana donne `OTEL_EXPORTER_OTLP_ENDPOINT` et `OTEL_EXPORTER_OTLP_HEADERS`, à recopier sur Render. Au redémarrage, le journal affiche « export OpenTelemetry actif ».

| Mesure | Contenu |
| --- | --- |
| Trace `GET /v1/projects/{project_id}` | Une trace par requête, nommée d'après le **modèle** de route |
| `http.server.request.duration` | Histogramme des durées, par méthode, route et statut |
| `wordmobile.audit.events` | Nombre d'actions sensibles, par action (`token.created`, `org.deleted`...) |

Alertes conseillées dans Grafana : taux de réponses 5xx > 1 % sur 5 minutes ; durée p95 > 1 s ; pic de 401 (essais de jetons) ; pic de `org.deleted`, `member.removed` ou `token.revoked` ; aucune requête `/ready` réussie depuis 10 minutes (avec une sonde externe gratuite).

Jamais envoyé : jetons, corps de requête, contenu des designs, adresses e-mail, paramètres d'URL, identifiants dans les noms de route.

### 6. GitHub

- [ ] *Settings → Code security* : activer **Secret scanning**, **Push protection**, **Dependabot alerts** et **Dependabot security updates** (gratuit pour un dépôt public).
- [ ] *Settings → Rules* (ou *Branches*) pour `main` : exiger une PR et une CI verte (jobs Rust, serveur, image Docker, sauvegarde, audit des dépendances, CodeQL).

**Le lien permanent des clients avec GitHub** ([docs/48](48-github.md)). Sans cette partie, chacun colle un jeton à l'envoi.

- [ ] Ouvrir [la page de création, déjà remplie](https://github.com/settings/apps/new?name=WordMobile+Studio&description=Envoie+le+code+de+votre+application+dans+le+d%C3%A9p%C3%B4t+que+vous+choisissez%2C+par+une+pull+request.&url=https%3A%2F%2Fwordmobile.hidev-solutions-lib.workers.dev&callback_urls%5B%5D=https%3A%2F%2Fwordmobile.hidev-solutions-lib.workers.dev%2Fgithub&setup_url=https%3A%2F%2Fwordmobile.hidev-solutions-lib.workers.dev%2Fgithub&setup_on_update=true&public=true&webhook_active=false&contents=write&pull_requests=write). Laisser cochée l'expiration des jetons (*Expire user authorization tokens*), sinon le serveur refuse le lien. **Create GitHub App**.
- [ ] Sur Render, *Environment* : `GITHUB_APP_CLIENT_ID` = le *Client ID* affiché (pas l'*App ID*), `GITHUB_APP_SLUG` = la fin de l'adresse publique `github.com/apps/<slug>`. Ces deux valeurs sont publiques.
- [ ] Sur la page de l'application, onglet **Credentials** → **Client secrets** → **New secret**. Si GitHub propose une durée, prendre la plus longue et noter la date : un secret expiré coupe tous les liens. Le coller sur Render dans `GITHUB_APP_CLIENT_SECRET`. Il ne va nulle part ailleurs. Le lien s'ouvre au redémarrage. Changer ce secret plus tard défait tous les liens : chacun relie GitHub à nouveau.

### 7. Connexion de Claude Code (OAuth, étape 3)

Sans cette partie, Claude Code se branche déjà avec un jeton `wm_` (voir [le serveur MCP](18-serveur-mcp.md#1-avec-un-jeton-dapi-marche-dès-aujourdhui)). Elle permet la connexion sans jeton à copier : `/mcp` dans Claude Code ouvre le navigateur.

- [ ] L'éditeur doit être en ligne (son adresse est la page de consentement). Vercel et Cloudflare sont déjà réglés (partie 2 bis) ; un autre hébergeur doit servir `index.html` pour `/oauth/consent`, `/telephone`, `/langage`, `/github`, `/modeles`, `/catalogue` et `/scenario` (réécriture « SPA »).
- [ ] *Authentication → URL Configuration* : **Site URL** = l'adresse de l'éditeur ; dans **Redirect URLs**, ajouter `https://<éditeur>/**` (pour revenir sur la demande après la connexion par e-mail).
- [ ] *Authentication → OAuth Server* : activer le serveur OAuth 2.1, **Authorization Path** = `/oauth/consent`, et activer l'**inscription automatique des clients** (Dynamic Client Registration) : Claude Code s'inscrit seul ([Supabase, MCP](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication)).
- [ ] Sur Render : `OIDC_ISSUER` déjà réglé (partie 2) ; l'adresse publique est connue du serveur.
- [ ] Vérifier : `https://<service>.onrender.com/.well-known/oauth-protected-resource/mcp` donne `resource` et `authorization_servers` ; puis `claude mcp add --transport http wordmobile https://<service>.onrender.com/mcp`, `/mcp` dans Claude Code, se connecter, **Autoriser**.

Ce qu'une application connectée peut faire : **lire** les designs par `/mcp` et, si la personne est éditrice, envoyer le profil du projet et des captures de l'écran réel ; rien d'autre (elle reçoit 403 `mcp_only` sur l'API). La liste *Applications connectées* de l'éditeur permet de retirer un accès ; « déconnecter partout » coupe aussi les applications. Le jeton d'accès de Supabase vit 1 heure par défaut.

### 8. IA (étape 4)

Sans cette partie, tout marche sauf l'onglet IA de l'éditeur (le serveur répond `503 ai_disabled`). Détails : [l'IA](20-ia.md).

- [ ] Console Anthropic (console.anthropic.com) : une clé **dédiée** nommée `wordmobile`, une **limite de dépenses** mensuelle (*Settings → Limits*), et les anciennes clés inutilisées supprimées. Ne jamais coller la clé dans une discussion ni dans le dépôt.
- [ ] Sur Render : `ANTHROPIC_API_KEY` = cette clé (à ajouter dans *Environment*). Les quotas `AI_DAILY_LIMIT_PER_USER` (30) et `AI_DAILY_LIMIT_PER_ORG` (200) sont déjà dans `render.yaml` ; les baisser pour commencer prudemment.
- [ ] Facultatif : `AI_MODEL` (défaut `claude-opus-5-5`) et `AI_EFFORT` (défaut `medium`).
- [ ] Vérifier : dans l'éditeur en ligne, ouvrir un projet, onglet **✦ IA**, « Restyler l'écran » avec une courte demande ; la proposition arrive en une à deux minutes. Les journaux de Render montrent `demande IA terminée` avec les jetons consommés.

Offre gratuite de Render : le service s'endort après 15 minutes sans visite. Une demande en attente reprend au réveil (la file est dans PostgreSQL).

## Ce que le serveur vérifie au démarrage

Le serveur **refuse de démarrer** plutôt que de tourner mal protégé :

| Contrôle | Si ça échoue |
| --- | --- |
| `DATABASE_URL` n'est pas un pooler en mode transaction (port 6543, `pgbouncer=true`) | Arrêt, message clair |
| Migrations appliquées (avec le rôle propriétaire) | Arrêt |
| L'API REST de Supabase est refermée : `anon` et `authenticated` n'ont aucun droit sur les tables, fonctions et séquences du schéma public, y compris celles créées plus tard (droits par défaut) ; aucune fonction n'est exécutable par tout le monde | Les droits sont retirés, puis revérifiés |
| **Chaque** table de données a la sécurité au niveau des lignes | Arrêt, avec la liste des tables |
| Chaque connexion de l'API a bien pris le rôle restreint `wordmobile_app` | La connexion est refusée |
| Les profils de cible (React Native, Flutter) sont valides et complets (étape 3) | Arrêt |

Ces contrôles sont testés en simulant les rôles et les droits par défaut de Supabase (`crates/server/tests/deploy.rs`).

## Les audits de sécurité automatiques

| Outil | Quand | Ce qu'il fait |
| --- | --- | --- |
| **cargo-deny** (`deny.toml`) | Chaque PR | Failles connues (base RustSec), crates abandonnés, licences compatibles AGPL, sources (crates.io seulement) |
| **CodeQL** | Chaque PR + chaque lundi | Analyse du code Rust, TypeScript et des workflows |
| **Dependabot** | Chaque semaine | PR de mise à jour (Rust, npm, GitHub Actions, image Docker), testées par la CI avant fusion |

Quatre alertes RustSec sont **ignorées après analyse**, chacune avec sa raison dans `deny.toml` : trois concernent du code cryptographique qui n'est utilisé que pour **vérifier** des signatures publiques (le serveur ne détient aucune clé privée), la quatrième signale que `chrono` n'est plus maintenu (pas de faille, mais à remplacer quand `sqlx` le permettra).

## Limites des offres gratuites

| Limite | Effet | Quand passer au payant |
| --- | --- | --- |
| Render s'endort après 15 min sans trafic | Première requête ~1 min | Avant les premiers vrais utilisateurs |
| Supabase se met en pause après 7 jours peu actifs | Service indisponible jusqu'à réactivation manuelle | Idem |
| Supabase gratuit : pas de sauvegarde ni de restauration à un instant donné | Couvert par le workflow `Sauvegarde` (perte possible : jusqu'à 24 h) | Pro pour des sauvegardes gérées |
| Key Value gratuit : 25 Mo, sans persistance | Sans effet (compteurs de quelques secondes) | — |
| Pooler partagé : nombre de connexions limité | `DB_MAX_CONNECTIONS=5` | Avec plusieurs copies du serveur |

Une seule copie du serveur tourne sur l'offre gratuite. Le serveur est déjà prêt pour plusieurs copies (sans état, limites partagées dans Redis).

## Reste à faire après F5

- Les étapes cochables ci-dessus (comptes du propriétaire).
- Pare-feu applicatif et CDN devant Render (Cloudflare, par exemple), quand le trafic le justifiera.
- Liste des composants (SBOM) publiée avec chaque image.
- Test de charge (k6) pour fixer les objectifs de disponibilité, avant l'ouverture publique.
