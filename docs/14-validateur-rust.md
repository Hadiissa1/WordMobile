# 14. Le validateur Rust (fondation F1)

> **État : ✅ Existe** (fondation F1). Code : `crates/validator` (bibliothèque Rust) et `crates/validator-wasm` (la même bibliothèque compilée en WebAssembly pour le navigateur).

Toutes les données de WordMobile passeront par ce validateur : ce que l'éditeur enregistre, ce que l'IA renvoie, ce que Claude Code envoie par MCP, ce que le serveur reçoit. Il existe **une seule implémentation des règles**, écrite en Rust, utilisée telle quelle par le serveur (✅ F2, voir [le serveur et l'API](15-serveur-api.md)) et, compilée en WebAssembly, par le navigateur (✅ étape 2, voir [l'éditeur](17-editeur.md)) et l'app bureau (🔜).

```mermaid
flowchart LR
    SRC["crates/validator<br/>règles en Rust ✅"]
    SRC -->|"bibliothèque"| SRV["Serveur Rust<br/>✅ F2"]
    SRC -->|"WebAssembly<br/>crates/validator-wasm ✅"| WEB["Éditeur web<br/>✅ étape 2"]
    SRC -->|"WebAssembly"| DESK["App bureau Tauri<br/>🔜"]
    TS["packages/schema<br/>Zod ✅"] -.->|"référence de parité,<br/>retirée plus tard"| SRC
    CASES["conformance/cases.json ✅<br/>97 cas partagés"] --> SRC
    CASES --> TS
```

## Ce qu'il vérifie

Les règles du format sont décrites dans le [modèle de données](04-modele-de-donnees.md). Le validateur les vérifie toutes en **une seule passe**, et renvoie **toutes les erreurs d'un coup**.

| Famille | Exemples |
| --- | --- |
| Structure | Types JSON, champs obligatoires, valeurs permises (`device`, `variant` de bouton, `shadow`...) |
| Champs inconnus | `"onClick": "..."` sur un bouton est **refusé** : un design ne contient que ce que le format décrit |
| Formats | ids (`A-Z a-z 0-9 _ -`), couleurs hex, références de tokens, bornes (opacité entre 0 et 1, dimensions ≥ 0) |
| Tokens | Chaque référence existe (`color.primary`, `space.4`...) **et** est du bon groupe (une couleur ne peut pas pointer vers `space.2`) |
| Cohérence | Ids uniques par écran, ids d'écran uniques, onglet actif existant, couleurs sombres reliées à une couleur claire |
| Versions | `0.2` (actuelle) et `0.1` acceptées ; les animations (`motion`) n'existent qu'en `0.2`. `upgrade()` passe une `0.1` en `0.2`. Voir [les animations](19-animations.md) |
| Animations (0.2) | Effets et courbes dans leur liste, `timing` vers un token `motion.*` existant, millisecondes entières et bornées, `press` seulement sur ce qu'on touche, `stagger` seulement sur les conteneurs |
| Limites | Taille, profondeur, nombre d'éléments, longueur des textes (voir plus bas) |

### Le résultat

```json
{
  "ok": false,
  "issues": [
    {
      "path": "screens[1].root.children[4].style.bg",
      "code": "unknown_token",
      "message": "token inconnu : color.secondary"
    }
  ]
}
```

- `path` situe la valeur fautive. L'éditeur pourra surligner l'élément, l'IA corriger sa réponse.
- `code` est **stable** et destiné aux machines (liste ci-dessous).
- `message` est en français, pour les humains.

| Code | Sens |
| --- | --- |
| `invalid_json` | Le texte n'est pas du JSON |
| `too_large` | Fichier trop volumineux (refusé avant même la lecture) |
| `too_deep` | Arbre ou JSON trop imbriqué |
| `too_many` | Trop d'éléments, d'écrans ou d'entrées dans une liste |
| `string_too_long` | Texte trop long |
| `wrong_type` | Mauvais type JSON (ex. `null`, un nombre à la place d'un texte) |
| `missing_field` | Champ obligatoire absent |
| `unknown_field` | Champ qui n'existe pas dans le format |
| `invalid_value` | Valeur hors des valeurs permises |
| `invalid_length` | Liste trop courte ou trop longue (ex. 1 seul onglet) |
| `unknown_token` | Référence vers un token qui n'existe pas |
| `wrong_token_group` | Référence vers un token du mauvais groupe |
| `duplicate_id` | Deux éléments ont le même id dans un écran |
| `duplicate_screen_id` | Deux écrans ont le même id |
| `tab_out_of_range` | Onglet actif hors de la liste |
| `unknown_dark_color` | Couleur sombre sans couleur claire du même nom |
| `too_many_issues` | Plus de 200 problèmes : la liste est coupée |

## Limites contre les fichiers piégés

Un fichier malveillant ne doit pas pouvoir épuiser la mémoire ou la pile du serveur. Les limites sont vérifiées **avant** le travail coûteux.

| Limite | Valeur par défaut |
| --- | --- |
| Taille du fichier | 2 Mo |
| Imbrication du JSON | 128 niveaux (refusé pendant la lecture) |
| Profondeur d'un arbre d'éléments | 40 niveaux |
| Éléments dans tout le design | 20 000 |
| Écrans | 500 |
| Entrées d'une liste ou d'un dictionnaire | 1 000 |
| Longueur d'un texte | 20 000 caractères |
| Problèmes rapportés | 200 |

Ces valeurs sont réglables (`Limits`). Le parcours des types Rust (`Element::walk`) n'est pas récursif.

## Les trois problèmes connus, corrigés

Les trois problèmes listés dans [qualité, tests et sécurité](07-qualite-tests-securite.md#problèmes-connus) sont corrigés, **en Rust et dans la référence TypeScript** :

1. **Faux positif sur le texte** : seuls les champs qui acceptent des tokens sont vérifiés (styles, `gap`, `variant` de texte, `size` d'icône). Un texte « color.inconnue » ou un `role` « space.99 » ne déclenche plus d'erreur.
2. **Variante de texte libre** : `variant` n'accepte plus que `font.<nom>`. `"nimportequoi"` et `"title"` sont refusés.
3. **Couleurs sombres** : elles doivent être en hex, et chaque nom doit exister dans `tokens.color`.

### Autres règles renforcées pendant le portage

| Avant | Maintenant | Pourquoi |
| --- | --- | --- |
| Champs inconnus ignorés en silence | Refusés (`unknown_field`) | Une faute de frappe (`colour`) ou un champ inventé par l'IA ne doit pas disparaître sans prévenir |
| Une couleur pouvait pointer vers `space.2`, une dimension vers `color.primary` | Couleurs : `color.*` seulement. Dimensions : `space.*` ou `radius.*` | Une référence du mauvais groupe n'a pas de sens |
| `space.04` ou `space.1e1` acceptés comme `space.4` et `space.10` | Index d'espacement écrit simplement : `space.4` | Une seule écriture par valeur |
| Noms de tokens libres (`"ma couleur"`) | Lettres, chiffres, `_` et `-` | Un nom avec espace ne pouvait jamais être référencé |

Le fichier d'exemple ShopyLine respecte déjà toutes ces règles. Le JSON Schema (`schema/wordmobile.schema.json`), contrat de sortie pour l'IA, a été régénéré : il refuse lui aussi les champs inconnus.

## Comment c'est testé

| Test | Où | Ce qu'il garantit |
| --- | --- | --- |
| **97 cas de conformance** | `conformance/cases.json` | Chaque cas part de l'exemple ShopyLine, change une seule chose (patch JSON) et donne le chemin et le code attendus. Le même fichier est joué par Rust, par le module WebAssembly et par la référence TypeScript : **les trois donnent le même verdict** |
| Limites | `crates/validator/tests/robustness.rs` | 100 000 niveaux d'imbrication, arbre de 60 niveaux, fichier trop gros, trop d'éléments, texte trop long, liste de problèmes coupée : refus propre, sans plantage |
| **Tests aléatoires** (proptest) | même fichier | Des milliers d'entrées générées à chaque lancement : texte quelconque, JSON quelconque, exemple avec une valeur aléatoire greffée n'importe où → jamais de plantage. Designs valides générés au hasard → toujours acceptés, et l'aller-retour vers les types Rust ne perd rien |
| **Fuzzing** (cargo-fuzz) | `fuzz/` | Octets quelconques → jamais de plantage. Première campagne : 2,1 millions d'entrées en 3 minutes, aucun problème |
| Navigateur | vérifié à la main dans Chromium | Le module WebAssembly se charge et valide dans une vraie page |
| CI GitHub Actions | `.github/workflows/ci.yml` | À chaque push et PR : formatage, clippy, tests Rust, tests WebAssembly, tests TypeScript, JSON Schema à jour |

Le code Rust interdit `unsafe`, `unwrap`, `expect` et `panic` hors des tests.

## Utiliser le validateur

### En Rust (serveur)

```rust
use wordmobile_validator::{parse_design, parse_valid_value_with, validate_json, Limits};

let report = validate_json(texte);          // { ok, issues }
let design = parse_design(texte)?;          // types Rust, seulement si valide
let valeur = parse_valid_value_with(texte, &Limits::default())?; // valeur JSON, lue une fois (utilisé par le serveur)
```

### Dans le navigateur (WebAssembly)

```js
import init, { validate } from "./pkg/wordmobile_validator_wasm.js";
await init();
const report = JSON.parse(validate(texteJson)); // même forme { ok, issues }
```

Le module pèse environ 180 Ko.

### Commandes

```bash
cargo test                                   # tests Rust (conformance, limites, aléatoires)
cargo clippy --all-targets -- -D warnings
./crates/validator-wasm/build.sh             # compile le module WebAssembly dans crates/validator-wasm/pkg/
node --test crates/validator-wasm/test/conformance.mjs
cd fuzz && cargo +nightly fuzz run validate_json --fuzz-dir .   # fuzzing (Rust nightly)
```

Prérequis du module WebAssembly : `rustup target add wasm32-unknown-unknown` et `cargo install wasm-bindgen-cli --version 0.2.130 --locked` (la version doit être celle de `crates/validator-wasm/Cargo.toml`).

## La référence TypeScript

`packages/schema` (Zod) reste en place pendant la transition : il produit les types TypeScript et le JSON Schema, et sert de **référence de parité**. Il applique les mêmes règles (y compris les corrections) et joue les mêmes cas de conformance. Seule différence : les **limites** de taille et de profondeur n'existent qu'en Rust. Quand l'éditeur utilisera le module WebAssembly, la validation Zod pourra être retirée (🔜).

## Ajouter une règle

1. Écrire la règle dans `crates/validator/src/rules.rs` (et le champ dans `model.rs` si le format change).
2. Ajouter un ou plusieurs cas dans `conformance/cases.json`, avec le chemin et le code attendus.
3. Reporter la règle dans `packages/schema` tant que la référence TypeScript existe.
4. `cargo test`, `pnpm test`, puis le test WebAssembly : les trois doivent passer.
