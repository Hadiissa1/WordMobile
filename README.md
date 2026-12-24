# WordMobile

Un bac à sable visuel pour écrans d'applications, pensé pour **tous les développeurs, quelle que soit leur techno** (React Native, Flutter, SwiftUI, Jetpack Compose, web…), et pour Claude Code.

On conçoit un écran hors de son projet (à la main ou avec l'IA), puis on demande à Claude Code de l'appliquer dans le vrai code. Le projet principal reste propre : rien n'y est écrit avant cette étape.

## État

Fondations F1 à F5 terminées, **prototype complet (étapes 1 à 5 sur 21)** : le format de design, son validateur Rust (aussi en WebAssembly), le serveur Rust, l'éditeur web, **le serveur MCP** qui permet à Claude Code de lire les designs, **les animations** (format 0.2), **l'IA** qui génère ou restyle un écran, et **la démo** : le même écran ShopyLine en React Native et en Flutter (`demos/`).

| Étape | Contenu | État |
| --- | --- | --- |
| 1 | Schéma JSON du design + exemples | ✅ |
| F1 | Validateur Rust + WebAssembly, tests partagés, fuzzing (voir [le validateur Rust](docs/14-validateur-rust.md)) | ✅ |
| F2 | API Rust + PostgreSQL : jetons, équipes, projets, designs validés, révisions (voir [le serveur et l'API](docs/15-serveur-api.md)) | ✅ |
| F3 | Comptes (connexion OIDC), invitations, membres, isolation des équipes par la base (voir [le serveur et l'API](docs/15-serveur-api.md#comptes-et-connexion-f3)) | ✅ |
| F4 | Sécurité de base : limites de débit partagées (Redis), journal d'audit, secrets, en-têtes (voir [le serveur et l'API](docs/15-serveur-api.md#sécurité-de-base-f4)) | ✅ |
| F5 | Mise en ligne (Docker, Render, Supabase), observabilité, sauvegardes testées, audits de sécurité (voir [mise en ligne](docs/16-mise-en-ligne.md)) | ✅ prêt, à brancher |
| 2 | Éditeur manuel : canevas mobile, palette de 26 éléments avec recherche et glisser-déposer, propriétés, tokens et préréglages de style, validateur WASM, enregistrement en ligne (voir [l'éditeur](docs/17-editeur.md)) | ✅ première tranche |
| 3 | Serveur MCP distant (jeton ou OAuth ; depuis le 24 décembre 2026, Claude et ChatGPT y dessinent aussi des écrans) + profils React Native et Flutter (voir [le serveur MCP](docs/18-serveur-mcp.md)) | ✅ prêt, OAuth à brancher |
| 3 bis | Animations : tokens de mouvement, apparition, toucher, cascade ; format 0.2 (voir [les animations](docs/19-animations.md)) | ✅ |
| 4 | IA : générer un écran, restyler un écran ou une zone sélectionnée, propositions vérifiées et annulables (voir [l'IA](docs/20-ia.md)) | ✅ clé à régler en ligne |
| 5 | Démo sur deux technos : l'écran Accueil de ShopyLine en React Native et en Flutter (voir [la démo](docs/21-demo-deux-technos.md)) | ✅ |
| 6 | Import de n'importe quel projet : Claude Code envoie le thème et les composants du projet, l'éditeur reprend le thème, le brief cite les composants (voir [l'import](docs/22-import-projet.md)) | ✅ première tranche |
| 7 | Aller-retour avec le code : Claude Code envoie la capture de l'écran réel, l'éditeur la compare au design et liste les écarts (voir [la comparaison](docs/23-comparer-ecran-reel.md)) | ✅ première tranche |
| 8 | Historique et variantes : comparer une ancienne version ou une variante à l'écran en cours, côte à côte, et la reprendre (voir [l'historique](docs/24-historique-et-variantes.md)) | ✅ |
| 9 | Notes : une consigne posée sur un élément ou sur tout l'écran, transmise à Claude Code jusqu'à ce qu'elle soit réglée (voir [les notes](docs/25-notes.md)) | ✅ |
| 10 | Parcours : relier les écrans entre eux et essayer la navigation dans l'éditeur ; Claude Code reçoit les liens (voir [le parcours](docs/26-parcours.md)) | ✅ |
| 11 | Aperçu sur téléphone : un QR code ouvre le design en taille réelle, qui suit l'éditeur en direct (voir [l'aperçu](docs/27-apercu-telephone.md)) | ✅ |
| 12 | Vérifier : contrastes en clair et en sombre, cinq tailles de téléphone, texte agrandi, zones à toucher, avec corrections en un clic (voir [vérifier](docs/31-verifier.md)) | ✅ |
| + | Démarrage : choisir le langage du projet, puis un modèle (e-commerce, agent IA, SaaS...) ou un exemple blanc (voir [démarrer un projet](docs/30-demarrer-un-projet.md)) | ✅ |
| 13 | Relire les changements de l'IA comme dans Word : barrés ou surlignés, acceptés ou refusés un par un (voir [relire](docs/32-relire.md)) | ✅ |
| 14 | États oubliés : repérer et dessiner le chargement, le vide et l'erreur de chaque écran (voir [les états](docs/34-etats.md)) | ✅ |
| 15 | Mémoire du style : l'IA retient ce que tu acceptes et refuses, et en tient compte (voir [la mémoire du style](docs/35-memoire-du-style.md)) | ✅ |
| 16 | Recréer un écran depuis une capture, avec les couleurs du projet (voir [capture vers écran](docs/36-capture-vers-ecran.md)) | ✅ |
| 17 | Créer un écran depuis un prompt trouvé ailleurs, avec le style du projet (voir [prompt importé](docs/37-prompt-importe.md)) | ✅ |
| 18 | Dicter un changement depuis le téléphone, et le voir arriver (voir [dictée vocale](docs/38-dictee-vocale.md)) | ✅ |
| 19 | Remplir ses écrans avec les données du projet, et voir ce qui casse (voir [données réelles](docs/39-donnees-reelles.md)) | ✅ |
| 20 | Contrat de design : valider un écran, et savoir si le code l'a cassé (voir [contrat de design](docs/40-contrat-de-design.md)) | ✅ |
| 21 | Catalogue de technos : sept guides pour Claude Code, et l'ajout du sien (voir [le catalogue](docs/42-catalogue-de-technos.md)) | ✅ |

## Le format

Un design est un fichier `.wordmobile.json` avec :

- **`tokens`** : couleurs, espacements, rayons, typographie (et surcharges sombres), rythmes d'animation (`motion`, format 0.2).
- **`screens`** : un arbre d'éléments par écran. Les styles pointent vers les tokens (`"bg": "color.primary"`), pas vers des valeurs en dur, pour que Claude Code puisse les mapper sur le thème du projet.
- **`brief`** : un résumé en langage naturel, généré automatiquement.

Éléments disponibles : `column`, `row`, `card`, `list` (conteneurs Flexbox), `text`, `button`, `input`, `image`, `icon`, `header`, `tabbar`. Chaque élément peut porter un `role` (« bouton principal », « carte produit ») qui donne l'intention à Claude Code, et des animations (`motion` : apparition, toucher, cascade).

Exemple complet : [`examples/shopyline.wordmobile.json`](examples/shopyline.wordmobile.json) (écran d'accueil + écran de connexion).

JSON Schema généré : [`schema/wordmobile.schema.json`](schema/wordmobile.schema.json).

## Documentation

La documentation technique complète (architecture, diagrammes, référence du code, guide du nouveau développeur) est dans [`docs/`](docs/README.md).

## Développement

```bash
pnpm install
pnpm test        # tests du schéma TypeScript (référence de parité)
pnpm typecheck
pnpm --filter @wordmobile/schema json-schema   # régénère schema/wordmobile.schema.json

cargo test                                     # validateur, profils et serveur Rust

pnpm --filter @wordmobile/editor wasm          # éditeur web : compile le validateur WASM
pnpm --filter @wordmobile/editor dev           # http://localhost:5173 (voir docs/17)
pnpm --filter @wordmobile/editor test
./crates/validator-wasm/build.sh               # module WebAssembly (voir docs/14)
node --test crates/validator-wasm/test/conformance.mjs
```

Brancher Claude Code sur un serveur WordMobile (voir [le serveur MCP](docs/18-serveur-mcp.md)) :

```bash
claude mcp add --transport http wordmobile http://127.0.0.1:8080/mcp --header "Authorization: Bearer wm_..."
```

Structure :

```
apps/editor           Éditeur web (TypeScript + React), étape 2
crates/server         Serveur Rust (API, comptes, sécurité, serveur MCP)
crates/profiles       Profils de cible (React Native, Flutter) : des données, pas du code
crates/validator       Validateur Rust : la source des règles du format
crates/validator-wasm  Le même validateur compilé en WebAssembly (navigateur)
conformance/           Cas de test partagés par Rust, WebAssembly et TypeScript
fuzz/                  Fuzzing du validateur (cargo-fuzz)
packages/schema        Schéma Zod (types TS, JSON Schema), référence de parité
examples/              Designs d'exemple
schema/                JSON Schema généré
```

## Licence

WordMobile est publié sous la licence **GNU Affero General Public License v3.0** ([AGPL-3.0](LICENSE)).

En clair :

- Le code est public : tout le monde peut le lire, l'utiliser, le modifier et le redistribuer.
- Quiconque modifie WordMobile et le propose comme **service en ligne** doit publier ses modifications sous la même licence. Personne ne peut donc en faire un service concurrent fermé.
- L'auteur peut proposer plus tard une **licence commerciale** aux entreprises qui ne souhaitent pas appliquer les règles de l'AGPL (double licence).

Pour garder cette possibilité de double licence, les contributions extérieures devront être accompagnées d'un accord de contribution (CLA). Ce point sera précisé avant d'accepter les premières contributions.
