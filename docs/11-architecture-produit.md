# 11. Architecture produit : multi-utilisateurs et sécurité forte

> **Ce document remplace l'[architecture cible locale](10-architecture-cible.md) pour la version produit.** Décision du 11 décembre 2026 : WordMobile devient un **produit utilisé par beaucoup de personnes**, qui doit résister aux attaques, à la charge et aux pannes.
> Mise à jour du 12 décembre 2026 : WordMobile vise **tous les projets et toutes les technos** ; voir [Un outil universel](12-universel-cibles-et-adaptateurs.md) pour les profils de cible.
> Sauf mention ✅, tout ici est 🔜 **Prévu**. Existent : `packages/schema` (TypeScript), le validateur Rust (F1, [doc 14](14-validateur-rust.md)), le serveur Rust sur PostgreSQL (F2 à F4, [doc 15](15-serveur-api.md)) et tout ce qu'il faut pour le mettre en ligne (F5, [doc 16](16-mise-en-ligne.md)). Le serveur sera en **Rust** (choix confirmé par Hadi le 11 décembre 2026).

## En une phrase

Une application hébergée, avec un serveur en **Rust**, une base **PostgreSQL**, un éditeur web en **TypeScript/React**, une app bureau **Tauri**, et un serveur MCP **distant protégé par OAuth** que Claude Code utilise depuis la machine du développeur.

## Ce qui change par rapport à la version locale

| Sujet | Version locale (doc 10) | Version produit (ce document) |
| --- | --- | --- |
| Utilisateurs | Une personne, sa machine | Beaucoup de comptes, des équipes |
| Stockage | Fichiers dans `~/WordMobile/` | PostgreSQL + stockage d'objets (captures) |
| Serveur | Processus Node local | Services Rust hébergés, plusieurs copies |
| Connexion de Claude Code | MCP local (stdio) | MCP distant en HTTP avec OAuth (✅ étape 3, voir [le serveur MCP](18-serveur-mcp.md)) |
| Aperçu téléphone | Réseau Wi-Fi local | Lien sécurisé à durée courte |
| Clé API Claude | Celle du développeur | Celle de WordMobile, côté serveur, avec quotas par utilisateur |
| Comptes | Aucun | Connexion forte (passkeys, double authentification) |

Claude Code sait se connecter à un serveur MCP distant : `claude mcp add --transport http <nom> <url>`, avec authentification OAuth 2.0 lancée par `/mcp` ([documentation Claude Code](https://code.claude.com/docs/en/mcp)). Le développeur n'installe donc rien de plus qu'une ligne de configuration.

## La stack recommandée

Règle suivie : **le langage le plus sûr là où il y a du risque** (serveur, données, validation), **TypeScript là où il n'y a pas de meilleur choix** (l'interface dans le navigateur).

| Partie | Choix | Pourquoi | Alternative écartée et pourquoi |
| --- | --- | --- | --- |
| Serveur (API, MCP, temps réel) | **Rust**, avec Tokio et Axum (décidé) | Pas de failles mémoire possibles dans le code sûr (débordements, use-after-free) ; très rapide ; consomme peu, donc tient beaucoup d'utilisateurs par machine ; le compilateur refuse beaucoup d'erreurs avant la production | **Go** : plus simple et rapide à écrire, très solide aussi, mais moins de garanties à la compilation, et ne permet pas de partager le validateur avec le navigateur et l'app bureau. **Node/TypeScript** : écarté pour le serveur, car plus fragile sous forte charge et plus exposé aux dépendances npm |
| Validation du format | **Une bibliothèque Rust unique**, compilée aussi en **WebAssembly** pour le navigateur | Une seule implémentation des règles, au lieu de deux qui divergent | Garder Zod côté navigateur et réécrire les règles en Rust : deux codes à maintenir |
| Éditeur web | **TypeScript + React** | Le navigateur n'exécute que JavaScript ou WebAssembly ; TypeScript strict est le choix le plus sûr pour une interface riche | Interface en Rust (Leptos, Yew) : écosystème d'interface beaucoup plus petit |
| App bureau | **Tauri 2** (Rust + la même interface web) | Même langage que le serveur ; système de permissions fin ; mises à jour signées ; léger | Electron : embarque un navigateur entier, plus lourd, surface d'attaque plus large |
| Base de données | **PostgreSQL** | Fiable, transactions, **sécurité au niveau des lignes** pour isoler les équipes | Base NoSQL : moins de garanties de cohérence pour les comptes et les droits |
| Cache, limites, files | **Redis** (ou équivalent compatible) | Limitation de débit, sessions, file des tâches IA, diffusion temps réel | — |
| Captures et images | **Stockage d'objets compatible S3**, chiffré | Ne surcharge pas la base ; liens d'accès signés et temporaires. 🔜 En attendant, les captures de l'étape 7 sont dans PostgreSQL, bornées ([document 23](23-comparer-ecran-reel.md#sécurité)) | Images dans PostgreSQL : base énorme, sauvegardes lentes |
| Connexion des utilisateurs | **Fournisseur d'identité OpenID Connect** (géré ou auto-hébergé) | Ne jamais écrire sa propre gestion des mots de passe ; passkeys et double authentification fournies | Authentification maison : source classique de failles |
| Protection en bordure | **CDN + pare-feu applicatif (WAF) + anti-DDoS** | Absorbe les attaques avant qu'elles n'atteignent les serveurs | — |
| Observabilité | **OpenTelemetry** (traces, métriques, journaux) | Voir en temps réel ce qui ralentit ou casse ; standard ouvert | — |

**Hébergement décidé (12 décembre 2026) : Supabase pour PostgreSQL, Render pour le serveur Rust, avec les offres gratuites au départ.** **Fournisseur d'identité décidé (12 décembre 2026) : Supabase Auth**, branché par les réglages `OIDC_*` au déploiement (le serveur reste compatible avec tout fournisseur OpenID Connect, voir [docs/15](15-serveur-api.md#comptes-et-connexion-f3)). Supabase fournit un PostgreSQL géré compatible avec la sécurité au niveau des lignes ; Render exécute le serveur Rust. Le CDN reste à choisir.

Limites des offres gratuites à connaître, à vérifier avant chaque palier :

- Render arrête un service web gratuit après **15 minutes sans trafic** ; il redémarre en **environ une minute** à la requête suivante ([Render, offre gratuite](https://render.com/docs/free)).
- Supabase met en pause un projet gratuit après **7 jours de faible activité** ([Supabase, mise en pause](https://supabase.com/docs/guides/platform/free-project-pausing)).

Ces limites conviennent au développement et aux premiers tests. Avant d'ouvrir à de vrais utilisateurs, il faudra passer à des offres payantes, sinon la promesse de stabilité ne tient pas. Pour des utilisateurs en Europe, un hébergement dans l'UE simplifie le RGPD.

### Ce qui reste en TypeScript, et pourquoi

- **L'éditeur et la page d'aperçu** : c'est du code qui tourne dans le navigateur, où TypeScript est le meilleur choix disponible.
- **Le serveur MCP n'est pas en TypeScript** : il fait partie du serveur Rust, pour profiter des mêmes protections (authentification, limites, journaux).
- **Le `packages/schema` actuel** sert de **référence** pendant la migration : ses 10 tests et l'exemple ShopyLine deviennent les tests de parité de la bibliothèque Rust. Une fois la parité atteinte, l'éditeur utilise la version WebAssembly et le package Zod est retiré.

## Architecture globale

```mermaid
flowchart TB
    subgraph CLIENTS["Clients"]
        direction LR
        WEB["Éditeur web<br/>TypeScript + React<br/>+ validateur WASM"]
        DESK["App bureau<br/>Tauri 2"]
        PHONE["Aperçu téléphone<br/>lien signé"]
        CC["Claude Code<br/>(machine du développeur)"]
    end

    EDGE["Bordure : CDN + WAF + anti-DDoS<br/>TLS, limites par IP"]

    subgraph BACK["Services Rust (plusieurs copies, sans état)"]
        direction LR
        API["API<br/>designs, projets, équipes"]
        RT["Temps réel<br/>WebSocket"]
        MCP["Serveur MCP distant<br/>HTTP + OAuth"]
        WORK["Workers IA<br/>file de tâches"]
    end

    subgraph DATA["Données"]
        direction LR
        PG[("PostgreSQL<br/>sécurité par ligne")]
        REDIS[("Redis<br/>limites, files, diffusion")]
        S3[("Stockage d'objets<br/>captures chiffrées")]
    end

    IDP["Fournisseur d'identité<br/>OIDC, passkeys, 2FA"]
    CLAUDE["API Claude"]
    OBS["Observabilité<br/>OpenTelemetry, alertes"]

    CLIENTS --> EDGE
    EDGE --> BACK
    BACK --> DATA
    BACK -->|"vérifie les jetons"| IDP
    WORK -->|"HTTPS, quotas"| CLAUDE
    BACK -.-> OBS
```

**Sans état** veut dire qu'aucune copie du serveur ne garde de donnée en mémoire entre deux requêtes. On peut donc en lancer autant qu'il faut quand le trafic monte, et en perdre une sans perdre de données.

Ce que chaque service utilise : l'API lit et écrit PostgreSQL, Redis et les captures ; le temps réel passe par Redis pour diffuser les changements ; le serveur MCP lit les designs et enregistre les captures ; les workers IA prennent leurs tâches dans Redis et écrivent les résultats dans PostgreSQL. Seuls les workers parlent à l'API Claude.

Les appels à l'IA passent **toujours par une file**. Si l'API Claude ralentit ou tombe, l'éditeur continue de fonctionner. Les demandes attendent, et sont reprises sans doublon.

✅ Étape 4 ([document 20](20-ia.md)) : la file existe, mais **dans PostgreSQL** (table `ai_jobs`, `FOR UPDATE SKIP LOCKED`) plutôt que dans Redis : elle est durable sans réglage de plus et Redis reste facultatif. Les workers tournent pour l'instant dans le même programme que l'API. Disjoncteur, nouveaux essais espacés, délais maximum et quotas par personne et par équipe sont en place.

## Modèle de données (PostgreSQL)

Il existe maintenant une base de données. Le design lui-même reste un document JSON (le même format, validé), stocké en `jsonb`.

```mermaid
erDiagram
    ORGANIZATION ||--o{ MEMBERSHIP : "a"
    USER ||--o{ MEMBERSHIP : "a"
    ORGANIZATION ||--o{ PROJECT : "possède"
    PROJECT ||--|| DESIGN : "design courant"
    DESIGN ||--o{ DESIGN_VERSION : "historique (8)"
    PROJECT ||--o{ SCREEN_VARIANT : "variantes d'écran (8)"
    DESIGN ||--o{ COMMENT : "notes (9)"
    DESIGN ||--o{ PROPOSAL : "révisions IA (13)"
    PROJECT ||--o{ ASSET : "captures, images"
    PROJECT ||--o{ MCP_GRANT : "accès Claude Code"
    USER ||--o{ AI_JOB : "demande"
    PROJECT ||--o{ AI_JOB : "concerne"
    USER ||--o{ STYLE_PROFILE : "mémoire du style (15)"
    ORGANIZATION ||--o{ AUDIT_LOG : "trace"

    ORGANIZATION { uuid id string name }
    USER { uuid id string idp_subject }
    MEMBERSHIP { uuid org_id uuid user_id string role }
    PROJECT { uuid id uuid org_id string name }
    DESIGN { uuid id uuid project_id jsonb document int schema_version }
    DESIGN_VERSION { uuid id uuid design_id jsonb document timestamp created_at }
    COMMENT { uuid id uuid design_id string element_id string body }
    PROPOSAL { uuid id uuid design_id jsonb changes string status }
    ASSET { uuid id uuid project_id string object_key string kind }
    MCP_GRANT { uuid id uuid project_id uuid user_id string scopes timestamp expires_at }
    AI_JOB { uuid id string kind string status string idempotency_key }
    STYLE_PROFILE { uuid user_id jsonb preferences }
    AUDIT_LOG { uuid id uuid actor string action timestamp at }
```

Le mot de passe n'apparaît nulle part : il est géré par le fournisseur d'identité. La base ne garde que l'identifiant (`idp_subject`).

## Sécurité : défense en profondeur

Un langage fort ne suffit pas. La sécurité vient de **plusieurs couches**, pour qu'une faille dans l'une soit arrêtée par la suivante.

| Couche | Protections |
| --- | --- |
| Bordure | TLS partout, WAF, anti-DDoS, limite de requêtes par IP |
| Identité | OpenID Connect ; passkeys ; double authentification ; jetons courts + renouvellement avec rotation ; déconnexion de toutes les sessions |
| Autorisation | Rôles par équipe (propriétaire, éditeur, lecteur) vérifiés à chaque requête ; **sécurité au niveau des lignes** PostgreSQL : même un bug dans le code ne peut pas lire les projets d'une autre équipe |
| Accès de Claude Code | OAuth avec **droits limités par projet** (lire les designs, envoyer des captures) ; jetons révocables ; durée limitée ; chaque appel journalisé |
| Entrées | Validation stricte de tout ce qui entre (format, taille, profondeur) ; images vérifiées et réencodées ; aucune exécution de code venu d'un utilisateur |
| IA | Voir la section suivante |
| Données | Chiffrement en transit et au repos ; liens de téléchargement signés et temporaires ; sauvegardes chiffrées avec restauration à un instant donné |
| Secrets | Clé API Claude et clés de base dans un gestionnaire de secrets, jamais dans le code ni dans ce dépôt public |
| Navigateur | Content-Security-Policy stricte ; cookies `HttpOnly`, `Secure`, `SameSite` ; protection CSRF |
| Chaîne d'approvisionnement | `cargo-audit` et `cargo-deny` (Rust), audit npm, fichiers de verrouillage, mises à jour automatiques surveillées, analyse CodeQL, liste des composants (SBOM), builds Tauri signés |
| Tests de sécurité | **Fuzzing** du validateur (`cargo-fuzz`) : c'est la porte d'entrée de toutes les données ; tests d'isolation entre équipes ; test d'intrusion externe avant le lancement |
| Traçabilité | Journal d'audit des actions sensibles (connexion, droits, accès MCP, suppression) |

### Isoler l'IA et les prompts importés

Les étapes 16, 17 et 18 font entrer du contenu venu d'ailleurs (photo, prompt copié d'une autre plateforme, voix). C'est le risque le plus nouveau.

1. **L'IA n'a aucun outil.** Elle reçoit une demande et renvoie un JSON. Elle ne peut ni lire la base, ni appeler une URL, ni agir.
2. **Sa sortie est validée** par le même validateur que tout le reste. Une réponse non conforme est refusée.
3. **Le prompt importé est encadré comme une donnée** (« voici une description de design à reproduire »), jamais placé comme instruction système.
4. **Ce que Claude Code reçoit est présenté comme contenu à dessiner**, et le développeur relit le code produit.
5. **Quotas par utilisateur et par équipe** sur les appels IA, pour éviter les abus et les factures surprises.

### Menaces principales et réponses

| Menace | Réponse |
| --- | --- |
| Vol de compte | Passkeys, double authentification, alertes de connexion |
| Accès aux projets d'une autre équipe | Rôles + sécurité au niveau des lignes + tests d'isolation automatiques |
| Vol du jeton MCP | Droits limités au projet, expiration, révocation, journal. ✅ Étape 3 : jeton d'application limité à `/mcp` en lecture seule, coupé par « déconnecter partout » ; accès listés et retirables dans l'éditeur (les accès OAuth sont gardés par Supabase, pas dans une table `MCP_GRANT`) |
| Fichier ou JSON piégé | Limites de taille et de profondeur, validateur en Rust, fuzzing |
| Injection de prompt | IA sans outils, sortie validée, prompt importé traité comme donnée |
| Attaque par saturation | CDN anti-DDoS, limites par IP et par compte, file pour l'IA |
| Dépendance compromise | Audit automatique, verrouillage des versions, revue des mises à jour |

## Stabilité sous la charge et face aux pannes

| Risque | Mécanisme |
| --- | --- |
| Pic d'utilisateurs | Copies du serveur ajoutées automatiquement (serveurs sans état) ; captures servies par le CDN |
| API Claude lente ou en panne | File de tâches, délais maximum, nouvelles tentatives espacées, **disjoncteur** qui coupe les appels un moment ; l'éditeur reste utilisable sans IA |
| Requête envoyée deux fois | Clés d'idempotence sur les actions importantes |
| Panne d'une copie du serveur | Vérifications de santé ; le trafic part vers les autres copies |
| Perte de données | Sauvegardes automatiques, restauration à un instant donné, test de restauration régulier |
| Mise à jour qui casse | Déploiement progressif ; migrations de base compatibles avant et après ; retour arrière rapide |
| Lenteur invisible | Traces et métriques OpenTelemetry, alertes sur les erreurs et la latence |

Avant le lancement : **tests de charge** (par exemple avec k6) pour mesurer combien d'utilisateurs une copie tient, et fixer les objectifs de disponibilité. Aucun chiffre n'est fixé aujourd'hui.

## Impact sur la feuille de route

La version produit demande un **socle** avant les fonctions. Proposition : cinq étapes de fondation, notées F1 à F5, entre l'étape 1 et l'étape 2. La numérotation des étapes 2 à 20 ne change pas.

```mermaid
flowchart LR
    S1["1 Schéma ✅<br/>(TypeScript)"] --> F1["F1 Validateur Rust<br/>+ WASM, parité ✅"]
    F1 --> F2["F2 API Rust<br/>+ PostgreSQL ✅"]
    F2 --> F3["F3 Comptes, équipes,<br/>droits ✅"]
    F3 --> F4["F4 Sécurité de base<br/>limites, audit, secrets ✅"]
    F4 --> F5["F5 Déploiement,<br/>observabilité, sauvegardes ✅"]
    F5 --> S2["2 Éditeur ✅<br/>première tranche"]
    S2 --> S3["3 MCP distant<br/>+ OAuth ✅"]
```

| Étape | Contenu | Pourquoi maintenant |
| --- | --- | --- |
| F1 ✅ | Bibliothèque Rust de validation, compilée en WebAssembly ; les tests actuels deviennent les tests de parité ; fuzzing. **Fait** : voir [le validateur Rust](14-validateur-rust.md) | Toutes les données passent par elle |
| F2 ✅ | API Rust (Axum), schéma PostgreSQL, migrations. **Fait** : voir [le serveur et l'API](15-serveur-api.md) | L'éditeur a besoin d'un endroit où enregistrer |
| F3 ✅ | Connexion OIDC, organisations, rôles, sécurité au niveau des lignes. **Fait** : voir [comptes et connexion](15-serveur-api.md#comptes-et-connexion-f3) | Impossible à ajouter proprement après coup |
| F4 ✅ | Limites de débit, journal d'audit, gestion des secrets, en-têtes de sécurité. **Fait** : voir [sécurité de base](15-serveur-api.md#sécurité-de-base-f4) | Avant le premier utilisateur externe |
| F5 ✅ | Déploiement automatisé, OpenTelemetry, sauvegardes testées, CI avec audits de sécurité. **Prêt** : voir [mise en ligne](16-mise-en-ligne.md) ; le branchement sur les comptes Supabase et Render reste à faire | Pour voir et réparer vite |

## Le coût de ces choix

- **Rust est plus lent à écrire** au début, surtout en le découvrant. En échange : beaucoup moins de bugs en production. Claude Code aide beaucoup sur ce point.
- **Un produit hébergé coûte de l'argent chaque mois** (serveurs, base, CDN, appels IA). Il faudra un modèle de prix avant d'ouvrir à beaucoup d'utilisateurs.
- **Aucune application n'est impossible à attaquer.** L'objectif est de rendre les attaques difficiles, de les voir vite et de limiter les dégâts. Le niveau visé peut être fixé avec une référence comme l'OWASP ASVS niveau 2.
- **RGPD** : avec des utilisateurs européens, il faudra l'export et la suppression des données d'un compte, et un registre des traitements.

## Décisions ouvertes

| Question | Quand |
| --- | --- |
| Garder un mode local hors ligne en plus du produit hébergé | F2 |
| Modèle de prix et quotas IA | Avant l'ouverture publique |
| Passage des offres gratuites Supabase et Render aux offres payantes | Avant les premiers vrais utilisateurs |
| Accord de contribution (CLA) pour garder la double licence AGPL + commerciale | Avant la première contribution extérieure |
