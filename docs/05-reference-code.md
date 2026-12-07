# 5. Référence du code

Tout le code existant est dans `packages/schema/src/` (257 lignes). Ce document le parcourt fichier par fichier, dans l'ordre des dépendances.

## tokens.ts

Les briques de base : les valeurs de thème et les références vers elles.

| Symbole | Ligne | Rôle |
| --- | --- | --- |
| `TokenRef` | 4 | Chaîne de la forme `groupe.clé` avec groupe ∈ `color`, `space`, `radius`, `font` |
| `ColorValue` | 11 | `TokenRef` **ou** hex à 3, 6 ou 8 chiffres |
| `SizeValue` | 17 | `TokenRef` **ou** nombre ≥ 0 |
| `FontVariant` | 19 | `size`, `weight` (100 à 900 par pas de 100), `lineHeight` optionnel |
| `Tokens` | 25 | Le thème complet : `color`, `space`, `radius`, `font`, `dark` optionnel |

`TokenRef` ne vérifie que la **forme** (`color.xyz`). Savoir si `xyz` existe est le travail de `validateDesign`, car il faut connaître les tokens du design.

## elements.ts

Les éléments d'interface.

| Symbole | Ligne | Rôle |
| --- | --- | --- |
| `Spacing` (interne) | 4 | Marge ou padding : une valeur unique, ou un objet `x`, `y`, `top`, `right`, `bottom`, `left` |
| `Style` | 10 | Style visuel commun, tous les champs optionnels (`.partial()`) |
| `Layout` (interne) | 29 | Champs Flexbox des conteneurs : `gap`, `align`, `justify`, `scroll` |
| `Base` (interne) | 36 | Champs communs : `id`, `role`, `style` |
| `TextEl` … `TabBarEl` | 45–56 | Un schéma Zod par type d'élément feuille |
| `Element` (type TS) | 58 | Union TypeScript de tous les éléments |
| `Container` (interface) | 68 | Type TypeScript des conteneurs, écrit à la main |
| `Element` (schéma Zod) | 80 | Union discriminée par `type`, en `z.lazy` pour permettre la récursion |
| `ContainerEl` | 84 | Schéma Zod des conteneurs, avec `children: z.array(Element)` |
| `ELEMENT_TYPES` | 91 | Liste des 11 types, pour l'éditeur (palette) 🔜 |

### Pourquoi `z.lazy` et une interface écrite à la main

Un conteneur contient des éléments, qui peuvent être des conteneurs. TypeScript ne peut pas déduire un type récursif d'un schéma Zod. Le code déclare donc le type `Container` à la main (ligne 68), puis annote le schéma `Element: z.ZodType<Element>` (ligne 80). `z.lazy` retarde l'évaluation pour que `ContainerEl`, défini plus bas, soit disponible.

Conséquence : **toute modification de `ContainerEl` doit être reportée dans l'interface `Container`**, sinon les deux divergent. Le compilateur signale la plupart des écarts, pas tous (voir [problèmes connus](07-qualite-tests-securite.md#problèmes-connus)).

## design.ts

Le niveau document.

| Symbole | Ligne | Rôle |
| --- | --- | --- |
| `DEVICES` | 5 | Appareils supportés et leurs dimensions |
| `Screen` | 10 | Un écran : `id`, `name`, `device`, `theme`, `root` |
| `SCHEMA_VERSION` | 19 | `"0.1"` |
| `Design` | 21 | Le fichier complet : `version`, `project`, `tokens`, `screens`, `brief` |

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
| `strings` | 42 | non | Collecte toutes les chaînes d'un élément (sauf `children`) avec leur chemin |
| `checkScreen` | 49 | non | Applique les règles de cohérence à un écran |
| `validateDesign` | 71 | oui | Point d'entrée : structure puis cohérence |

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

Utilitaire réutilisable par l'éditeur (🔜) et le serveur MCP (🔜), par exemple pour retrouver un élément par id ou compter les éléments.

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
tokenExists(tokens, "space.4")       // 4 est un entier et 4 < tokens.space.length
tokenExists(tokens, "font.title")    // "title" in tokens.font.variants
tokenExists(tokens, "#FF6B00")       // true : ce n'est pas une référence
```

## index.ts

Le point d'entrée du package : réexporte les quatre fichiers et ajoute `designJsonSchema()`, qui convertit le schéma `Design` en JSON Schema (draft 2020-12) avec `z.toJSONSchema`.

## Autres fichiers

| Fichier | Rôle |
| --- | --- |
| `packages/schema/scripts/export-json-schema.mjs` | Écrit `schema/wordmobile.schema.json` à partir de `dist/` (il faut compiler d'abord ; le script `json-schema` le fait) |
| `packages/schema/test/validate.test.ts` | Les 10 tests (voir [tests](07-qualite-tests-securite.md#tests)) |
| `packages/schema/package.json` | Scripts `build`, `typecheck`, `test`, `json-schema` ; dépend de `zod` |
| `examples/shopyline.wordmobile.json` | Design de référence : écran `home` (iPhone 15) et `login` (Pixel 8), thème clair + surcharges sombres |
| `schema/wordmobile.schema.json` | Généré. Ne pas modifier à la main : relancer le script |
| `tsconfig.base.json` | `strict: true`, `module: NodeNext`, `target: ES2022` |
