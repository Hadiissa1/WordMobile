# Modifier le code, l'écran suit

> État : ✅ construit pour React Native, Flutter, Jetpack Compose et SwiftUI. Demandé par Hadi le 24 décembre 2026 : « avec la possibilité de modifier le code, comme ça il est plus dynamique ». Suite du [code en direct](41-code-en-direct.md).

Le panneau Code s'écrit. On y change un texte, une couleur ou une taille, on y ajoute, copie, déplace ou efface un élément : l'écran du téléphone change en même temps.

![Un bouton tapé dans le code React Native, dessiné sur l'écran](captures/modifier-le-code.png)

## Ce qui se passe quand on écrit

```mermaid
flowchart LR
  T["Texte tapé"] --> C{"Parenthèses et<br/>guillemets fermés ?"}
  C -- non --> A["L'écran attend"]
  C -- oui --> E["Essais : petits<br/>changements du design"]
  E --> G["Générateur"]
  G --> K{"Son code se<br/>rapproche du texte ?"}
  K -- oui --> D["Design changé,<br/>écran redessiné"]
  K -- non --> M["Ligne gardée<br/>telle quelle"]
  M --> P["Projet .zip<br/>et dossier relié"]
  D --> P
```

| Dans le code | Sur l'écran |
| --- | --- |
| Changer un texte, une couleur, un écart, un rayon, une taille, une variante, un lien | Le réglage de l'élément change |
| Écrire un texte, un bouton, un champ, une image ou une icône | L'élément apparaît |
| Copier et coller des lignes, les déplacer, les effacer | L'élément est copié, déplacé ou retiré |
| Changer une couleur ou une taille dans le fichier du thème | Tous les écrans changent |
| Autre chose : une fonction, un import, un commentaire, un réglage que le design n'a pas | L'écran ne change pas, la ligne est **gardée** |

- La mise en forme de l'application revient quand on quitte le code, jamais sous le curseur.
- Pendant qu'on tape, Ctrl+Z annule la frappe ; sinon il annule sur l'écran. Une ligne gardée s'annule aussi.
- Échap sort du champ.

## Le code gardé

Une ligne que l'écran ne sait pas montrer porte une barre orange. Elle va dans l'application : archive et dossier relié. Quand l'écran change ensuite, les deux changements sont réunis. Au même endroit, **le code de la personne gagne**, et le panneau le dit. « Reprendre l'écran » oublie le code gardé d'un fichier, et s'annule.

Si l'écran est supprimé, son code reste dans la liste des fichiers, sous « Sans écran », mais ne va plus dans l'application.

Ce code s'enregistre **avec le projet en ligne**, par le même bouton que le design : on le retrouve sur un autre ordinateur. Toute l'équipe le voit, et il va dans l'application de chacun ; un éditeur peut le changer, un lecteur non. Si quelqu'un a enregistré entre-temps, l'éditeur demande quoi garder, comme pour le design. Sans projet en ligne, il reste dans le brouillon de ce navigateur.

Une version plus ancienne de l'historique ne ramène pas son code, le fichier `.wordmobile.json` ne le contient pas, et Claude Code ne le reçoit pas par MCP.

### Sur le serveur

| Route | Rôle |
| --- | --- |
| `GET /v1/projects/{id}/code` | Lecteur. Le code du projet, un objet vide s'il n'y en a pas |
| `PUT /v1/projects/{id}/code` | Éditeur. `If-Match` porte la révision du design avec laquelle ce code va : sans elle 428, dépassée 412. Un objet vide l'efface |

La forme est `{techno: {fichier: {base, mine, screenId?}}}` : le code généré d'alors et celui de la personne. Le serveur accepte 1 Mo, 300 fichiers et des chemins qui restent dans le projet ; il range ce code sans jamais l'exécuter. Le journal d'audit note l'action et le nombre de fichiers, jamais leur contenu.

## Pourquoi essayer au lieu d'analyser

Un analyseur par techno serait à refaire pour chaque nouvelle techno. WordMobile sait déjà écrire le code d'un design : il essaie donc de petits changements, génère leur code, et garde ceux qui rapprochent du texte tapé. Un changement n'est accepté que s'il explique ce qui est écrit, et si le design reste valide. Une nouvelle techno marche sans rien ajouter ici, sauf la forme de ses id (`ID_FORMS`).

La lecture se fait dans le navigateur, sans IA et sans réseau. Le code tapé n'est jamais exécuté.

| Fichier (`apps/editor/src`) | Rôle |
| --- | --- |
| `codegen/read.ts` | Du texte tapé au design |
| `codegen/words.ts` | Code découpé en mots, distance entre deux codes |
| `codegen/diff.ts` | Différences, et rencontre de deux changements |
| `codegen/merge.ts` | Code gardé, réuni au code généré |
| `ui/CodePane.tsx`, `ui/useCode.ts` | Le champ, l'attente de 350 ms, l'état affiché |

Côté serveur : `crates/server/src/routes/project_code.rs` et `migrations/0018_project_code.sql`.

## Vérifications

- `test/readCode.test.ts` : dans chaque techno, chaque type de changement fait l'aller-retour (design, code tapé, design), et un texte est changé dans chaque modèle.
- `e2e/code.e2e.mjs` : on tape dans l'éditeur, dans les quatre technos, et l'écran change ; une ligne à soi, enregistrée en ligne, revient dans un autre navigateur.
- `crates/server/tests/project_code.rs` : aller-retour, conflit, formes refusées, rôles et équipes.

## Limites

- Une lecture s'arrête après 1 seconde, ou 4 de plus tant qu'elle avance. Une grande modification d'un coup peut rester en partie en code gardé.
- Les listes de la recherche ([document 44](44-boutons-et-recherche.md)) répètent le texte des éléments. Changées dans le code, elles sont gardées telles quelles : le texte de l'écran se change à l'endroit de l'élément.
- WordMobile vérifie les parenthèses et les guillemets, pas que le code compile : c'est Expo ou Flutter qui le dit.
- Un élément entouré à la main d'un composant inconnu garde son dessin ; le composant n'apparaît que dans l'application.
- Le code changé dans un dossier relié, avec un autre éditeur, ne revient pas encore dans WordMobile.
