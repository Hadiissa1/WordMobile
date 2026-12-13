# 2. Architecture

> Ce document décrit **le code actuel (étape 1)** et le **plan initial local** du prototype. L'architecture de référence est désormais : [Architecture produit](11-architecture-produit.md) (serveur Rust, PostgreSQL, sécurité), [Un outil universel](12-universel-cibles-et-adaptateurs.md) (toutes les technos) et [Architecture cible](10-architecture-cible.md) (où vit chaque fonction).

## Principe

WordMobile sépare strictement **l'espace d'essai** (l'éditeur et ses fichiers) et **le projet réel** (l'app mobile). Le seul pont entre les deux est Claude Code, qui lit les designs via un serveur MCP (prévu local dans le plan initial ; ✅ il existe aujourd'hui dans le serveur Rust hébergé, voir [le serveur MCP](18-serveur-mcp.md)). Le format de design (`packages/schema`) est le contrat partagé par toutes les pièces.

## Architecture globale

Traits pleins : existe. Pointillés : prévu.

```mermaid
flowchart LR
    subgraph WM["WordMobile (sur la machine du développeur)"]
        direction LR
        EDITOR["Éditeur<br/>apps/editor<br/>✅ Existe"]
        AI["Module IA<br/>packages/ai<br/>🔜 Prévu"]
        SCHEMA["Format de design<br/>packages/schema<br/>✅ Existe"]
        FILES[("Fichiers .wordmobile.json<br/>~/WordMobile/<br/>✅ format existe")]
        MCP["Serveur MCP local<br/>packages/mcp-server<br/>🔜 Prévu"]
    end

    CLAUDEAPI["API Claude<br/>(Anthropic)"]
    CC["Claude Code"]
    APP["Projet mobile<br/>ex. ShopyLine"]

    EDITOR -.->|"enregistre"| FILES
    EDITOR -.->|"demande génération / restyle"| AI
    AI -.->|"prompt + JSON Schema"| CLAUDEAPI
    CLAUDEAPI -.->|"JSON conforme"| AI
    AI -.->|"valide avec"| SCHEMA
    EDITOR -.->|"valide avec"| SCHEMA
    MCP -.->|"lit"| FILES
    MCP -.->|"valide avec"| SCHEMA
    CC -.->|"outils MCP"| MCP
    CC -.->|"écrit le code"| APP

    style SCHEMA stroke-width:3px
    style EDITOR stroke-dasharray: 5 5
    style AI stroke-dasharray: 5 5
    style MCP stroke-dasharray: 5 5
```

Points clés :

- **Rien n'écrit dans le projet mobile sauf Claude Code**, et seulement quand le développeur le lui demande.
- **Tout passe par `packages/schema`** : l'éditeur, l'IA et le serveur MCP valident les designs avec la même fonction `validateDesign`.
- **Plan initial : pas de serveur distant, pas de base de données.** Ce choix est remplacé par la version produit hébergée (PostgreSQL, serveur Rust), décrite dans [Architecture produit](11-architecture-produit.md).

## Diagramme des composants

Ce diagramme montre ce que chaque composant expose et utilise.

```mermaid
flowchart TB
    subgraph schema["packages/schema ✅"]
        direction TB
        TOK["tokens.ts<br/>TokenRef, ColorValue, SizeValue, Tokens"]
        ELT["elements.ts<br/>Style, 11 types d'éléments, Element"]
        DES["design.ts<br/>DEVICES, Screen, Design"]
        VAL["validate.ts<br/>validateDesign, walk"]
        IDX["index.ts<br/>exports + designJsonSchema"]
        TOK --> ELT --> DES --> VAL
        TOK & ELT & DES & VAL --> IDX
    end

    SCRIPT["scripts/export-json-schema.mjs ✅"]
    JSONSCHEMA[("schema/wordmobile.schema.json ✅")]
    TESTS["test/validate.test.ts ✅"]
    EXAMPLE[("examples/shopyline.wordmobile.json ✅")]

    IDX --> SCRIPT --> JSONSCHEMA
    TESTS --> IDX
    TESTS --> EXAMPLE

    EDITOR["apps/editor ✅"]
    MCPS["packages/mcp-server 🔜"]
    AIP["packages/ai 🔜"]
    EDITOR -.-> IDX
    MCPS -.-> IDX
    AIP -.-> IDX
    AIP -.->|"contrat de sortie"| JSONSCHEMA

    style EDITOR stroke-dasharray: 5 5
    style MCPS stroke-dasharray: 5 5
    style AIP stroke-dasharray: 5 5
```

Les flèches dans `packages/schema` suivent les imports réels : `elements.ts` importe `tokens.ts`, `design.ts` importe les deux, `validate.ts` importe `design.ts`.

### Rôle de chaque composant

| Composant | État | Rôle |
| --- | --- | --- |
| `crates/server` | ✅ | Serveur Rust (F2 à F5, étape 3) : API HTTP Axum sur PostgreSQL, comptes, droits par équipe, designs validés et révisions, observabilité, et serveur MCP pour Claude Code. Voir [le serveur et l'API](15-serveur-api.md), [mise en ligne](16-mise-en-ligne.md) et [le serveur MCP](18-serveur-mcp.md) |
| `crates/profiles` | ✅ | Profils de cible React Native et Flutter (données vérifiées, embarquées dans le serveur) |
| `crates/validator` | ✅ | Validateur Rust du format (F1) : la source des règles, avec limites contre les fichiers piégés. Voir [le validateur Rust](14-validateur-rust.md) |
| `crates/validator-wasm` | ✅ | Le même validateur compilé en WebAssembly pour le navigateur |
| `conformance/` | ✅ | Cas de test partagés par Rust, WebAssembly et TypeScript |
| `packages/schema` | ✅ | Définit le format en TypeScript (types, JSON Schema), le valide ; référence de parité du validateur Rust |
| `examples/` | ✅ | Designs de référence, utilisés par les tests |
| `schema/wordmobile.schema.json` | ✅ | Le format en JSON Schema standard, pour l'IA et les outils externes |
| `apps/editor` | ✅ | App React : canevas téléphone, palette d'éléments, panneau de propriétés, tokens, annuler/rétablir, validateur WASM, enregistrement en ligne (voir [l'éditeur](17-editeur.md)) |
| `packages/ai` | 🔜 | Appelle l'API Claude, force une sortie conforme au JSON Schema |
| `packages/mcp-server` | remplacé | Plan initial (serveur local en TypeScript). Remplacé par le serveur MCP du serveur Rust (✅ `crates/server/src/mcp`) |

## Parcours des données

Un design passe par quatre états, du clic dans l'éditeur jusqu'au code du projet.

```mermaid
flowchart LR
    A["1. Saisie<br/>clic dans l'éditeur ✅<br/>ou réponse de l'IA 🔜"] --> B["2. Objet JavaScript<br/>non vérifié<br/>(unknown)"]
    B --> C{"3. validateDesign ✅<br/>structure + cohérence"}
    C -->|"ok: true"| D["Design typé<br/>enregistré en .wordmobile.json"]
    C -->|"ok: false"| E["Liste d'Issue<br/>{ path, message }"]
    E -->|"corrigé puis renvoyé"| B
    D --> F["4. Servi par MCP ✅<br/>JSON + tokens + brief + profil"]
    F --> G["Code du projet<br/>écrit par Claude Code"]
```

Exemple concret avec le code existant. Si l'IA ou un humain écrit `"bg": "color.secondary"` alors que le thème ne définit pas `secondary`, `validateDesign` renvoie :

```json
{
  "ok": false,
  "issues": [
    { "path": "screens[1].root.children[4].style.bg", "message": "token inconnu : color.secondary" }
  ]
}
```

Ce cas est couvert par le test « refuse une référence vers un token qui n'existe pas » dans `packages/schema/test/validate.test.ts`. Le chemin `path` permet à l'éditeur (🔜) de surligner l'élément fautif, et à l'IA (🔜) de corriger sa réponse.

## Organisation du dépôt

```
WordMobile/
├── package.json             Scripts racine : build, test, typecheck (pnpm -r)
├── pnpm-workspace.yaml      Déclare apps/* et packages/*
├── tsconfig.base.json       Options TypeScript communes (strict, NodeNext, ES2022)
├── packages/
│   └── schema/              ✅ Le format de design
│       ├── src/             tokens.ts, elements.ts, design.ts, validate.ts, index.ts
│       ├── test/            validate.test.ts
│       └── scripts/         export-json-schema.mjs
├── examples/                ✅ shopyline.wordmobile.json
├── schema/                  ✅ wordmobile.schema.json (généré, ne pas modifier à la main)
└── docs/                    Cette documentation
```

Le dossier `apps/` est déclaré dans `pnpm-workspace.yaml` mais n'existe pas encore : il accueillera l'éditeur à l'étape 2.
