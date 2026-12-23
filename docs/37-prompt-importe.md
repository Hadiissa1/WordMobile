# 37. Créer un écran depuis un prompt trouvé ailleurs (étape 17)

✅ Existe depuis le 23 décembre 2026. Pas encore essayé avec la vraie API
Claude : les tests utilisent un faux serveur.

Beaucoup de sites partagent des designs sous forme de prompts, presque toujours
pour le web. Colle un de ces textes : l'IA en dessine un écran mobile. L'**idée**
vient du prompt, le **style** (couleurs, police, arrondis, boutons, cartes)
vient de ton projet.

## Dans l'éditeur

Onglet **IA**, « Créer un écran depuis un prompt trouvé ailleurs ».

1. Coller le prompt, ou le contenu d'un fichier `DESIGN.md` (30 000 caractères
   au plus).
2. Ajouter une précision si besoin : « seulement la page des tarifs », « garde
   les couleurs du prompt ». Ce texte est facultatif et passe avant les règles
   ci-dessous.
3. Le nouvel écran s'ouvre, avec la liste de ce que l'IA a **gardé**, **adapté**
   et **ignoré**. **Annuler la proposition** ou `Ctrl+Z` le retire.

Un texte de plus de 2 000 caractères collé dans « Votre demande » passe tout seul
dans ce mode : avant, il était coupé sans prévenir.

## Ce qu'on demande à l'IA

| Elle reprend du prompt | Elle reprend du design | Elle laisse de côté |
| --- | --- | --- |
| Sujet, ambiance, sections et leur ordre, hiérarchie, animations | Couleurs, police, arrondis, ombres, allure des boutons, cartes et champs | Code, classes CSS, bibliothèques, commandes, liens |
| | Tokens existants ; un nouveau seulement si aucun ne convient | Curseur, survol, défilement animé, vidéo de fond (une image la remplace) |
| | Langue des textes | Logos, noms de marque, données de vraies personnes |

Un prompt qui décrit plusieurs pages donne la principale. Un texte qui ne donne
que des règles de style donne un écran d'accueil qui les suit. Un texte sans
rapport avec un design échoue avec `ai_not_a_design`.

## Sécurité

Un prompt copié est du texte non fiable : son auteur a pu y glisser des ordres.

- Il part dans un champ à part (`imported`), jamais mélangé à la demande ni aux
  consignes système.
- Il est placé entre des balises qu'il ne peut pas refermer, et nos consignes
  viennent après lui.
- Les caractères invisibles sont retirés : ce que l'IA lit est ce que la
  personne voit.
- L'IA n'a aucun outil, et sa réponse passe par le validateur, comme les autres.
- Il n'est **pas** gardé avec l'écran, donc Claude Code ne le reçoit jamais. La
  feuille de route laissait ce choix ouvert.
- Il reste avec la demande dans la base du serveur (7 jours, lu par son auteur
  seul), comme le texte de toute demande.

Limite connue : l'IA est priée de n'écrire aucune consigne dans les textes de
l'écran, mais seul un œil humain peut le garantir. Relis l'écran avant de le
donner à Claude Code.

## Tests

| Où | Quoi |
| --- | --- |
| `crates/server/src/ai/task.rs` | Consignes, balises, texte piégé, caractères invisibles |
| `crates/server/tests/ai.rs` | Demande complète, correction, refus, longueurs |
| `apps/editor/test/importedPrompt.test.tsx` | Long collage, texte trop long, envoi |
| `apps/editor/e2e/import.e2e.mjs` | Dans Chromium : coller, créer, enregistrer sans le prompt |

## Ce qui n'est pas encore fait

- L'essai avec la vraie API Claude, sur de vrais prompts, pour régler les consignes.
- Plusieurs écrans d'un coup quand le prompt décrit plusieurs pages.
- Reprendre le thème d'un `DESIGN.md` comme tokens du projet.
- Utiliser les composants du vrai projet importé à l'étape 6 : le format n'a pas
  encore de champ `component`.
