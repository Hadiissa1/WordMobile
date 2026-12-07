# 6. Technologies

## Utilisées aujourd'hui ✅

Versions installées d'après `pnpm-lock.yaml`.

| Technologie | Version | Où | Pourquoi ce choix |
| --- | --- | --- | --- |
| **TypeScript** | 5.9.3 | Tout le code | Un seul langage pour l'éditeur, l'IA et le serveur MCP : les types du format sont partagés partout. Mode `strict` activé |
| **Zod** | 4.6.7 | `packages/schema` | Un seul schéma donne trois choses : la validation à l'exécution, les types TypeScript (`z.infer`) et le JSON Schema (`z.toJSONSchema`, natif depuis Zod 4) |
| **Vitest** | 3.2.7 | Tests | Rapide, compatible TypeScript et modules ES sans configuration |
| **pnpm** (workspaces) | 10.28.0 | Monorepo | Plusieurs packages dans un dépôt, liés entre eux sans publication ; installation rapide |
| **Node.js** | 22 | Scripts, tests | Version utilisée pour développer et tester l'étape 1 |
| **JSON Schema** (draft 2020-12) | — | `schema/` | Format standard : l'API Claude et d'autres outils le comprennent sans connaître Zod |

### Pourquoi un monorepo

L'éditeur, l'IA et le serveur MCP doivent tous lire le **même** format. Dans un monorepo, ils importent `@wordmobile/schema` directement : un changement du format casse la compilation de tous ceux qui l'utilisent, au lieu de casser en production.

### Pourquoi JSON et pas du code

Le format décrit une **intention** (une colonne, un bouton principal, la couleur primaire), pas du code React Native ou Flutter. Claude Code fait la traduction vers la techno du projet. Le même design peut donc servir à n'importe quelle app mobile.

## Prévues 🔜

Choix du plan technique, pas encore installés.

| Technologie | Pour | Pourquoi |
| --- | --- | --- |
| React + Vite | Éditeur (`apps/editor`) | Itération rapide ; peut devenir une app bureau avec Tauri |
| CSS Flexbox (DOM) | Rendu du canevas | Proche de la mise en page de React Native : le rendu de l'éditeur ressemble à ce que Claude Code produira |
| dnd-kit | Glisser-déposer | Gère les arbres imbriqués et le clavier |
| Zustand + zundo | État de l'éditeur | Simple ; zundo ajoute annuler / rétablir |
| SDK Anthropic TypeScript | Module IA | Appels à Claude avec sortie structurée conforme au JSON Schema |
| `@modelcontextprotocol/sdk` (stdio) | Serveur MCP | Le standard que Claude Code lit nativement |
| html-to-image | Captures | PNG de l'écran, envoyé à Claude Code avec le JSON |
| Tauri | App bureau (plus tard) | Option ouverte, non décidée |

## Ce qui n'est pas utilisé

- **Base de données** : aucune, les designs sont des fichiers (voir [Modèle de données](04-modele-de-donnees.md)).
- **Serveur distant / hébergement** : aucun dans le MVP, tout tourne sur la machine du développeur.
- **Linter / formateur** (ESLint, Prettier) : pas encore configurés.
- **CI** (GitHub Actions) : pas encore configurée.
