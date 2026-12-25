# 8. Guide du nouveau développeur

Objectif : en une heure, installer le projet, comprendre le code existant et faire une première modification.

## 1. Installer (5 minutes)

Prérequis : Node.js 22 et pnpm 10.

```bash
git clone https://github.com/Hadiissa1/WordMobile.git
cd WordMobile
git checkout step-1-schema      # tant que l'étape 1 n'est pas fusionnée dans main
pnpm install
pnpm test                        # doit afficher : Tests 10 passed (10)
pnpm typecheck                   # ne doit rien afficher d'autre que la commande
```

## 2. Comprendre (30 minutes)

Lire dans cet ordre :

1. **[Vue d'ensemble](01-vue-d-ensemble.md)** : le pourquoi et l'état du projet.
2. **`examples/shopyline.wordmobile.json`** : un vrai design. Repérer les tokens en haut, puis l'écran `login` (le plus court), et suivre chaque `"color.xxx"` jusqu'à sa valeur dans `tokens.color`.
3. **`packages/schema/src/tokens.ts` → `elements.ts` → `design.ts`** : le schéma qui décrit ce fichier, du plus petit au plus grand.
4. **`packages/schema/src/validate.ts`** : les règles que le schéma ne peut pas exprimer. Suivre le [diagramme de séquence 3.1](03-sequences.md#31-valider-un-design-) en lisant le code.
5. **`packages/schema/test/validate.test.ts`** : chaque test montre une règle en action.

Exercice pour vérifier sa compréhension : dans l'exemple, remplacer `"gap": "space.4"` de l'écran `login` par `"space.7"`, puis relancer `pnpm test`. Le premier test doit échouer avec `token inconnu : space.7`, car l'échelle n'a que 7 valeurs (index 0 à 6). Annuler ensuite le changement.

## 3. Les commandes

| Commande | Où | Effet |
| --- | --- | --- |
| `pnpm install` | racine | Installe tout le monorepo |
| `pnpm test` | racine | Lance les tests de tous les packages |
| `pnpm typecheck` | racine | Vérifie les types sans compiler |
| `pnpm build` | racine | Construit l'éditeur prêt à mettre en ligne, dans `apps/editor/dist` |
| `pnpm --filter @wordmobile/schema json-schema` | racine | Régénère `schema/wordmobile.schema.json` |
| `pnpm vitest` | `packages/schema` | Tests en mode surveillance pendant le développement |
| `cargo test` | racine | Tests du validateur Rust (cas partagés, limites, tests aléatoires) |
| `cargo clippy --all-targets -- -D warnings` | racine | Vérifications Rust strictes (comme la CI) |
| `./crates/validator-wasm/build.sh` | racine | Compile le module WebAssembly (voir [le validateur Rust](14-validateur-rust.md#commandes)) |
| `node --test crates/validator-wasm/test/conformance.mjs` | racine | Joue les cas partagés sur le module WebAssembly |

## 4. Exemple complet : ajouter un type d'élément

Cas réel : ajouter un interrupteur (`switch`). Cette modification a été essayée sur une copie du dépôt avant F1 : la compilation passe et 11 tests sur 11 sont verts.

> **Depuis F1**, le format est aussi validé en Rust. Un nouveau type d'élément doit donc **aussi** être ajouté dans `crates/validator` : la liste `ELEMENT_TYPES` (`lib.rs`), les champs permis et leurs règles (`rules.rs`, fonction `element`), et le type Rust (`model.rs`, enum `Element`). Ajouter ensuite un cas dans `conformance/cases.json`. Voir [Ajouter une règle](14-validateur-rust.md#ajouter-une-règle).

**Étape 1 : le schéma** dans `packages/schema/src/elements.ts`, à côté des autres feuilles :

```ts
export const SwitchEl = z.strictObject({ ...Base, type: z.literal("switch"), label: z.string(), on: z.boolean().optional() });
```

**Étape 2 : le type TypeScript** `Element` (ligne 59), ajouter une ligne :

```ts
  | z.infer<typeof SwitchEl>
```

**Étape 3 : l'union Zod** (ligne 81), ajouter `SwitchEl` à la liste :

```ts
z.discriminatedUnion("type", [TextEl, ButtonEl, InputEl, ImageEl, IconEl, HeaderEl, TabBarEl, SwitchEl, ContainerEl])
```

**Étape 4 : la liste** `ELEMENT_TYPES` (ligne 92), ajouter `"switch"`.

**Étape 5 : un test** dans `packages/schema/test/validate.test.ts` :

```ts
describe("élément switch", () => {
  it("accepte un interrupteur", () => {
    const d = load();
    d.screens[1].root.children.push({ id: "remember", type: "switch", label: "Se souvenir de moi", on: true });
    expect(validateDesign(d).ok).toBe(true);
  });
});
```

**Étape 6 : régénérer le JSON Schema** avec `pnpm --filter @wordmobile/schema json-schema`, puis commiter le fichier.

Côté Rust, l'ajouter aussi à `ELEMENT_TYPES` et aux règles de `crates/validator`, puis **une correspondance dans chaque profil de cible** (`crates/profiles/targets/react-native.json` et `flutter.json`, partie `elements`) : les tests des profils échouent tant qu'une techno ne sait pas l'écrire (voir [le serveur MCP](18-serveur-mcp.md#les-profils-de-cible)).

Pour qu'il apparaisse dans l'éditeur, ajouter aussi une entrée dans `apps/editor/src/model/catalog.ts` (nom, nom anglais, mots-clés, fabrication) et son rendu dans `apps/editor/src/render/Renderer.tsx` ; le test de la palette vérifie que l'élément posé est accepté par le validateur Rust. Voir [l'éditeur](17-editeur.md#la-palette-déléments).

Oublier l'étape 2 ou 3 provoque une erreur de compilation. Oublier l'étape 4 ne provoque **aucune** erreur, mais l'élément manquera dans la palette de l'éditeur. C'est le problème connu n° 4 de la [page qualité](07-qualite-tests-securite.md#4-type-container-écrit-en-double).

## 5. Autres modifications courantes

| Je veux… | Fichier | Attention |
| --- | --- | --- |
| Ajouter un appareil | `design.ts`, objet `DEVICES` | Rien d'autre à changer : `Screen.device` lit les clés |
| Ajouter une propriété de style | `elements.ts`, objet `Style`, **et** `crates/validator` (`rules.rs`, fonction `style` ; `model.rs`, `Style`), **et** `STYLE_KEYS` + chaque profil de `crates/profiles` | Si elle accepte des tokens, utiliser `ColorValue` ou `SizeValue`, et l'ajouter à `tokenFields` dans `validate.ts` |
| Ajouter un groupe de tokens (ex. `shadow`) | `tokens.ts` (`Tokens` et la regex de `TokenRef`), `validate.ts` (`TOKEN_RE` et `tokenExists`) **et** `crates/validator/src/rules.rs` (`TOKEN_GROUPS`, `TokenTable`) | Les règles existent en plusieurs exemplaires : les cas partagés de `conformance/cases.json` vérifient qu'ils restent d'accord |
| Ajouter une techno (profil de cible) | un fichier `crates/profiles/targets/<id>.json` et une ligne dans `BUILTIN_SOURCES` (`crates/profiles/src/lib.rs`) | Le profil doit couvrir chaque élément, variante, règle de mise en page et style ; `cargo test -p wordmobile-profiles` le vérifie |
| Ajouter une règle de cohérence | `crates/validator/src/rules.rs` puis `validate.ts` (`checkScreen`) | Toujours remplir `path` (et en Rust un `Code`) pour que l'erreur soit localisable |
| Changer le format de façon incompatible | `design.ts`, `SCHEMA_VERSION` | Prévoir une migration des fichiers existants |

## 6. Règles de l'équipe

- **Une branche par changement**, jamais de commit direct sur `main`.
- **Tests et types verts** avant de pousser : `pnpm test && pnpm typecheck && cargo test`.
- **Un test par règle** : partir de l'exemple, modifier une seule chose.
- **Messages d'erreur et documentation en français**, noms de code en anglais (comme le code existant).
- **Ne jamais modifier `schema/wordmobile.schema.json` à la main.**
- **Dépôt public** : aucun secret, aucune clé API, aucun fichier `.env` dans les commits.

## 7. Où aller ensuite

La fondation **F1** est faite : le validateur Rust (`crates/validator`), compilé aussi en WebAssembly. Pour changer une règle du format, suivre [Ajouter une règle](14-validateur-rust.md#ajouter-une-règle) : la règle va d'abord en Rust, avec un cas dans `conformance/cases.json`, puis est reportée dans `packages/schema` tant que la référence TypeScript existe.

Les fondations **F2** et **F3** sont faites : le serveur (`crates/server`), avec comptes OIDC, invitations et sécurité au niveau des lignes. Pour le lancer en local et lancer ses tests (il faut un PostgreSQL, par exemple `docker compose up -d`), voir [le serveur et l'API](15-serveur-api.md#lancer-en-local). F4 (limites partagées, journal d'audit, secrets) et F5 (image Docker, mise en ligne, observabilité, sauvegardes) sont faites aussi : voir [mise en ligne](16-mise-en-ligne.md). Pour construire l'image en local : `docker build -t wordmobile-server .`. La prochaine étape est **l'éditeur (étape 2)**.
