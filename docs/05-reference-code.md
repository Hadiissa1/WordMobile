# 5. Référence du code

Ce document parcourt le code TypeScript de `packages/schema/src/` (304 lignes), fichier par fichier, dans l'ordre des dépendances. Le validateur Rust (`crates/validator`, fondation F1) est décrit à part dans [le validateur Rust](14-validateur-rust.md) ; ses fichiers sont listés [en fin de document](#validateur-rust-crates).

## tokens.ts

Les briques de base : les valeurs de thème et les références vers elles.

| Symbole | Ligne | Rôle |
| --- | --- | --- |
| `TokenName` | 4 | Nom de token : lettres, chiffres, `_` et `-` |
| `TokenRef` | 7 | Chaîne de la forme `groupe.clé` avec groupe ∈ `color`, `space`, `radius`, `font` |
| `ColorRef`, `SizeRef`, `FontRef` | 14–18 | Références d'un groupe précis : `color.*` ; `space.*` ou `radius.*` ; `font.*` |
| `HexColor` | 23 | Hex à 3, 6 ou 8 chiffres |
| `ColorValue` | 26 | `ColorRef` **ou** `HexColor` |
| `SizeValue` | 29 | `SizeRef` **ou** nombre ≥ 0 |
| `FontVariant` | 31 | `size`, `weight` (100 à 900 par pas de 100), `lineHeight` optionnel |
| `Tokens` | 37 | Le thème complet : `color`, `space`, `radius`, `font`, `dark` optionnel (couleurs hex) |

Tous les objets sont **stricts** (`z.strictObject`) : un champ inconnu est refusé.

`TokenRef` ne vérifie que la **forme** (`color.xyz`). Savoir si `xyz` existe est le travail de `validateDesign`, car il faut connaître les tokens du design.

## elements.ts

Les éléments d'interface.

| Symbole | Ligne | Rôle |
| --- | --- | --- |
| `Spacing` (interne) | 4 | Marge ou padding : une valeur unique, ou un objet `x`, `y`, `top`, `right`, `bottom`, `left` |
| `Style` | 10 | Style visuel commun, tous les champs optionnels (`.partial()`) |
| `TextVariant` (interne) | 44 | Variante de texte : `FontRef` uniquement |
| `Layout` (interne) | 29 | Champs Flexbox des conteneurs : `gap`, `align`, `justify`, `scroll` |
| `Base` (interne) | 36 | Champs communs : `id`, `role`, `style` |
| `TextEl` … `TabBarEl` | 46–57 | Un schéma Zod par type d'élément feuille |
| `Element` (type TS) | 59 | Union TypeScript de tous les éléments |
| `Container` (interface) | 69 | Type TypeScript des conteneurs, écrit à la main |
| `Element` (schéma Zod) | 81 | Union discriminée par `type`, en `z.lazy` pour permettre la récursion |
| `ContainerEl` | 85 | Schéma Zod des conteneurs, avec `children: z.array(Element)` |
| `ELEMENT_TYPES` | 92 | Liste des 16 types, pour l'éditeur (palette) 🔜 |

### Pourquoi `z.lazy` et une interface écrite à la main

Un conteneur contient des éléments, qui peuvent être des conteneurs. TypeScript ne peut pas déduire un type récursif d'un schéma Zod. Le code déclare donc le type `Container` à la main (ligne 69), puis annote le schéma `Element: z.ZodType<Element>` (ligne 81). `z.lazy` retarde l'évaluation pour que `ContainerEl`, défini plus bas, soit disponible.

Conséquence : **toute modification de `ContainerEl` doit être reportée dans l'interface `Container`**, sinon les deux divergent. Le compilateur signale la plupart des écarts, pas tous (voir [problèmes connus](07-qualite-tests-securite.md#problèmes-connus)).

## design.ts

Le niveau document.

| Symbole | Ligne | Rôle |
| --- | --- | --- |
| `DEVICES` | 5 | Appareils supportés et leurs dimensions |
| `Screen` | 10 | Un écran : `id`, `name`, `device`, `theme`, `root` |
| `SCHEMA_VERSION` | 20 | `"0.2"` (version actuelle) ; `SUPPORTED_VERSIONS` = `["0.1", "0.2"]` et `upgradeDesign()` juste après |
| `Design` | 29 | Le fichier complet : `version`, `project`, `tokens`, `screens`, `brief` |

Les valeurs acceptées pour `device` sont tirées des clés de `DEVICES` : ajouter un appareil à `DEVICES` suffit à l'autoriser.

## validate.ts

La logique métier : tout ce que le schéma seul ne peut pas vérifier.

| Symbole | Ligne | Exportée | Rôle |
| --- | --- | --- | --- |
| `Issue` | 5 | oui | `{ path, message }` : un problème localisé |
| `ValidationResult` | 10 | oui | `{ ok: true, design }` ou `{ ok: false, issues }` |
| `walk` | 15 | oui | Parcours en profondeur d'un arbre d'éléments, avec le chemin JSON de chaque nœud |
| `TOKEN_RE` | 20 | non | Expression régulière d'une référence de token |
| `tokenExists` | 22 | non | Vrai si la référence existe dans les tokens du design |
| `tokenFields` | 45 | non | Collecte les seules valeurs qui peuvent être des tokens (styles, `gap`, `variant` de texte, `size` d'icône) avec leur chemin |
| `checkScreen` | 65 | non | Applique les règles de cohérence à un écran |
| `formatPath` | 81 | non | Écrit les chemins comme le validateur Rust : `screens[1].root.gap` |
| `validateDesign` | 96 | oui | Point d'entrée : structure, puis cohérence (dont couleurs sombres reliées) |

### `validateDesign(input: unknown): ValidationResult`

L'entrée est `unknown` : la fonction accepte n'importe quoi (JSON lu sur disque, réponse de l'IA) et ne fait confiance à rien.

```ts
import { validateDesign } from "@wordmobile/schema";

const r = validateDesign(JSON.parse(texte));
if (r.ok) {
  r.design.screens; // typé : Screen[]
} else {
  for (const i of r.issues) console.log(i.path, i.message);
  // screens[1].root.gap  token inconnu : space.42
}
```

Le type de retour est une union discriminée sur `ok` : après `if (r.ok)`, TypeScript sait que `r.design` existe.

### `walk(el, visit, path = "root")`

Utilitaire réutilisable en TypeScript, par exemple pour retrouver un élément par id ou compter les éléments.

```ts
import { walk } from "@wordmobile/schema";

walk(screen.root, (el, path) => {
  if (el.type === "button") console.log(path, el.label);
});
// root.children[4]  Se connecter
// root.children[5]  Créer un compte
```

### Comment `tokenExists` résout une référence

```ts
tokenExists(tokens, "color.primary") // "primary" in tokens.color
tokenExists(tokens, "space.4")       // "4" est un index simple et 4 < tokens.space.length ("04" refusé)
tokenExists(tokens, "font.title")    // "title" in tokens.font.variants
tokenExists(tokens, "#FF6B00")       // true : ce n'est pas une référence
```

## index.ts

Le point d'entrée du package : réexporte les quatre fichiers et ajoute `designJsonSchema()`, qui convertit le schéma `Design` en JSON Schema (draft 2020-12) avec `z.toJSONSchema`.

## Autres fichiers

| Fichier | Rôle |
| --- | --- |
| `packages/schema/scripts/export-json-schema.mjs` | Écrit `schema/wordmobile.schema.json` à partir de `dist/` (il faut compiler d'abord ; le script `json-schema` le fait) |
| `packages/schema/test/validate.test.ts` | Les 10 tests d'origine (voir [tests](07-qualite-tests-securite.md#tests)) |
| `packages/schema/test/conformance.test.ts` | Joue les 54 cas partagés de `conformance/cases.json` |
| `packages/schema/package.json` | Scripts `build`, `typecheck`, `test`, `json-schema` ; dépend de `zod` |
| `examples/shopyline.wordmobile.json` | Design de référence : écran `home` (iPhone 15) et `login` (Pixel 8), thème clair + surcharges sombres |
| `schema/wordmobile.schema.json` | Généré. Ne pas modifier à la main : relancer le script |
| `tsconfig.base.json` | `strict: true`, `module: NodeNext`, `target: ES2022` |

## Validateur Rust (crates)

| Fichier | Rôle |
| --- | --- |
| `Cargo.toml` (racine) | Espace de travail Rust : `crates/validator`, `crates/validator-wasm`, `crates/profiles` et `crates/server` |
| `crates/validator/src/lib.rs` | API publique : `validate_json`, `validate_value`, `parse_design`, `parse_valid_value_with`, `Issue`, `Code`, `Report` |
| `crates/validator/src/rules.rs` | Toutes les règles, en une passe sur la valeur JSON |
| `crates/validator/src/limits.rs` | `Limits` : taille, profondeur, nombre d'éléments, longueur des textes |
| `crates/validator/src/model.rs` | Types Rust du format (pour le serveur), avec `Element::walk` non récursif |
| `crates/validator/tests/conformance.rs` | Joue `conformance/cases.json` |
| `crates/validator/tests/robustness.rs` | Limites et tests aléatoires (proptest) |
| `crates/validator-wasm/src/lib.rs` | Fonctions `validate` et `schemaVersion` exportées vers JavaScript |
| `crates/validator-wasm/build.sh` | Compile le module WebAssembly dans `crates/validator-wasm/pkg/` |
| `crates/validator-wasm/test/conformance.mjs` | Joue les cas partagés sur le module WebAssembly |
| `conformance/cases.json`, `conformance/cases.mjs` | Les cas partagés et leur chargeur JavaScript |
| `fuzz/fuzz_targets/validate_json.rs` | Cible de fuzzing (`cargo +nightly fuzz run validate_json`) |
| `crates/server/` | Serveur Rust (F2 à F5) : API Axum sur PostgreSQL ; `src/telemetry.rs` pour les journaux, traces et métriques (F5). Détail fichier par fichier dans [le serveur et l'API](15-serveur-api.md#organisation-du-code) |
| `crates/server/src/mcp/` | Serveur MCP (étape 3) : transport, six outils en lecture seule, brief. Voir [le serveur MCP](18-serveur-mcp.md#organisation-du-code) |
| `crates/server/src/ai/` | IA (étape 4) : `claude.rs` (appel HTTP à l'API Claude, nouveaux essais), `task.rs` (consignes, lecture et vérification de la réponse), `mod.rs` (réglages, workers, disjoncteur). Voir [l'IA](20-ia.md) |
| `apps/editor/src/model/ai.ts`, `apps/editor/src/ui/AiPanel.tsx` | Éditeur, étape 4 : demande minimale, application de la proposition au design actuel, onglet IA |
| `crates/server/tests/mcp.rs` | Tests d'intégration du serveur MCP |
| `crates/profiles/` | Format et vérification des profils de cible ; `targets/react-native.json` et `targets/flutter.json` |
| `crates/server/migrations/` | Schéma PostgreSQL versionné |
| `crates/server/tests/api.rs` | 28 tests d'intégration contre un vrai PostgreSQL |
| `docker-compose.yml` | PostgreSQL et Redis locaux pour développer et tester |
| `crates/server/tests/deploy.rs` | Contrôles de démarrage face aux droits par défaut de Supabase (F5) |
| `Dockerfile`, `.dockerignore` | Image du serveur (distroless, sans droits root) (F5) |
| `render.yaml` | Blueprint Render : service web + Key Value (F5) |
| `scripts/backup.sh`, `scripts/restore-check.sh` | Sauvegarde et restauration vérifiée (F5) |
| `deny.toml` | Règles de cargo-deny : failles, licences, sources (F5) |
| `.github/workflows/backup.yml`, `codeql.yml`, `.github/dependabot.yml` | Sauvegarde nocturne chiffrée, CodeQL, mises à jour (F5) |
| `.github/workflows/ci.yml` | CI : Rust, serveur + PostgreSQL + Redis, audit des dépendances, image Docker, sauvegarde et restauration, WebAssembly, TypeScript, JSON Schema à jour, éditeur web (tests + bout en bout) |

## Éditeur web (apps/editor, étape 2)

Détail fichier par fichier dans [l'éditeur](17-editeur.md#organisation-du-code). En bref : `src/model/` (logique pure : arbre, historique, palette, préréglages, tokens), `src/render/` (aperçu), `src/validator/` (validateur WASM), `src/api/` (client de l'API), `src/auth/` (Supabase ou jeton, consentement OAuth), `src/ui/` (interface React, dont `ConsentPage.tsx` pour l'étape 3), `test/` (Vitest), `e2e/` (Chromium + serveur réel ; `mcp.e2e.mjs` avec les SDK MCP officiels). `crates/server/tests/cors.rs` teste les règles CORS ajoutées au serveur.
