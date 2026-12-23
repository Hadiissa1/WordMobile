# 34. Les états d'un écran (étape 14)

On dessine un panier plein, et on oublie le panier vide, l'attente du réseau et
l'erreur. L'outil **États** repère ce qui manque, dit pourquoi, et le dessine.

![Outil États : le chargement du catalogue, avec ses blocs gris](captures/etats.png)

## Le parcours

1. Ouvrir **États** dans la barre d'outils. Pour l'écran ouvert : Normal,
   Chargement, Vide, Erreur. Ce qui manque est signalé avec sa raison.
2. **Créer** dessine l'état à partir de l'écran, tout de suite et sans IA.
   **✦ Avec l'IA** envoie une demande toute prête ; le résultat se range au
   même endroit.
3. **＋ Créer tous les états manquants** traite le design entier. Ctrl+Z annule
   tout d'un coup.
4. Un état se retouche comme n'importe quel écran. La barre d'écrans ne montre
   que ceux de l'écran ouvert.

## Ce qui est proposé

Des règles simples (`expectedStates`, dans `apps/editor/src/model/states.ts`),
à partir du nom de l'écran puis de son contenu :

| Écran | États proposés |
| --- | --- |
| Panier, commandes, favoris, notifications, messages, catalogue, recherche | Chargement, vide, erreur |
| Fiche produit, profil, tableau de bord, écran avec graphique, tableau ou suite de cartes | Chargement, erreur |
| Connexion, inscription, paiement, autre formulaire | Erreur |
| Réglages, aide, confirmation, menu | Aucun |

« Cet écran peut s'en passer » n'interdit rien : on peut toujours créer l'état.

## Ce qui est dessiné

| État | Dessin |
| --- | --- |
| Chargement | La même mise en page, en blocs gris qui pulsent. Barre de titre, recherche et onglets restent |
| Vide | Une icône, un titre, une phrase, et un bouton vers un écran où il y a de quoi faire. Total et paiement disparaissent |
| Erreur de chargement | « Chargement impossible » et **Réessayer**, qui ramène à l'écran |
| Erreur d'un formulaire | Les champs restent remplis, un message dit quoi corriger |

Les textes sont des exemples en français. Les états créés pour les 14 modèles
de départ passent l'outil [Vérifier](31-verifier.md), en clair, en sombre et
sur toutes les tailles (`e2e/check.e2e.mjs`).

## Dans le format

La version reste `0.2`. Un état est un écran avec un champ de plus :

```json
{ "id": "panier-empty", "name": "Panier · vide", "device": "iphone-15",
  "state": { "of": "panier", "kind": "empty" }, "root": { } }
```

| Règle | Code |
| --- | --- |
| `kind` vaut `loading`, `empty` ou `error` | `invalid_value` |
| `of` désigne un écran du design | `unknown_screen` |
| `of` n'est ni l'écran lui-même, ni un autre état | `invalid_value` |
| Un seul état de chaque sorte par écran | `invalid_value` |
| Pas de `state` dans une `0.1` | `unknown_field` |

La feuille de route prévoyait « des écrans normaux », sans rien dans le format.
Le lien a été ajouté parce que Claude Code doit savoir à coup sûr qu'un écran
n'est pas une page de plus, même après un changement de nom ou d'id.

Supprimer un écran supprime ses états ; changer son id les fait suivre. Un état
dont l'écran a disparu (reprise d'une ancienne version) redevient un écran
ordinaire. Le scénario et les pages manquantes ignorent les états.

## Les animations de chargement

Elles attendaient cette étape (voir [les animations](19-animations.md)).

| Champ | Effet | Sur |
| --- | --- | --- |
| `motion.loop: { "effect": "pulse", "timing": "motion.pulse" }` | L'opacité va et vient, sans fin | `column`, `row`, `card`, `list` |
| `motion.enter.effect: "countUp"` | Le nombre du texte défile jusqu'à sa valeur | `text` |

Un squelette n'est pas un type de plus : c'est une `row` sans enfant, avec une
hauteur, un fond et le rôle « bloc de chargement », dans un conteneur qui pulse.
« Réduire les animations » coupe les deux. Les profils de cible (1.4.0) disent
comment les écrire en React Native et en Flutter.

## Ce que reçoit Claude Code

- `list_screens` donne `state` sur chaque état, et sur eux seuls.
- `get_screen` sur l'écran : une section **États de cet écran**, avec leurs ids
  et le moment de les afficher, à coder dans le même composant.
- `get_screen` sur un état : une section **Un état, pas une page**. Ni route,
  ni entrée de menu. « Réessayer » y veut dire relancer la demande, sans
  navigation.

L'IA de l'éditeur, elle, ne voit pas le champ `state` : c'est l'éditeur qui
range son écran.

## Tests

| Où | Quoi |
| --- | --- |
| `conformance/cases.json` (13 cas) | Les règles, en Rust, WebAssembly et Zod |
| `apps/editor/test/states.test.tsx` | Repérage, dessin pour les 14 modèles, liens, panneau, annulation |
| `crates/server` (brief, `tests/mcp.rs`, `ai/task.rs`) | Ce que reçoivent Claude Code et l'IA |
| `apps/editor/e2e/states.e2e.mjs` | Dans Chromium : panier vide, erreur par un faux Claude, tous les états, puis lecture par MCP |

## Ce qui n'est pas encore fait

- Un état « hors ligne » ou « accès refusé ».
- Dire qu'un état proposé n'est pas utile, pour ne plus le voir.
- Des textes d'exemple en anglais.
- Si un élément a une apparition et une pulsation, l'aperçu ne joue que la
  pulsation.
- L'essai avec la vraie API de Claude : les tests utilisent un faux serveur.
