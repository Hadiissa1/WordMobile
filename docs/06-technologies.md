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

Choix de la version produit, décidés le 11 et le 12 décembre 2026 et détaillés dans [Architecture produit](11-architecture-produit.md). Le validateur Rust (F1) et le serveur Rust sur PostgreSQL (F2) existent ; le reste n'est pas encore installé.

| Technologie | Pour | Pourquoi |
| --- | --- | --- |
| **Rust** (Tokio, Axum) ✅ | Serveur : API, MCP distant, temps réel, workers IA | Pas de failles mémoire dans le code sûr, très rapide, tient la charge (choix de Hadi). **Installé depuis F2** (API seulement) : Axum 0.8, Tokio, tower-http (délais, taille, id de requête), SQLx 0.8 (PostgreSQL, requêtes paramétrées, migrations), governor (limites de débit), sha2 + rand (jetons) |
| **Rust compilé en WebAssembly** ✅ | Validateur du format, partagé par le serveur, le navigateur et l'app bureau | Une seule implémentation des règles ; le `packages/schema` TypeScript actuel sert de référence de parité. **Installé depuis F1** : `serde` / `serde_json` (lecture du JSON), `wasm-bindgen` 0.2.130 (WebAssembly), `proptest` (tests aléatoires), `cargo-fuzz` (fuzzing) |
| **TypeScript + React** ✅ | Éditeur web | Seul choix solide dans le navigateur. **Installé depuis l'étape 2** : React 19, Vite 7 (construction), `@supabase/supabase-js` 2 (connexion, chargé seulement s'il est configuré), Testing Library + jsdom et Playwright (tests). Voir [l'éditeur](17-editeur.md) |
| **Tauri 2** | App bureau | Même langage que le serveur, permissions fines, mises à jour signées |
| **PostgreSQL** ✅ | Comptes, projets, designs, versions (**depuis F2**, 16 en local et en CI) | Fiable, sécurité au niveau des lignes pour isoler les équipes |
| **Redis** | Limites de débit, files, diffusion temps réel | — |
| **Stockage d'objets (S3)** | Captures et images | Liens signés, chiffrement |
| **OpenID Connect** ✅ (Supabase Auth) | Connexion (passkeys, double authentification) | Pas de gestion de mots de passe maison |
| **OpenTelemetry** ✅ | Traces, métriques, journaux | Voir les pannes vite. **Installé depuis F5** : `opentelemetry` 0.31 et export OTLP/HTTP, `tracing-opentelemetry` ; export seulement si configuré |
| **Docker, Render, Supabase** ✅ | Image du serveur, hébergement, base et connexion | **Depuis F5** : image distroless, blueprint `render.yaml` ; voir [mise en ligne](16-mise-en-ligne.md) |
| **cargo-deny, CodeQL, Dependabot** ✅ | Audits de sécurité en CI | **Depuis F5** |
| **Profils de cible** (fichiers de données) ✅ | Générer pour React Native et Flutter d'abord, puis SwiftUI, Compose, web | **Depuis l'étape 3** : `crates/profiles` (React Native, Flutter). Voir [Un outil universel](12-universel-cibles-et-adaptateurs.md) |
| **MCP** (Model Context Protocol) ✅ | Connexion de Claude Code | **Depuis l'étape 3** : écrit à la main dans le serveur Rust (JSON-RPC sur HTTP, versions 2026-07-28 et 2025), sans SDK côté serveur ; testé avec les SDK TypeScript officiels `@modelcontextprotocol/sdk` 1 et `@modelcontextprotocol/client` 2. Voir [le serveur MCP](18-serveur-mcp.md) |

Le plan initial (Node, Zustand, SDK Anthropic TypeScript, serveur MCP local en stdio) est remplacé par ce tableau.

## Ce qui n'est pas encore utilisé

- **Hébergement de l'éditeur** : pas encore choisi (site statique, voir [l'éditeur](17-editeur.md#ce-qui-nest-pas-encore-fait)).
- **Linter / formateur** (ESLint, Prettier) : pas encore configurés.
- **CI** (GitHub Actions) : configurée depuis F1 (voir `.github/workflows/ci.yml`).
