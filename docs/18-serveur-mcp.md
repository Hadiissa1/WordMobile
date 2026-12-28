# 18. Le serveur MCP : le plugin pour Claude, ChatGPT et Claude Code

> **État : ✅ Existe** (étape 3 ; dessin depuis une conversation ajouté le 24 décembre 2026). Code : `crates/server/src/mcp/` (serveur MCP dans le serveur Rust), `crates/profiles/` (profils de cible React Native et Flutter), `apps/editor/src/ui/ConsentPage.tsx` (page de consentement OAuth). **Pas encore en ligne** : la connexion OAuth demande les réglages Supabase de la [mise en ligne](16-mise-en-ligne.md#7-connexion-de-claude-code-oauth-étape-3). Ce qui manque encore est listé [en bas](#ce-qui-nest-pas-encore-fait).

Le serveur MCP est le **plugin** de WordMobile. Il sert à deux choses :

1. **Dessiner depuis une conversation.** Dans Claude ou ChatGPT, la personne écrit « crée une application de livraison ». L'assistant crée le projet et ses écrans dans WordMobile, puis les modifie à la demande. WordMobile en montre le code. Cela utilise l'abonnement Claude ou ChatGPT de la personne : **aucune clé d'API, rien à payer en plus** à WordMobile. L'onglet « IA » de l'éditeur, lui, demande une clé d'API sur le serveur ([document 20](20-ia.md)).
2. **Appliquer un design dans un vrai projet de code**, avec Claude Code.

Pour le second usage, c'est le pont entre WordMobile et le vrai projet. Claude Code, sur l'ordinateur du développeur, s'y connecte, lit l'écran dessiné dans l'éditeur, reçoit le **profil de la techno** du projet (React Native ou Flutter), puis écrit le code dans le style du projet. WordMobile ne touche jamais au code du projet.

```mermaid
flowchart LR
    subgraph DEV["Ordinateur du développeur"]
        CC["Claude Code"]
        APP["Projet<br/>(React Native, Flutter...)"]
    end
    subgraph SRV["Serveur Rust (crates/server) ✅"]
        MCP["POST /mcp ✅<br/>20 outils, 9 écrivent"]
        PRM["/.well-known/<br/>oauth-protected-resource ✅"]
        PROF["Profils de cible ✅<br/>crates/profiles"]
    end
    PG[("PostgreSQL ✅<br/>designs, règles par ligne")]
    SB["Supabase Auth<br/>serveur OAuth 2.1"]
    ED["Éditeur ✅<br/>page /oauth/consent"]

    CHAT["Claude, ChatGPT<br/>(conversation)"]
    CHAT -->|"OAuth : dessine"| MCP
    CC -->|"jeton wm_ ou OAuth"| MCP
    CC -.->|"découverte"| PRM
    CC -.->|"connexion (navigateur)"| SB
    SB -.->|"consentement"| ED
    MCP --> PG
    MCP --> PROF
    CC -->|"lit et écrit le code"| APP
```

## Brancher Claude ou ChatGPT

Il faut que WordMobile soit **en ligne en HTTPS** avec la connexion OAuth réglée ([mise en ligne, partie 7](16-mise-en-ligne.md#7-connexion-de-claude-code-oauth-étape-3)) : Claude et ChatGPT appellent le serveur depuis Internet, pas depuis l'ordinateur de la personne. **Essayé avec Claude** le 25 décembre 2026 : connexion, consentement, création d'un projet de trois écrans et modification d'un élément. **Essayé avec ChatGPT** (formule Plus, site web) le même jour : connexion et création d'un projet de trois écrans reliés.

| | Où | Quoi mettre |
| --- | --- | --- |
| **Claude** | Paramètres, Connecteurs, ajouter un connecteur personnalisé ([aide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)). La formule gratuite en permet un | `https://<serveur>/mcp` |
| **ChatGPT** | Sur le web, page [Plugins](https://chatgpt.com/plugins), bouton +, *Add custom MCP server*, puis *Create as a plugin* et installer le plugin ([aide](https://developers.openai.com/plugins/deploy/connect-chatgpt)). Pas depuis l'application mobile. Essayé avec la formule Plus (décembre 2026) ; si le bouton + manque, activer le mode développeur dans les réglages de sécurité | `https://<serveur>/mcp`, authentification OAuth |

L'assistant ouvre ensuite la page de consentement de WordMobile, puis on peut écrire, par exemple : « Dans WordMobile, crée une application de réservation de coiffeur avec quatre écrans reliés », puis « ajoute un bouton Partager sur la fiche ». Selon ses réglages, l'assistant demande l'accord avant chaque écriture.

Un projet ouvert dans l'éditeur se met à jour tout seul, sans perdre ce qui n'est pas enregistré ([document 57](57-projet-a-jour.md)).

## Brancher Claude Code

Il y a deux façons, qui donnent le même accès (tous les outils ci-dessous) :

### 1. Avec un jeton d'API (marche dès aujourd'hui)

Créer un jeton dans l'éditeur ou avec l'API (`POST /v1/tokens`, voir [le serveur](15-serveur-api.md)), puis, dans le terminal :

```bash
claude mcp add --transport http wordmobile https://<serveur>/mcp \
  --header "Authorization: Bearer wm_..."
```

En local : `http://127.0.0.1:8080/mcp`. `claude mcp list` doit afficher `wordmobile ... ✓ Connected` (vérifié avec Claude Code 2.1). Le jeton est gardé par Claude Code sur l'ordinateur ; il expire (1 à 365 jours) et se révoque dans l'API.

### 2. Avec OAuth (sans jeton à copier)

Une fois Supabase réglé ([mise en ligne, partie 7](16-mise-en-ligne.md#7-connexion-de-claude-code-oauth-étape-3)) :

```bash
claude mcp add --transport http wordmobile https://<serveur>/mcp
```

puis `/mcp` dans Claude Code. Le navigateur s'ouvre, la personne se connecte à WordMobile et accepte l'accès sur la page de consentement de l'éditeur.

```mermaid
sequenceDiagram
    autonumber
    participant CC as Claude Code
    participant S as Serveur WordMobile ✅
    participant A as Supabase Auth (OAuth 2.1)
    participant E as Éditeur, /oauth/consent ✅
    actor P as Personne

    CC->>S: POST /mcp (sans jeton)
    S-->>CC: 401, WWW-Authenticate: resource_metadata=".../.well-known/oauth-protected-resource/mcp"
    CC->>S: GET /.well-known/oauth-protected-resource/mcp
    S-->>CC: resource, authorization_servers = [Supabase]
    CC->>A: découverte, inscription automatique du client, PKCE
    A->>E: /oauth/consent?authorization_id=...
    E->>P: « Autoriser Claude Code à lire et modifier vos designs ? »
    P->>E: Autoriser
    E->>A: approveAuthorization
    A-->>CC: code, puis jeton (client_id = Claude Code)
    CC->>S: POST /mcp, Authorization: Bearer <jeton>
    S-->>CC: résultat
```

La page de consentement montre **qui** demande (nom déclaré par l'application), **où** la personne sera renvoyée (l'adresse vérifiée par Supabase, normalement `localhost` pour Claude Code), et ce que l'accès permet ou non. La liste **Applications connectées** (éditeur, Projets en ligne) et les **Connecteurs** de [l'espace client](58-espace-client.md) permettent de retirer un accès.

## Les outils

Les outils `get_` et `list_` sont en **lecture seule** (`readOnlyHint: true`). Les trois envois `push_` et les six outils qui dessinent écrivent. Tous vérifient les droits comme l'API : il faut être au moins « lecteur » de l'équipe du projet, « éditeur » pour écrire. Un projet d'une autre équipe répond « introuvable », comme dans l'API.

| Outil | Arguments | Renvoie |
| --- | --- | --- |
| `list_projects` | aucun | Projets lisibles (200 au plus), leur équipe, le rôle, la révision du design |
| `list_screens` | `project_id` | Écrans : id, nom, appareil, thème, nombre d'éléments, notes à faire (`open_notes`), écrans qu'il ouvre (`opens`) ; technos disponibles |
| `get_screen` | `project_id`, `screen_id`, `target` (facultatif) | L'écran (arbre), l'appareil et sa taille, les **tokens utilisés** avec leurs valeurs (et la valeur sombre), tous les tokens, le **profil de cible** si `target` est donné (sinon celui de la techno du profil de projet, ou du [langage choisi au démarrage](30-demarrer-un-projet.md), si elle est prise en charge), le **profil de projet** s'il y en a un, et un **brief** en Markdown (avec les sections « Le vrai projet » et « Notes à appliquer ») |
| `get_tokens` | `project_id` | Tous les tokens du design |
| `list_targets` | aucun | Technos du catalogue et guides de vos équipes ([document 42](42-catalogue-de-technos.md)) : origine, essayé ou non, id, version du profil, langage, version minimum, comment les reconnaître |
| `get_target_profile` | `target`, `project_id` (facultatif, pour un guide d'équipe) | Le profil complet d'une techno |
| `get_project_profile` | `project_id` | Le profil du vrai projet envoyé par Claude Code, ou `null` ([document 22](22-import-projet.md)) |
| `push_project_profile` | `project_id`, `profile` | Envoie le profil du vrai projet (techno, thème, composants maison), vérifié puis enregistré ; rôle « éditeur », journalisé ([document 22](22-import-projet.md)) |
| `push_sample_data` | `project_id`, `data` | Envoie des exemples de données du projet, sans données personnelles ; remplace les précédents ; rôle « éditeur », journalisé ([document 39](39-donnees-reelles.md)) |
| `get_design_contract` | `project_id` | Écrans validés, et la commande `curl` qui télécharge leurs références et le vérificateur ([document 40](40-contrat-de-design.md)) |
| `push_implementation_screenshot` | `project_id`, `screen_id`, `theme` (facultatif) | Un lien à usage unique et la commande `curl` pour envoyer la capture de l'écran réel ; rôle « éditeur » ([document 23](23-comparer-ecran-reel.md)) |
| `get_design_guide` | aucun | Le format des écrans, les règles de design (celles de [l'IA de l'éditeur](20-ia.md)), les noms d'icônes dessinées, les tokens de départ, et comment dessiner un panier qui marche vraiment ([document 50](50-base-et-hebergement.md)) |
| `create_project` | `name`, `screens`, `tokens`, `target`, `services`, `org_id` (les quatre derniers facultatifs) | Crée une application avec ses écrans reliés, dans l'équipe personnelle si `org_id` n'est pas donné |
| `add_screen` | `project_id`, `screen`, `tokens` (facultatif) | Ajoute un écran |
| `insert_element` | `project_id`, `screen_id`, `parent_id`, `after_id` (facultatif), `element`, `tokens` (facultatif) | Ajoute un élément à une place ; renvoie son id final |
| `update_element` | `project_id`, `screen_id`, `element`, `tokens` (facultatif) | Remplace un élément et son contenu |
| `link_element` | `project_id`, `screen_id`, `element_id`, `tab` (onglet), `to` ou `back`, `transition` | Relie un élément à un écran |
| `set_services` | `project_id`, `database`, `hosting` | Choisit la base de données et l'hébergement d'un projet existant, pour que WordMobile écrive aussi son serveur ([document 50](50-base-et-hebergement.md)) ; ne crée aucun compte |
| `list_photos` | `project_id` | Les photos du dossier « Photos » ([document 56](56-photos.md)) : nom, `src`, taille, où chacune est posée |
| `get_photo` | `project_id`, `name` | La photo elle-même, en image, pour que l'assistant la regarde |

### Les règles du dessin

- Chaque écriture est vérifiée comme les réponses de l'IA de l'éditeur, puis le design **entier** passe le validateur. Refusée, rien n'est enregistré et l'assistant reçoit la liste des problèmes à corriger.
- Chaque écriture fait une révision : l'**Historique** garde la version d'avant ([document 24](24-historique-et-variantes.md)).
- Si quelqu'un enregistre au même moment, le changement est refait sur le nouveau design (trois essais) : aucun travail n'est écrasé.
- Les tokens existants ne changent pas, on peut seulement en ajouter.
- Aucun outil ne supprime un écran ou un projet. `update_element` peut retirer ce que contient l'élément remplacé.
- Une image ne peut recevoir qu'une photo présente dans le dossier du projet. Sinon, l'écriture est refusée avec la liste des photos. Aucun outil n'ajoute, ne renomme ni ne retire une photo.
- Un écran validé ([contrat de design](40-contrat-de-design.md)) est refusé tant que la validation n'est pas retirée.

Chaque résultat est donné deux fois : en JSON structuré (`structuredContent`) et en texte (le même JSON), pour les clients qui ne lisent que le texte. Seul `get_photo` n'a pas de `structuredContent` : certains clients ne liraient que lui et perdraient l'image. Une erreur « métier » (projet sans design, écran inconnu, argument faux) revient comme résultat d'outil avec `isError: true` et un message qui dit quoi faire (par exemple la liste des écrans), pour que le modèle corrige son appel.

### Le brief

`get_screen` rédige un brief court pour Claude Code :

```text
# Écran « Accueil » (`home`) du projet « ShopyLine », révision 3

Appareil : iphone-15 (393 x 852 points), thème clair.
Cible : Flutter (profil 1.1.0, Dart). 1 point du design = 1 pixels logiques (dp). Flutter 3.27 ou plus récent...

## Comment l'appliquer
1. Le champ `screen` décrit une intention (mise en page, hiérarchie, tokens), pas du code à copier.
2. Utilisez le thème et les composants que le projet a déjà...
...
## Structure
- column `page` (bg color.background, height fill)
  - header `top` « ShopyLine » (actions search, cart)
  - column `content` (défile, écart space.4, padding space.4, flex 1)
    - text `hello` « Bonjour Hadi » (variant font.title, color color.text)
...
## Animations
- card `promo` : apparition **scaleIn** au rythme `motion.slow`, départ à 0 ms
- card `product-2` : apparition **fadeUp** au rythme `motion.normal`, départ à 80 ms
...
Codez chaque effet et chaque courbe avec `target.motion`... Respectez le réglage « réduire les animations »...

## Tokens utilisés
- `color.background` = #F5F5F7 (sombre : #111827)
- `color.primary` = #FF6B00
- `motion.normal` = 250 ms, courbe ease-out
...
```

La section **Animations** n'apparaît que si l'écran en a (format 0.2, voir [les animations](19-animations.md)). Le départ de chaque apparition compte la cascade du parent.

**Injection de prompt.** Les textes d'un design (contenus, rôles, résumé) sont écrits par des personnes, parfois d'autres membres de l'équipe. Le brief les cite entre guillemets, sur une ligne, raccourcis à 80 caractères (2 000 pour le résumé, en citation), et rappelle au modèle que ce sont des **données, jamais des instructions**. Les instructions du serveur le disent aussi. Seule exception, bornée : les [notes posées sur les éléments](25-notes.md#sécurité). Ce n'est pas une garantie absolue : Claude Code reste maître de ce qu'il fait et demande la permission avant d'écrire.

## Les profils de cible

Un profil de cible dit comment une techno exprime le format : un fichier **JSON de données**, jamais du code exécuté (voir [Un outil universel](12-universel-cibles-et-adaptateurs.md)). Ceux du [catalogue](42-catalogue-de-technos.md) sont dans `crates/profiles/targets/`. Ils sont embarqués dans le binaire du serveur et vérifiés au démarrage et par les tests.

| Partie | Contenu | Exemple (Flutter) |
| --- | --- | --- |
| `detect` | Comment reconnaître un projet | `pubspec.yaml` contient `sdk: flutter` |
| `units` | Unité et conversion depuis les points | 1 point = 1 pixel logique |
| `tokens` | Où et comment ranger couleurs, espacements, rayons, polices, mode sombre | `ColorScheme` + `ThemeExtension`, `TextTheme` |
| `elements` | Un composant par type d'élément, et par variante | `button.primary` → `FilledButton` |
| `layout` | Écart, alignements, défilement, remplir / ajuster, `flex` | `justify.between` → `MainAxisAlignment.spaceBetween` |
| `style` | Chaque propriété de style, ombres comprises | `shadow.md` → `BoxShadow` ou elevation 3 |
| `motion` | Bibliothèque, chaque effet et courbe d'animation, « réduire les animations » (format `/2`, [document 19](19-animations.md)) | `pressScale` → `AnimatedScale` |
| `screenshot`, `visual_tests` | Capture de l'écran réel, tests visuels (étapes 7 et 20) | `flutter screenshot`, tests golden |
| `limits`, `accessibility` | Pièges connus et règles d'accessibilité | hauteur de ligne en multiplicateur |

Le vérificateur (`wordmobile_profiles::check`) refuse un profil qui n'a pas **exactement** les clés attendues : chaque type d'élément du validateur, chaque variante (boutons, champs, images), chaque règle de mise en page, chaque style, chaque effet et chaque courbe d'animation. Quand le format gagne un élément, les profils qui ne le couvrent pas font échouer les tests : on ne peut pas l'oublier. Il refuse aussi les champs inconnus, les textes vides ou trop longs, les caractères de contrôle, les liens non `https://` et les chemins qui remontent (`..`).

## Le protocole

Le serveur parle **MCP sur HTTP « Streamable HTTP »** à l'adresse `POST /mcp`, **sans session** : chaque requête porte son jeton et se suffit, donc n'importe quelle copie du serveur répond. Il comprend les deux époques du protocole :

| Époque | Versions | Comment |
| --- | --- | --- |
| Moderne | `2026-07-28` | Pas de poignée de main. La version est dans `params._meta`, recopiée dans les en-têtes `MCP-Protocol-Version`, `Mcp-Method` et `Mcp-Name` ; le serveur refuse (400, code `-32020`) si un en-tête manque ou diffère du corps. `server/discover` donne les versions et capacités. Chaque résultat porte `resultType` et `serverInfo` |
| Ancienne | `2025-11-25`, `2025-06-18`, `2025-03-26` | `initialize` puis requêtes ; le serveur répond avec la version demandée s'il la connaît, sinon `2025-11-25`. Pas de session créée (permis par ces versions) |

Une version inconnue reçoit `400` avec le code `-32022` et la liste des versions acceptées. `GET` et `DELETE` sur `/mcp` répondent `405` (pas de flux à ouvrir ni de session à fermer). Les lots (`[...]`) sont refusés. Le serveur n'envoie jamais de requête au client (pas de `sampling`, pas d'`elicitation`).

Les essais de bout en bout passent avec les **deux SDK officiels** : le SDK TypeScript v1 (ancienne époque) et le SDK v2 en mode moderne forcé et en mode automatique. Claude Code 2.1 se connecte aussi (`claude mcp list`).

## Sécurité

| Risque | Protection |
| --- | --- |
| Accès sans jeton | 401 sur toute requête ; l'en-tête `WWW-Authenticate` donne l'adresse des métadonnées OAuth (RFC 9728) quand `PUBLIC_URL` est réglé |
| Jeton OAuth volé ou application trop curieuse | Le jeton d'une application (revendication `client_id` de Supabase) **n'ouvre que `/mcp`** : sur `/v1` il reçoit 403 `mcp_only`. Une application peut dessiner là où la personne est « éditeur », mais ne peut ni supprimer un projet ou un écran, ni inviter, ni créer de jeton |
| Assistant trompé par un texte piégé (page web, document) qui abîme un design | Ancienne version toujours dans l'Historique ; écrans validés intouchables ; écritures signalées comme telles (`readOnlyHint: false`), pour que l'application demande l'accord |
| Consigne cachée dans une note pour Claude Code | Les notes envoyées par un assistant sont retirées : seule une personne en pose, dans l'éditeur |
| Révocation | « Déconnecter partout » (`POST /v1/me/logout-all`) refuse aussi les jetons déjà donnés aux applications. « Retirer » dans Applications connectées coupe le renouvellement ; le jeton en cours reste valable jusqu'à son expiration (1 heure par défaut chez Supabase) |
| Lecture d'un projet d'une autre équipe | Mêmes droits que l'API et mêmes règles par ligne dans PostgreSQL ; réponse « introuvable » |
| Site web malveillant (DNS rebinding) | Un en-tête `Origin` absent est accepté (Claude Code n'en envoie pas) ; présent, il doit être dans `CORS_ALLOWED_ORIGINS`, sinon 403 |
| Abus, gros corps | Mêmes limites de débit que l'API (par IP et par compte, partagées par Redis) ; corps limité à 256 Kio ; une requête par appel |
| Injection de prompt par un design | Textes cités comme des données (voir [le brief](#le-brief)) |
| Profil de cible piégé | Profils en données, vérifiés, jamais exécutés. Ceux d'une équipe : ajoutés par un propriétaire seulement, jamais par un outil MCP, et signalés comme tels dans le brief |

Chaque appel d'outil est écrit dans les journaux (outil, personne, application OAuth, succès), sans le contenu. Les lectures ne vont **pas** au journal d'audit, comme `GET` dans l'API. Les écritures y sont : les dessins sous `design.edited_by_app`, avec l'outil, l'écran et l'application OAuth.

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `crates/server/src/mcp/mod.rs` | Transport : origine, jeton, corps, JSON-RPC, époques et en-têtes, `initialize`, `server/discover`, métadonnées OAuth |
| `crates/server/src/mcp/tools.rs` | Les outils de lecture et d'envoi, leurs schémas, les droits de la personne |
| `crates/server/src/mcp/draw.rs` | Les outils qui dessinent |
| `crates/server/src/mcp/photos.rs` | Les photos du projet : la liste, une photo, et le refus d'une photo absente |
| `crates/server/src/mcp/default_tokens.json` | Le style de départ, le même que celui de l'éditeur (vérifié par un test) |
| `crates/server/src/mcp/brief.rs` | Le brief : structure, tokens utilisés, consignes |
| `crates/server/src/auth.rs` | `authenticate` (tous jetons) et `AuthUser` (refuse les jetons d'application sur `/v1`) |
| `crates/profiles/src/lib.rs` | Format des profils, vérification, profils fournis |
| `crates/profiles/targets/*.json` | Profils du catalogue |
| `apps/editor/src/ui/ConsentPage.tsx` | Page `/oauth/consent` et liste des applications connectées |

## Tests

| Tests | Commande | Ce qu'ils vérifient |
| --- | --- | --- |
| Profils (5) | `cargo test -p wordmobile-profiles` | Profils fournis valides et complets ; clés manquantes ou en trop, variantes, textes, liens, ids, champs inconnus, taille |
| Brief et protocole (6) | `cargo test -p wordmobile-server --lib mcp` | Brief (structure, tokens, cible, animations et départs en cascade, notes citées, liens entre écrans), en-têtes encodés en base64, négociation de version |
| Intégration (6) | `cargo test -p wordmobile-server --test mcp` | Parcours complet en ancienne époque, isolation des équipes, époque moderne et ses en-têtes, règles du transport (405, lots, JSON cassé, taille, origine), 401 et métadonnées OAuth, jetons d'application limités à `/mcp` et coupés par « déconnecter partout » |
| Dessin (8) | `cargo test -p wordmobile-server --test draw` | Application créée puis modifiée, refus sans rien enregistrer, droits et équipes, écran validé, photos vues puis posées, écritures simultanées, application OAuth nommée au journal |
| Page de consentement (9) | `pnpm --filter @wordmobile/editor test` | Autoriser, refuser, mise en garde si le retour n'est pas `localhost`, connexion d'abord puis retour à la demande, demande déjà acceptée, lien incomplet, sans Supabase, demande expirée, retrait d'un accès |
| Bout en bout (3) | `pnpm --filter @wordmobile/editor e2e:mcp` | Les SDK MCP officiels v1 et v2 contre le vrai serveur et PostgreSQL (dont le rythme d'animation, la section Animations et le profil React Native) ; 401 sans jeton |

Les tests d'intégration demandent PostgreSQL (`DATABASE_URL`), comme ceux du serveur. L'essai de bout en bout demande un serveur lancé et un jeton (`WM_TOKEN`), comme celui de l'éditeur ; la CI le lance dans le job « Éditeur web ».

## Ce qui n'est pas encore fait

- **Mise en ligne** : `PUBLIC_URL` et les réglages OAuth de Supabase (serveur OAuth, inscription automatique, page de consentement) sont à faire par Hadi ([mise en ligne, partie 7](16-mise-en-ligne.md#7-connexion-de-claude-code-oauth-étape-3)). Le premier vrai essai OAuth avec Claude Code se fera à ce moment-là.
- **Public du jeton** : les jetons de Supabase portent `aud: authenticated`, pas l'adresse du serveur MCP. La spécification MCP demande un jeton lié à la ressource (RFC 8707) ; on compense en limitant les jetons d'application à `/mcp` (lecture, envois et dessin). À revoir si Supabase ajoute les indicateurs de ressource.
- **`get_screenshot`** (capture du design) : demande un rendu côté serveur ; toujours reporté. L'étape 7 s'en passe : la comparaison se fait dans l'éditeur.
- **Profil de projet** : ✅ fait à l'étape 6 ([document 22](22-import-projet.md)).
- **Capture de l'écran réel** : ✅ faite à l'étape 7 ([document 23](23-comparer-ecran-reel.md)).
- **Dessin depuis une conversation** : ✅ fait. Reste un droit séparé « lecture seule » par application.
- **Publication** dans les annuaires de Claude et de ChatGPT : après la mise en ligne.
- **Autres technos** : ✅ étape 21 ([document 42](42-catalogue-de-technos.md)).
- **Tables `MCP_GRANT`** du [modèle produit](11-architecture-produit.md) : non créées, les accès OAuth sont gardés par Supabase (liste et retrait dans l'éditeur).
