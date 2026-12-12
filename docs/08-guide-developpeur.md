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
| `pnpm build` | racine | Compile chaque package dans son `dist/` |
| `pnpm --filter @wordmobile/schema json-schema` | racine | Régénère `schema/wordmobile.schema.json` |
| `pnpm vitest` | `packages/schema` | Tests en mode surveillance pendant le développement |

## 4. Exemple complet : ajouter un type d'élément

Cas réel : ajouter un interrupteur (`switch`). Cette modification a été essayée sur une copie du dépôt : la compilation passe et 11 tests sur 11 sont verts.

**Étape 1 : le schéma** dans `packages/schema/src/elements.ts`, à côté des autres feuilles :

```ts
export const SwitchEl = z.object({ ...Base, type: z.literal("switch"), label: z.string(), on: z.boolean().optional() });
```

**Étape 2 : le type TypeScript** `Element` (ligne 58), ajouter une ligne :

```ts
  | z.infer<typeof SwitchEl>
```

**Étape 3 : l'union Zod** (ligne 80), ajouter `SwitchEl` à la liste :

```ts
z.discriminatedUnion("type", [TextEl, ButtonEl, InputEl, ImageEl, IconEl, HeaderEl, TabBarEl, SwitchEl, ContainerEl])
```

**Étape 4 : la liste** `ELEMENT_TYPES` (ligne 91), ajouter `"switch"`.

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

Oublier l'étape 2 ou 3 provoque une erreur de compilation. Oublier l'étape 4 ne provoque **aucune** erreur, mais l'élément manquera dans la palette de l'éditeur (🔜). C'est le problème connu n° 4 de la [page qualité](07-qualite-tests-securite.md#4-type-container-écrit-en-double).

## 5. Autres modifications courantes

| Je veux… | Fichier | Attention |
| --- | --- | --- |
| Ajouter un appareil | `design.ts`, objet `DEVICES` | Rien d'autre à changer : `Screen.device` lit les clés |
| Ajouter une propriété de style | `elements.ts`, objet `Style` | Si elle accepte des tokens, utiliser `ColorValue` ou `SizeValue` |
| Ajouter un groupe de tokens (ex. `shadow`) | `tokens.ts` (`Tokens` et la regex de `TokenRef`) **et** `validate.ts` (`TOKEN_RE` et `tokenExists`) | La regex existe en deux exemplaires : les garder identiques |
| Ajouter une règle de cohérence | `validate.ts`, fonction `checkScreen` | Toujours remplir `path` pour que l'erreur soit localisable |
| Changer le format de façon incompatible | `design.ts`, `SCHEMA_VERSION` | Prévoir une migration des fichiers existants |

## 6. Règles de l'équipe

- **Une branche par changement**, jamais de commit direct sur `main`.
- **Tests et types verts** avant de pousser : `pnpm test && pnpm typecheck`.
- **Un test par règle** : partir de l'exemple, modifier une seule chose.
- **Messages d'erreur et documentation en français**, noms de code en anglais (comme le code existant).
- **Ne jamais modifier `schema/wordmobile.schema.json` à la main.**
- **Dépôt public** : aucun secret, aucune clé API, aucun fichier `.env` dans les commits.

## 7. Où aller ensuite

La prochaine étape est **F1** : réécrire le validateur en Rust, compilé aussi en WebAssembly. Les tests de `packages/schema` et l'exemple `examples/shopyline.wordmobile.json` serviront à vérifier que la version Rust donne exactement les mêmes résultats. Voir [Architecture produit](11-architecture-produit.md).
