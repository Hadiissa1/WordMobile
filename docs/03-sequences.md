# 3. Diagrammes de séquence

Quatre fonctionnalités principales. Les deux premières existent et suivent le code réel. Les deux dernières sont prévues et suivent le plan technique ; elles décrivent le comportement visé, pas du code écrit.

## 3.1 Valider un design ✅

Fonction : `validateDesign(input)` dans `packages/schema/src/validate.ts`. Elle travaille en deux passes : la structure d'abord (Zod), la cohérence ensuite (ids et tokens).

```mermaid
sequenceDiagram
    autonumber
    participant C as Appelant<br/>(test, éditeur 🔜, MCP 🔜)
    participant V as validateDesign
    participant Z as Design.safeParse<br/>(Zod)
    participant S as checkScreen
    participant W as walk

    C->>V: validateDesign(objet inconnu)
    V->>Z: safeParse(input)
    alt structure invalide
        Z-->>V: success: false + erreurs Zod
        V-->>C: { ok: false, issues } (chemins Zod)
    else structure valide
        Z-->>V: success: true + Design typé
        loop pour chaque écran
            V->>V: id d'écran déjà vu ? → Issue
            V->>S: checkScreen(écran, index, tokens, issues)
            S->>W: walk(écran.root, visit)
            loop pour chaque élément (profondeur d'abord)
                W->>S: visit(élément, chemin)
                S->>S: id déjà vu dans l'écran ? → Issue
                S->>S: chaînes "color.x", "space.n"… résolues ? → Issue
                S->>S: tabbar.active < nombre d'onglets ? → Issue
            end
        end
        alt aucune Issue
            V-->>C: { ok: true, design, issues: [] }
        else au moins une Issue
            V-->>C: { ok: false, issues }
        end
    end
```

À noter : si la structure est invalide, la seconde passe n'est pas exécutée. Un design avec à la fois un type inconnu et un token inconnu ne remonte donc d'abord que l'erreur de structure.

## 3.2 Générer le JSON Schema ✅

Commande : `pnpm --filter @wordmobile/schema json-schema`.

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Développeur
    participant P as pnpm
    participant T as tsc
    participant S as export-json-schema.mjs
    participant F as designJsonSchema()<br/>(src/index.ts)

    Dev->>P: pnpm --filter @wordmobile/schema json-schema
    P->>T: tsc -p tsconfig.json
    T-->>P: dist/*.js compilés
    P->>S: node scripts/export-json-schema.mjs
    S->>F: designJsonSchema()
    F->>F: z.toJSONSchema(Design, { unrepresentable: "any", reused: "ref" })
    F-->>S: objet JSON Schema
    S->>S: écrit schema/wordmobile.schema.json
    S-->>Dev: "JSON Schema écrit dans …"
```

L'option `reused: "ref"` factorise les sous-schémas répétés (comme `Style`) avec des `$ref`. Le fichier passe ainsi d'environ 115 Ko à environ 16 Ko.

## 3.3 Appliquer un écran avec Claude Code 🔜

Comportement visé à l'étape 3. Aucun code n'existe encore pour cette séquence. Dans la version produit, `get_screen` renvoie aussi le profil de la techno visée (React Native ou Flutter d'abord) et le profil du projet : voir [Un outil universel](12-universel-cibles-et-adaptateurs.md).

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Développeur
    participant CC as Claude Code
    participant M as Serveur MCP distant WordMobile 🔜<br/>(Rust, HTTP + OAuth)
    participant F as Designs enregistrés
    participant P as Projet (toute techno)

    Note over Dev,CC: Une fois : claude mcp add --transport http, puis /mcp
    Dev->>CC: « Applique l'écran Accueil de WordMobile »
    CC->>M: list_screens()
    M->>F: lit les designs
    M-->>CC: projets et écrans disponibles
    CC->>M: get_screen("home")
    M->>F: lit le design
    M->>M: validateDesign ✅
    M-->>CC: arbre JSON + brief
    CC->>M: get_tokens(projet)
    M-->>CC: couleurs, espacements, rayons, polices
    CC->>M: get_screenshot("home")
    M-->>CC: image PNG de l'écran
    CC->>P: lit le thème et les composants existants
    CC->>CC: relie tokens WordMobile ↔ thème du projet
    CC->>P: crée / modifie les composants
    CC-->>Dev: résumé des fichiers modifiés
```

## 3.4 Générer un écran avec l'IA 🔜

Comportement visé à l'étape 4. Aucun code n'existe encore pour cette séquence.

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Développeur
    participant E as Éditeur 🔜
    participant L as Serveur WordMobile 🔜<br/>(API + workers IA, Rust)
    participant A as API Claude
    participant V as validateDesign ✅

    Dev->>E: « Génère un écran de panier »
    E->>L: demande + design actuel (tokens)
    Note over L: La clé API reste côté serveur,<br/>jamais dans le navigateur, l'appel passe par une file
    L->>A: prompt + JSON Schema (sortie structurée)
    A-->>L: JSON
    L->>V: validateDesign(JSON)
    alt valide
        V-->>L: ok: true
        L-->>E: nouvel écran
        E-->>Dev: écran affiché, modifiable à la main
    else invalide
        V-->>L: issues [{ path, message }]
        L->>A: nouvelle demande avec les erreurs
        A-->>L: JSON corrigé
    end
```

La boucle de correction réutilise les messages `{ path, message }` produits par `validateDesign`, qui existent déjà.
