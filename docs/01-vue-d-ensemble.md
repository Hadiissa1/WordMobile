# 1. Vue d'ensemble

## Le problème

L'idée est née en développant l'application mobile ShopyLine, mais le besoin est le même dans tous les projets. Tester un style ou une mise en page imposait deux mauvaises options :

- **Décrire le design par écrit à l'IA** : lent et imprécis.
- **Faire des essais dans le projet** : le code se remplit de tentatives à nettoyer.

Les outils de maquette comme Figma sont trop lourds pour un essai rapide et ne parlent pas directement à Claude Code.

## La solution

WordMobile s'adresse à **tous les développeurs, quelle que soit la techno** de leur projet (React Native, Flutter, SwiftUI, Jetpack Compose, web…). Voir [Un outil universel](12-universel-cibles-et-adaptateurs.md).

WordMobile est un « Word visuel » pour écrans mobiles :

1. On part d'une page vierge au format téléphone.
2. On ajoute des éléments à la main, ou on demande à l'IA de générer le style et la mise en page.
3. Quand le rendu plaît, on dit à Claude Code : « applique l'écran Accueil de WordMobile ».
4. Claude Code lit le design et l'écrit dans le projet, avec les composants et le thème existants.

Le projet principal n'est jamais touché avant l'étape 4.

## L'idée centrale : un format commun

Tout tourne autour d'**un seul format de fichier**, `.wordmobile.json`. L'éditeur l'écrit, l'IA le produit, Claude Code le lit. Parce que les trois parlent le même format :

- un écran généré par l'IA reste **modifiable à la main** ;
- Claude Code reçoit une **structure précise** au lieu d'une description vague ;
- le format est **vérifié automatiquement** avant d'être utilisé.

Exemple réel, extrait de [`examples/shopyline.wordmobile.json`](../examples/shopyline.wordmobile.json) :

```json
{
  "id": "submit",
  "type": "button",
  "variant": "primary",
  "label": "Se connecter",
  "role": "bouton principal",
  "style": { "bg": "color.primary", "color": "color.onPrimary", "radius": "radius.md", "width": "fill" }
}
```

Le bouton ne dit pas « orange #FF6B00 » : il dit `color.primary`. Claude Code peut ainsi relier ce token à la couleur principale du thème du projet. Le champ `role` lui donne l'intention (« bouton principal »).

## État du projet

| Étape | Contenu | État | Où |
| --- | --- | --- | --- |
| 1 | Format de design : schéma, validation, exemple, tests | ✅ Existe | `packages/schema`, `examples/`, `schema/` |
| F1 | Validateur Rust + WASM, tests partagés, fuzzing | ✅ Existe | voir [le validateur Rust](14-validateur-rust.md) |
| F2 | API Rust + PostgreSQL : jetons, équipes, projets, designs validés, révisions | ✅ Existe (en local) | voir [le serveur et l'API](15-serveur-api.md) |
| F3 | Comptes (connexion OIDC), invitations, membres et rôles, isolation des équipes par la base (sécurité au niveau des lignes) | ✅ Existe (en local) | voir [le serveur et l'API](15-serveur-api.md#comptes-et-connexion-f3) |
| F4 | Sécurité de base : limites de débit partagées (Redis), journal d'audit, secrets, en-têtes | ✅ Existe (en local) | voir [le serveur et l'API](15-serveur-api.md#sécurité-de-base-f4) |
| F5 | Mise en ligne (Docker, Render, Supabase), contrôles au démarrage, observabilité, sauvegardes testées, audits de sécurité | ✅ Prêt, 🔜 à brancher sur les comptes | voir [mise en ligne](16-mise-en-ligne.md) |
| 2 | Éditeur manuel : canevas, palette, propriétés | ✅ Première tranche (voir [l'éditeur](17-editeur.md)) | `apps/editor` |
| 3 | Serveur MCP distant pour Claude Code + profils React Native et Flutter | ✅ Existe (OAuth à brancher en ligne) | `crates/server/src/mcp`, `crates/profiles` (voir [le serveur MCP](18-serveur-mcp.md)) |
| 3 bis | Animations (format 0.2) : tokens de mouvement, apparition, toucher, cascade | ✅ Existe | `crates/validator`, `apps/editor` (voir [les animations](19-animations.md)) |
| 4 | Génération et restyle par l'IA, sur tout l'écran ou sur une zone sélectionnée (IA ciblée) | ✅ Existe (clé de l'API Claude à régler en ligne) | `crates/server/src/ai`, `apps/editor/src/ui/AiPanel.tsx` (voir [l'IA](20-ia.md)) |
| 5 | Démo sur deux projets de technos différentes | 🔜 Prévu | — |
| 6 | Import du vrai projet (couleurs, polices, composants) | 🔜 Prévu | — |
| 7 | Aller-retour avec le code : comparer le design et l'écran réel | ✅ Première tranche | `apps/editor/src/compare`, `crates/server/src/screen_capture.rs` (voir [la comparaison](23-comparer-ecran-reel.md)) |
| 8 | Historique et variantes d'un écran | ✅ Existe | `apps/editor/src/model/history.ts`, `crates/server/src/routes/variants.rs` (voir [l'historique](24-historique-et-variantes.md)) |
| 9 | Notes sur les éléments, transmises à Claude Code | ✅ Existe | `apps/editor/src/model/notes.ts`, `crates/server/src/mcp/brief.rs` (voir [les notes](25-notes.md)) |
| 10 | Parcours entre écrans (navigation simulée) | ✅ Existe | `apps/editor/src/model/links.ts`, `apps/editor/src/ui/FlowPanel.tsx` (voir [le parcours](26-parcours.md)) |
| 11 | Aperçu en direct sur téléphone via QR code | ✅ Existe | `apps/editor/src/ui/PhonePage.tsx`, `crates/server/src/routes/phone_previews.rs` (voir [l'aperçu](27-apercu-telephone.md)) |
| 12 | Vérification du mode sombre, des tailles d'écran et de l'accessibilité | ✅ Existe | `apps/editor/src/check`, `apps/editor/src/ui/CheckPanel.tsx` (voir [vérifier](31-verifier.md)) |
| 13 | Mode révisions : accepter ou refuser un par un les changements de l'IA | ✅ Existe | `apps/editor/src/model/review.ts`, `apps/editor/src/ui/ReviewPanel.tsx` (voir [relire](32-relire.md)) |
| 14 | États oubliés : l'IA propose les écrans de chargement, d'erreur, de panier vide | ✅ Existe | `apps/editor/src/model/states.ts`, `apps/editor/src/ui/StatesPanel.tsx` (voir [les états](34-etats.md)) |
| 15 | Mémoire du style : l'IA apprend tes choix | ✅ Existe | `crates/server/src/style_memory.rs`, `apps/editor/src/model/taste.ts` (voir [la mémoire du style](35-memoire-du-style.md)) |
| 16 | Capture → écran : recréer une app photographiée avec ton thème | ✅ Existe | `apps/editor/src/model/capture.ts`, `apps/editor/src/ui/CapturePicker.tsx` (voir [capture vers écran](36-capture-vers-ecran.md)) |
| 17 | Prompt importé d'une autre plateforme, généré avec ton thème | ✅ Existe | `apps/editor/src/ui/ImportedPrompt.tsx`, `crates/server/src/ai/task.rs` (voir [prompt importé](37-prompt-importe.md)) |
| 18 | Dictée vocale depuis le téléphone | ✅ Existe | `apps/editor/src/ui/PhoneAsk.tsx`, `apps/editor/src/ui/Dictation.tsx` (voir [dictée vocale](38-dictee-vocale.md)) |
| 19 | Données réelles du projet pour voir les cas limites | ✅ Existe | `apps/editor/src/ui/DataPanel.tsx`, `crates/server/src/sample_data.rs` (voir [données réelles](39-donnees-reelles.md)) |
| 20 | Contrat de design : tests de captures pour protéger les écrans validés | ✅ Existe | `apps/editor/src/ui/ContractPanel.tsx`, `crates/server/src/contract.rs` (voir [contrat de design](40-contrat-de-design.md)) |
| 21 | Catalogue ouvert de profils de cible : ajouter d'autres technos | ✅ Existe | `crates/profiles/targets`, `apps/editor/src/ui/CatalogPage.tsx`, `crates/server/src/team_targets.rs` (voir [le catalogue](42-catalogue-de-technos.md)) |

Les étapes 1 à 5 forment le prototype ; les étapes 6 à 20 sont détaillées dans la [feuille de route](09-feuille-de-route.md). Le serveur MCP passe avant l'IA : c'est la connexion avec Claude Code qui distingue WordMobile d'un outil de maquette classique.

## Glossaire

| Terme | Définition |
| --- | --- |
| **Design** | Un fichier `.wordmobile.json` : des tokens, un ou plusieurs écrans, un brief |
| **Écran** (`Screen`) | Une page mobile, avec un appareil cible et un arbre d'éléments |
| **Élément** (`Element`) | Un nœud de l'arbre : texte, bouton, conteneur… (16 types) |
| **Conteneur** | Un élément qui a des enfants : `column`, `row`, `card`, `list` |
| **Token** | Une valeur nommée du thème : couleur, espacement, rayon, police |
| **Référence de token** | Une chaîne comme `color.primary` ou `space.4` qui pointe vers un token |
| **Brief** | Résumé en langage naturel du design, pour Claude Code (🔜 généré automatiquement plus tard) |
| **MCP** | Model Context Protocol : le standard qui permet à Claude Code d'appeler des outils externes |
