# 10. Architecture cible (20 étapes)

> **Mise à jour du 11 décembre 2026 :** WordMobile devient un produit multi-utilisateurs. Pour la version produit (serveur Rust, base PostgreSQL, sécurité, montée en charge), voir [Architecture produit](11-architecture-produit.md). Ce document reste valable pour la répartition des fonctions entre modules et les flux de données.

> **Ce document décrit une cible, pas du code existant.** Seul `packages/schema` existe aujourd'hui (✅). Tout le reste est 🔜 Prévu : c'est une **proposition d'architecture** pour accueillir les 20 étapes de la [feuille de route](09-feuille-de-route.md). Chaque choix pourra être revu au début de l'étape concernée.

L'architecture actuelle (étape 1) est décrite dans [Architecture](02-architecture.md). Ce document montre où chaque fonction future vivra, comment les données circuleront et quelles frontières de sécurité il faudra tenir.

## Trois principes qui ne changent pas

1. **WordMobile n'écrit jamais dans le projet mobile.** Seul Claude Code le fait, à la demande du développeur. C'est aussi Claude Code qui **lit** le projet (couleurs, composants, données, captures) et les **envoie** à WordMobile par MCP. WordMobile n'a donc jamais besoin d'accès au dépôt du projet.
2. **Un seul format, toujours validé.** Toute donnée qui entre (éditeur, IA, MCP, téléphone) passe par `validateDesign` avant d'être enregistrée.
3. **Tout est local.** Les designs, l'historique et les préférences restent sur la machine du développeur. Le seul service externe est l'API Claude.

## Architecture globale

```mermaid
flowchart TB
    subgraph DEV["Machine du développeur"]
        direction TB
        subgraph APPS["Interfaces"]
            direction LR
            EDITOR["apps/editor ✅ (étape 2)<br/>Éditeur web<br/>(étapes 2, 8, 9, 10, 12, 13, 19)"]
            PREVIEW["apps/preview 🔜<br/>Page mobile<br/>(étapes 11, 18)"]
        end

        subgraph SERVER["packages/server 🔜 — processus local"]
            direction LR
            HTTP["Entrée HTTP + WebSocket<br/>wordmobile serve"]
            MCPE["Entrée MCP (stdio)<br/>wordmobile mcp"]
        end

        subgraph LIBS["Bibliothèques partagées"]
            direction LR
            CORE["packages/core 🔜<br/>stockage, versions, diff,<br/>brief, vérifications"]
            AI["packages/ai 🔜<br/>client Claude, prompts,<br/>mémoire du style"]
            SCHEMA["packages/schema ✅<br/>format + validation"]
        end

        STORE[("~/WordMobile/ 🔜<br/>designs, captures, versions,<br/>préférences, données")]
        CC["Claude Code"]
        APP["Projet du développeur<br/>(toute techno)"]
    end

    PHONE["Téléphone<br/>(même réseau Wi-Fi)"]
    CLAUDE["API Claude<br/>(Anthropic)"]

    EDITOR <-->|"HTTP / WebSocket"| HTTP
    PREVIEW <-->|"WebSocket"| HTTP
    PHONE -->|"ouvre via QR code"| PREVIEW
    CC <-->|"outils MCP"| MCPE
    CC -->|"lit et écrit le code"| APP
    HTTP --> CORE
    HTTP --> AI
    MCPE --> CORE
    AI -->|"HTTPS"| CLAUDE
    AI --> SCHEMA
    CORE --> SCHEMA
    CORE <--> STORE

    style SCHEMA stroke-width:3px
```

### Changement par rapport au plan initial

Le plan initial parlait d'un « serveur MCP » et d'un « petit serveur local » dans le même processus. Il y a une contrainte : Claude Code **lance lui-même** le serveur MCP (en stdio) quand il en a besoin, alors que l'éditeur a besoin d'un serveur qui tourne en continu. La proposition est donc **un seul package `packages/server` avec deux points d'entrée** qui partagent `packages/core` :

| Commande | Lancée par | Rôle |
| --- | --- | --- |
| `wordmobile serve` | Le développeur | Sert l'éditeur et la page mobile, appelle l'IA, garde la clé API |
| `wordmobile mcp` | Claude Code | Expose les outils MCP, lit et écrit `~/WordMobile/` |

Les deux lisent et écrivent les mêmes fichiers. L'éditeur surveille le dossier, donc un changement envoyé par Claude Code (import de tokens, capture réelle) apparaît sans recharger.

## Les modules et leurs responsabilités

| Module | État | Responsabilités | Étapes |
| --- | --- | --- | --- |
| `packages/schema` | ✅ (v0.2) | Format, validation, JSON Schema. La v0.2 a ajouté les animations ; les autres ajouts viendront (voir plus bas) | 1, puis 8, 9, 10, 13, 19, 20 |
| `packages/core` | 🔜 | Lire et écrire `~/WordMobile/` ; versions et variantes ; **diff d'arbres** (entre versions, entre proposition IA et écran, entre design et écran réel) ; génération du brief ; **moteur de vérifications** (contrastes, taille des zones tactiles, mode sombre, tailles d'écran) ; migrations de format | 2, 3, 7, 8, 12, 13, 20 |
| `packages/ai` | 🔜 | Client Claude ; un prompt par fonction ; sortie structurée validée par le schéma, avec boucle de correction ; profil de style | 4, 14, 15, 16, 17, 18 |
| `packages/server` | 🔜 | Entrées HTTP, WebSocket et MCP ; seul endroit où vit la clé API ; sert la page mobile sur le réseau local | 3, 4, 6, 7, 11, 18, 19, 20 |
| `apps/editor` | ✅ étape 2 ([doc 17](17-editeur.md)), le reste 🔜 | Canevas, palette, propriétés, annuler / rétablir ; vues : historique, comparaison, révisions, commentaires, parcours, vérifications, données | 2, 8, 9, 10, 12, 13, 19 |
| `apps/preview` | ✅ dans `apps/editor` (page `/telephone`) | Page web légère pour le téléphone : rendu en direct, navigation entre écrans, micro pour la dictée | 11, 18 |

### Où vit chaque fonction

| Étape | Fonction | Interface | Logique | Données |
| --- | --- | --- | --- | --- |
| 2 | Éditeur manuel | editor | core | design |
| 3 | Serveur MCP | — | server (mcp), core | design, captures |
| 4 | ✅ IA + IA ciblée ([document 20](20-ia.md)) | editor (onglet IA) | server (`ai` : file, workers, vérifications) | design, `ai_jobs` |
| 5 | ✅ Démo sur deux technos ([document 21](21-demo-deux-technos.md)) : React Native et Flutter | — | — | `demos/react-native`, `demos/flutter` |
| 6 | ✅ Import du vrai projet ([document 22](22-import-projet.md)) : profil de projet | editor (onglet Projet) | server (mcp `push_project_profile`, table `project_profiles`) | tokens, composants |
| 7 | ✅ Aller-retour avec le code ([document 23](23-comparer-ecran-reel.md)) | editor (onglet Comparer, comparaison dans le navigateur) | server (mcp `push_implementation_screenshot`, table `screen_captures`) | captures réelles |
| 8 | ✅ Historique et variantes ([document 24](24-historique-et-variantes.md)) | editor (onglet Historique, diff dans le navigateur) | server (`design_versions`, table `screen_variants`) | versions, variantes |
| 9 | ✅ Commentaires et notes ([document 25](25-notes.md)) | editor (onglet Notes) | validator et schema (champ `notes`), server (brief MCP) | design |
| 10 | ✅ Parcours entre écrans ([document 26](26-parcours.md)) | editor (onglet Parcours) | validator et schema (champ `action`), profiles (`navigation`), server (brief MCP) | design |
| 11 | ✅ Aperçu sur téléphone ([document 27](27-apercu-telephone.md)) | editor (fenêtre QR, page `/telephone`) | server (table `phone_previews`) | aperçu temporaire |
| 12 | Sombre, tailles, accessibilité | editor (panneau) | core (vérifications) | — |
| 13 | Mode révisions | editor | core (diff), ai | propositions (✅ dans le brouillon de l'éditeur, [document 32](32-relire.md)) |
| 14 ✅ | États oubliés ([document 34](34-etats.md)) | editor (règles) | ai (au choix) | design |
| 15 ✅ | Mémoire du style ([document 35](35-memoire-du-style.md)) | editor (leçons) | server (table `style_lessons`), ai | préférences, par personne |
| 16 ✅ | Capture → écran ([document 36](36-capture-vers-ecran.md)) | editor (onglet IA) | ai (image), server (`ai_jobs.image`, effacée à la fin) | design |
| 17 ✅ | Prompt importé ([document 37](37-prompt-importe.md)) | editor (onglet IA) | ai, server | design |
| 18 ✅ | Dictée vocale ([document 38](38-dictee-vocale.md)) | page `/telephone`, editor | navigateur (transcription), server, ai | design |
| 19 ✅ | Données réelles ([document 39](39-donnees-reelles.md)) | editor | server (mcp) : Claude Code envoie | jeux de données |
| 20 ✅ | Contrat de design ([document 40](40-contrat-de-design.md)) | editor (outil Contrat) | server (mcp `get_design_contract`) | captures de référence |

## Outils MCP

Le serveur MCP passe des outils de lecture (étape 3, ✅ six outils, voir [le serveur MCP](18-serveur-mcp.md)) à des outils **dans les deux sens** : Claude Code lit les designs, et envoie ce qu'il trouve dans le projet.

| Outil | Sens | Étape | Rôle |
| --- | --- | --- | --- |
| `list_projects` ✅ | WordMobile → Claude Code | 3 | Projets disponibles |
| `list_screens` ✅ | WordMobile → Claude Code | 3 | Écrans d'un projet |
| `get_screen` ✅ | WordMobile → Claude Code | 3, 9, 10 | Arbre JSON + tokens utilisés + brief + profil de cible ; notes à faire (✅ étape 9) |
| `get_tokens` ✅ | WordMobile → Claude Code | 3 | Couleurs, espacements, rayons, polices |
| `list_targets`, `get_target_profile` ✅ | WordMobile → Claude Code | 3 | Technos prises en charge et leurs profils |
| `get_screenshot` | WordMobile → Claude Code | 7, 20 | Capture du design (référence) ; prévu à l'étape 3, reporté : il faut un rendu côté serveur |
| `push_project_profile` ✅ | Claude Code → WordMobile | 6 | Techno, tokens lus dans le projet, composants et leurs props, en un seul profil (remplace `push_project_theme` et `push_project_components` prévus ici) |
| `get_project_profile` ✅ | WordMobile → Claude Code | 6 | Le profil de projet enregistré |
| `push_implementation_screenshot` ✅ | Claude Code → WordMobile | 7 | Lien à usage unique pour envoyer la capture de l'écran réel |
| `push_sample_data` ✅ | Claude Code → WordMobile | 19 | Exemples de données réelles (produits) |
| `get_design_contract` ✅ | WordMobile → Claude Code | 20 | Écrans validés et captures de référence, pour écrire les tests dans le projet |

Les noms sont des propositions. Tout ce qui entre par un outil `push_*` est validé avant d'être enregistré.

## Stockage local

```
~/WordMobile/
└── shopyline/                       un dossier par projet
    ├── design.wordmobile.json       le design courant (tokens + écrans)        étapes 1-2
    ├── screenshots/                 captures du design, par écran              étape 3
    ├── versions/                    versions et variantes                      étape 8
    ├── proposals/                   changements de l'IA en attente             étape 13
    ├── project/                     thème et composants envoyés par Claude Code  étape 6
    ├── implementation/              captures de l'écran réel                   étape 7
    ├── samples/                     données réelles                            étape 19
    └── contract/                    écrans validés + captures de référence     étape 20
~/WordMobile/preferences.json        mémoire du style, commune aux projets       étape 15
```

Garder les versions, propositions et données **dans des fichiers séparés** évite que `design.wordmobile.json` grossisse et garde le diff Git lisible si l'utilisateur versionne ce dossier.

## Évolution du format (v0.1 → v0.2)

| Ajout | Où dans le schéma | Étape |
| --- | --- | --- |
| ✅ `notes` : liste de consignes `{ text, done? }` sur un élément ([document 25](25-notes.md)) | `Base` (tous les éléments) | 9 |
| ✅ `action: { navigate: "<id d'écran>", transition? }` ou `{ back: true }` ([document 26](26-parcours.md)) | `button`, `image`, `icon`, `card`, `row` et onglets de `tabbar` | 10 |
| ✅ Règle : l'écran cible d'une action existe (`unknown_screen`) | `crates/validator`, `validateDesign` | 10 |
| ✅ `state: { of, kind }` : état de chargement, vide ou erreur d'un autre écran ([document 34](34-etats.md)) | `Screen` | 14 |
| ✅ `bind` : champ de données lié à un texte ou une image, jeu de données lié à un conteneur ([document 39](39-donnees-reelles.md)) | `TextEl`, `ImageEl`, conteneurs | 19 |
| `source` : prompt ou capture d'origine | `Screen` | 16, 17 |
| ✅ `motion` : animations (apparition, toucher, cascade, pulsation depuis l'étape 14) et tokens `motion` ([document 19](19-animations.md)) | `Base`, `Tokens` | après 3 |
| ✅ `SCHEMA_VERSION = "0.2"` + `upgrade()` / `upgradeDesign()` (une `0.1` reste lisible) | `crates/validator`, `design.ts` | après 3 |

Les versions (8), propositions (13) et contrats (20) restent **hors du format de design** (pour l'étape 8 ✅ : dans la base du serveur), pour que Claude Code lise toujours un fichier simple.

## Parcours des données : quatre flux clés

### Import du vrai projet (étape 6)

Claude Code lit le projet, WordMobile ne fait que recevoir.

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Développeur
    participant CC as Claude Code
    participant P as Projet mobile
    participant M as wordmobile mcp
    participant C as core
    participant E as Éditeur

    Dev->>CC: « Envoie le thème et les composants de ce projet à WordMobile »
    CC->>P: lit le thème, les polices, les composants
    CC->>M: push_project_theme(tokens)
    M->>C: valider puis enregistrer project/theme
    CC->>M: push_project_components(liste)
    M->>C: enregistrer project/components
    C-->>E: le dossier a changé
    E-->>Dev: palette et tokens du vrai projet disponibles
```

### Aller-retour avec le code (étape 7)

> ✅ Fait autrement que ce schéma d'origine : la comparaison se fait dans le navigateur, élément par élément, et l'image est envoyée par un lien à usage unique. Voir le [document 23](23-comparer-ecran-reel.md).

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Développeur
    participant CC as Claude Code
    participant M as wordmobile mcp
    participant C as core
    participant E as Éditeur

    Dev->>CC: « Applique l'écran Accueil »
    CC->>M: get_screen + get_tokens + get_screenshot
    CC->>CC: écrit le code, lance l'app, prend une capture
    CC->>M: push_implementation_screenshot("home", png)
    M->>C: enregistrer implementation/home.png
    C->>C: comparer à screenshots/home.png
    C-->>E: différences détectées
    E-->>Dev: vue côte à côte, zones différentes surlignées
```

Comparer deux captures est le point le plus incertain de l'architecture : les polices et le rendu diffèrent entre le navigateur et le téléphone. Les tolérances ont été fixées à l'étape 7 sur les captures des deux démos ([document 23](23-comparer-ecran-reel.md#comment-la-comparaison-marche)).

### Mode révisions (étape 13)

Il existe ✅, entièrement dans l'éditeur : voir [le document 32](32-relire.md). Le schéma ci-dessous est le plan d'origine.

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Développeur
    participant E as Éditeur
    participant S as wordmobile serve
    participant A as ai
    participant C as core

    Dev->>E: sélectionne une zone, « rends-la plus moderne »
    E->>S: demande + sous-arbre sélectionné
    S->>A: restyle ciblé (étape 4)
    A-->>S: nouveau sous-arbre validé
    S->>C: diff(ancien, nouveau) → liste de changements
    C-->>E: changements « proposés »
    E-->>Dev: barré / surligné, comme dans Word
    loop pour chaque changement
        Dev->>E: accepter ou refuser
    end
    E->>S: décisions
    S->>C: appliquer les acceptés
    S->>A: mémoriser acceptés / refusés (étape 15)
```

Le mode révisions réutilise le diff d'arbres de l'historique (8), écrit en TypeScript dans l'éditeur (`apps/editor/src/model/history.ts`). L'aller-retour (7), lui, compare des images.

### Aperçu et dictée sur téléphone (étapes 11 et 18)

L'aperçu existe ✅, avec un lien par le serveur au lieu du réseau local et une lecture chaque seconde au lieu d'un WebSocket : voir [le document 27](27-apercu-telephone.md). La dictée existe aussi ✅ : le navigateur transcrit, et l'éditeur ouvert fait la demande à l'IA ([document 38](38-dictee-vocale.md)). Le schéma ci-dessous est le plan d'origine.

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Développeur
    participant E as Éditeur
    participant S as wordmobile serve
    participant T as Téléphone (apps/preview)
    participant A as ai

    Dev->>E: « Aperçu sur téléphone »
    E->>S: ouvrir une session d'aperçu
    S-->>E: QR code (adresse locale + jeton)
    Dev->>T: scanne le QR code
    T->>S: connexion WebSocket avec le jeton
    loop à chaque modification
        E->>S: design modifié
        S-->>T: nouvel écran
    end
    Dev->>T: dicte « ajoute un bouton de partage »
    T->>T: transcription (méthode à choisir)
    T->>S: texte
    S->>A: modification demandée
    A-->>S: écran mis à jour
    S-->>E: écran mis à jour
    S-->>T: écran mis à jour
```

## Frontières de sécurité

| Frontière | Risque | Règle |
| --- | --- | --- |
| Navigateur ↔ serveur local | Une page web malveillante appelle `localhost` | Écouter sur `127.0.0.1` ; jeton de session ; vérifier l'origine |
| Téléphone ↔ serveur local (11, 18) | Quelqu'un d'autre sur le Wi-Fi | Aperçu désactivé par défaut ; jeton dans le QR code ; expiration de la session |
| Serveur ↔ API Claude | Fuite de la clé | Clé uniquement dans `wordmobile serve`, jamais envoyée à l'éditeur ni au téléphone |
| Claude Code ↔ `push_*` | Données mal formées ou énormes | Validation par le schéma, limites de taille et de profondeur |
| Texte importé (prompt 17, capture 16) ↔ Claude Code | Injection de prompt | Traité comme du contenu à dessiner, jamais comme des ordres ; le développeur relit le code produit |
| Notes (9) ↔ Claude Code | Une note d'un coéquipier demande autre chose qu'un changement de design | Suivies seulement pour l'aspect et le comportement de leur élément ; toute autre demande est refusée et signalée ([document 25](25-notes.md#sécurité)) |
| Données réelles (19) | Données privées dans un dépôt public | ✅ Sur le serveur, à côté du design, pour l'équipe du projet ; jamais dans ce dépôt ([document 39](39-donnees-reelles.md)) |
| Photos et voix (16, 18) | Envoi à un service externe | Le dire clairement dans l'interface avant l'envoi. Voix : transcrite par le navigateur, WordMobile ne reçoit que le texte |

## Ordre de construction

Les dépendances imposent cet ordre de création des modules :

```mermaid
flowchart LR
    S["schema ✅"] --> C["core"]
    C --> SV["server<br/>(mcp puis serve)"]
    SV --> E["editor"]
    S --> A["ai"]
    A --> SV
    E --> P["preview"]
```

`core` vient juste après le schéma : l'éditeur et le serveur MCP en dépendent tous les deux. Proposition : le créer pendant l'étape 2 avec le stockage, puis y ajouter le brief à l'étape 3.

## Décisions encore ouvertes

| Question | À trancher à l'étape |
| --- | --- |
| Premières technos prises en charge (voir doc 12) | 3 |
| App web locale ou app bureau (Tauri) | 2 |
| ~~Méthode de comparaison de captures et tolérance~~ : ✅ élément par élément, dans le navigateur ([document 23](23-comparer-ecran-reel.md)) | 7 |
| ~~Méthode de transcription de la voix~~ : ✅ celle du navigateur ([document 38](38-dictee-vocale.md)) | 18 |
| ~~Forme exacte des changements « proposés »~~ : ✅ deux arbres, avant et proposé, hors du design ([document 32](32-relire.md)) | 13 |
