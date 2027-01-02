# Documentation technique de WordMobile

Cette documentation explique ce que fait WordMobile, comment le code est organisé et comment y contribuer. Elle est écrite pour un développeur qui arrive dans l'équipe.

> **À lire d'abord : ce qui existe et ce qui est prévu.**
> Le dépôt a fini les **fondations F1 à F5** et en est à l'**étape 6 sur 21** (le prototype couvre les étapes 1 à 5). Le code qui existe aujourd'hui : le **format de design** (`packages/schema`, en TypeScript) et son **validateur Rust** (`crates/validator`), compilé aussi en WebAssembly, avec des tests partagés et du fuzzing, et le **serveur Rust** (`crates/server`) : une API sur PostgreSQL avec comptes OIDC, équipes, sécurité par ligne, limites de débit et journal d'audit, prête à être mise en ligne (image Docker, blueprint Render, sauvegardes testées ; pas encore en ligne), et l'**éditeur web** (`apps/editor`, TypeScript + React) : canevas mobile, palette, propriétés, tokens, validateur WASM, enregistrement en ligne, et le **serveur MCP** (dans `crates/server`, avec les profils de cible de `crates/profiles`) : Claude Code y lit les écrans, en lecture seule, et l'**IA** (étape 4) : générer un écran, restyler un écran ou une zone sélectionnée, par une file de tâches côté serveur (clé de l'API Claude à régler pour la mise en ligne), et les **démos** (étape 5, `demos/`) : l'écran Accueil de ShopyLine en React Native et en Flutter (✅), et l'**import de n'importe quel projet** (étape 6) : Claude Code envoie le thème et les composants maison du vrai projet, l'éditeur reprend le thème et le brief cite les composants (✅ première tranche). L'architecture de référence est dans les documents 11 et 12.
> Dans toute la documentation, chaque élément est marqué **✅ Existe** ou **🔜 Prévu**. Les diagrammes dessinent le prévu en pointillés.

## Sommaire

Les documents sont rangés du plus important au plus détaillé.

| # | Document | Ce qu'on y apprend |
| --- | --- | --- |
| 1 | [Vue d'ensemble](01-vue-d-ensemble.md) | Le problème, le fonctionnement, l'état du projet |
| 2 | [Architecture](02-architecture.md) | Architecture globale, composants, parcours des données |
| 3 | [Diagrammes de séquence](03-sequences.md) | Les fonctionnalités principales pas à pas |
| 4 | [Modèle de données](04-modele-de-donnees.md) | Le format `.wordmobile.json` (la base PostgreSQL est décrite dans le doc 15) |
| 5 | [Référence du code](05-reference-code.md) | Chaque fichier, type et fonction importants |
| 6 | [Technologies](06-technologies.md) | Les choix techniques et leurs raisons |
| 7 | [Qualité, tests et sécurité](07-qualite-tests-securite.md) | Tests, problèmes connus, sécurité, améliorations |
| 8 | [Guide du nouveau développeur](08-guide-developpeur.md) | Installer, comprendre, modifier : un exemple complet |
| 9 | [Feuille de route](09-feuille-de-route.md) | Les étapes 6 à 21 après le prototype (✅ toutes faites) |
| 10 | [Architecture cible](10-architecture-cible.md) | Où vivra chaque fonction des 20 étapes : modules, outils MCP, stockage, flux, sécurité (🔜 proposition) |
| 11 | [Architecture produit](11-architecture-produit.md) | **Version multi-utilisateurs** : stack Rust + TypeScript, PostgreSQL, sécurité en profondeur, stabilité sous charge (🔜 remplace le doc 10 pour le produit) |
| 12 | [Un outil universel](12-universel-cibles-et-adaptateurs.md) | Tous les projets, toutes les technos : profils de cible (✅ sept technos) et de projet, import générique (🔜) |
| 14 | [Le validateur Rust](14-validateur-rust.md) | Fondation F1 : règles, codes d'erreur, limites anti-fichiers piégés, WebAssembly, tests (✅) |
| 15 | [Le serveur et l'API](15-serveur-api.md) | Fondations F2, F3 et F4 : lancer en local, routes, comptes OIDC, invitations, erreurs, révisions, base PostgreSQL et sécurité par ligne, limites partagées (Redis), journal d'audit, secrets, tests (✅) |
| 16 | [Mise en ligne](16-mise-en-ligne.md) | Fondation F5 : mise en ligne pas à pas (Supabase, Render), contrôles au démarrage, journaux, traces et métriques, sauvegardes chiffrées et restauration, audits de sécurité (✅ prêt, 🔜 à brancher) |
| 17 | [L'éditeur web](17-editeur.md) | Étape 2 : ce qu'on peut faire, lancer en local, brancher Supabase Auth, organisation du code, palette et préréglages, sécurité (CSP, CORS, pas de cookie), tests de bout en bout (✅ première tranche) |
| 18 | [Le serveur MCP](18-serveur-mcp.md) | Étape 3 : brancher Claude Code (jeton ou OAuth), brancher Claude ou ChatGPT, les outils qui lisent et ceux qui dessinent, le brief, les profils React Native et Flutter, le protocole (2026-07-28 et versions 2025), sécurité, tests (✅, OAuth à brancher) |
| 19 | [Les animations](19-animations.md) | Format 0.2 : tokens de mouvement, apparition, toucher, cascade, règles du validateur, passage 0.1 → 0.2, profils React Native et Flutter, brief, éditeur (✅) |
| 20 | [L'IA](20-ia.md) | Étape 4 : générer un écran, restyler un écran ou une zone (IA ciblée), file de tâches dans PostgreSQL, vérifications de la réponse, quotas, réglages du modèle, sécurité, tests avec un faux Claude (✅, clé à régler en ligne) |
| 22 | [Importer n'importe quel projet](22-import-projet.md) | Étape 6 : profil de projet (techno, thème, composants maison) envoyé par Claude Code avec `push_project_profile`, onglet Projet de l'éditeur, brief « Le vrai projet », sécurité (✅ première tranche) |
| 21 | [Démo sur deux technos](21-demo-deux-technos.md) | Étape 5 : l'écran Accueil ShopyLine en React Native et en Flutter (écrite avec Codex), tests qui relisent le design (✅), ce que les démos ont appris sur le format |
| 23 | [Comparer l'écran réel au design](23-comparer-ecran-reel.md) | Étape 7 : capture envoyée par Claude Code, comparaison élément par élément dans le navigateur, tolérances, onglet Comparer, demande de correction, sécurité (✅ première tranche) |
| 24 | [Historique et variantes d'un écran](24-historique-et-variantes.md) | Étape 8 : versions nommées, variantes, comparaison côte à côte, liste des changements, reprise d'un ancien écran (✅) |
| 25 | [Notes sur les éléments](25-notes.md) | Étape 9 : consignes posées sur un élément ou sur l'écran, onglet Notes, section « Notes à appliquer » du brief, notes réglées, sécurité (✅) |
| 26 | [Parcours entre écrans](26-parcours.md) | Étape 10 : relier un élément à un écran, onglet Parcours (navigation simulée), section « Navigation » du brief, profils de cible `/3` (✅) |
| 27 | [Aperçu sur téléphone](27-apercu-telephone.md) | Étape 11 : QR code, page `/telephone` en taille réelle, suivi en direct, lien secret à durée courte, essai en Wi-Fi (✅) |
| 28 | [Une page derrière chaque bouton, et le scénario](28-pages-et-scenario.md) | Créer et relier les pages manquantes sans IA, scénario d'utilisation joué dans l'onglet Parcours (✅) |
| 29 | [Choisir une zone, visuels 2D et 3D](29-zone-et-visuels.md) | Désigner un élément ou une place vide, y ajouter dessin 2D, scène 3D, graphique, tableau ou diagramme, à la main ou avec l'IA (✅) |
| 30 | [Démarrer un projet](30-demarrer-un-projet.md) | Page de démarrage : langage du projet (champ `target`, transmis par `get_screen`), 14 modèles déjà reliés, exemple blanc, ajouter un modèle (✅) |
| 31 | [Vérifier : sombre, tailles, accessibilité](31-verifier.md) | Étape 12 : contrastes, création des couleurs sombres, cinq tailles de téléphone, texte agrandi, zones à toucher, corrections en un clic (✅) |
| 32 | [Relire les changements de l'IA](32-relire.md) | Étape 13 : ajouts surlignés, retraits barrés, accepter ou refuser un par un, retouches à la main gardées (✅) |
| 33 | [L'interface du studio](33-interface-studio.md) | L'habillage repris de la maquette de Hadi (`design/`) : couleurs, colonnes, aperçu plein écran, export, scénario guidé (✅) |
| 34 | [Les états d'un écran](34-etats.md) | Étape 14 : repérer et dessiner chargement, vide et erreur, champ `state`, pulsation et nombre qui défile, brief « Un état, pas une page » (✅) |
| 35 | [La mémoire du style](35-memoire-du-style.md) | Étape 15 : ce que l'IA retient des changements acceptés et refusés, comment elle s'en sert, comment l'oublier (✅) |
| 36 | [Capture vers écran](36-capture-vers-ecran.md) | Étape 16 : recréer un écran depuis une image, avec le style du projet ; chemin et effacement de l'image (✅) |
| 37 | [Prompt importé](37-prompt-importe.md) | Étape 17 : créer un écran depuis un prompt trouvé ailleurs, traité comme une description et jamais comme un ordre (✅) |
| 38 | [Dictée vocale](38-dictee-vocale.md) | Étape 18 : dicter une demande depuis le téléphone, si l'éditeur l'accepte ; le son ne passe jamais par WordMobile (✅) |
| 39 | [Données réelles](39-donnees-reelles.md) | Étape 19 : remplir ses écrans avec les données du projet et voir ce qui casse (✅) |
| 40 | [Contrat de design](40-contrat-de-design.md) | Étape 20 : valider un écran et empêcher le code de le casser (✅) |
| 41 | [Le code en direct](41-code-en-direct.md) | Le projet React Native ou Flutter s'écrit pendant qu'on dessine : panneau Code, téléchargement, dossier relié (✅) |
| 42 | [Catalogue de technos](42-catalogue-de-technos.md) | Étape 21 : les sept guides et leur statut, ajouter le guide de sa techno, proposer un guide (✅) |
| 43 | [Modifier le code](43-modifier-le-code.md) | Le panneau Code s'écrit, et l'écran suit ; ce que l'écran ne montre pas est gardé, en ligne avec le projet (✅) |
| 44 | [Boutons et recherche qui marchent](44-boutons-et-recherche.md) | Recherche, filtres, favoris, messages : le même comportement dans l'aperçu et dans le code écrit (✅) |
| 45 | [Panier et mémoire de l'application](45-panier-et-memoire.md) | « Ajouter au panier » remplit le panier ; favoris, messages et panier restent enregistrés (✅) |
| 46 | [La fiche de chaque article](46-fiche-de-chaque-article.md) | Chaque carte du catalogue ouvre la fiche de son article (✅) |
| 47 | [Des modèles où tout répond](47-modeles-complets.md) | Les 14 modèles de départ, complétés et touchés bouton par bouton dans l'aperçu et dans l'application écrite (✅) |
| 48 | [Relier Claude ou ChatGPT, WordMobile et GitHub](48-github.md) | Le code de l'application envoyé dans un dépôt, par une pull request ; lien permanent, règles, jeton, sécurité, limites (✅, à essayer sur un vrai dépôt) |
| 49 | [Des formulaires qui font vraiment quelque chose](49-formulaires.md) | Un formulaire ajoute sa ligne à la liste ; ce qu'on choisit ou tape suit sur les pages d'après (✅) |
| 50 | [La base de données et l'hébergement](50-base-et-hebergement.md) | PostgreSQL, Supabase ou Neon ; Vercel, Cloudflare, Render ou Docker : le serveur écrit avec l'application, sécurité, limites (✅, à essayer dans un vrai compte) |
| 51 | [Les comptes des clients](51-comptes.md) | Inscription, connexion, mes commandes et effacement du compte, lus dans le dessin, avec le vrai serveur ; sécurité, limites (✅, à essayer sur un téléphone) |
| 52 | [Le paiement](52-paiement.md) | Carte sur la page de Stripe, ou à la livraison ; double envoi, abandon, avis signés, limites (✅, à essayer avec un vrai compte Stripe) |
| 53 | [Mettre l'application en ligne](53-mise-en-ligne.md) | Page pas à pas : base, tables à coller, serveur, vérification, version web ; aucun mot de passe dans WordMobile (✅, essayé en vrai avec Supabase et Render) |
| 54 | [La page d'accueil et ses vidéos](54-page-d-accueil.md) | Première page du site : présentation, sept vidéos filmées sur le vrai éditeur, connexion |
| 55 | [La bibliothèque « Idées »](55-bibliotheque.md) | Animations et styles à appliquer d'un clic, demandes à copier pour Claude ou ChatGPT |
| 56 | [Ses propres photos](56-photos.md) | Le dossier « Photos » du projet : importer, choisir l'endroit exact, les retrouver en ligne, sur le téléphone et dans le code |
| 57 | [Un projet à jour tout seul](57-projet-a-jour.md) | Ce que Claude, ChatGPT ou une autre fenêtre enregistre arrive dans le studio ouvert, sans perdre le travail en cours |
| 58 | [L'espace client](58-espace-client.md) | Ses projets, ses connecteurs, l'activité, son compte, et le mode nuit de WordMobile |
| 59 | [Travailler à plusieurs](59-travailler-a-plusieurs.md) | Partager un seul projet par un lien, choisir les droits, répondre à une invitation |
| 60 | [Les photos d'exemple](60-photos-d-exemple.md) | De vraies photos libres de droits à la place de celles que le design n'a pas encore, partout et dans le code |
| 61 | [« Pas à pas »](61-pas-a-pas.md) | La page des vidéos d'explication, et le bouton vidéo de chaque étape (✅) |

## En une phrase

On dessine un écran dans WordMobile, il est enregistré dans un fichier JSON validé, et son code s'écrit en même temps (React Native ou Flutter). Pour un projet qui existe déjà, Claude Code lit ce fichier et l'applique, quelle que soit sa techno.

## Sources

Tout ce qui est décrit comme existant vient du code de ce dépôt (branche `step-1-schema`). Ce qui est prévu vient du document de conception du projet (spec produit et plan technique, décembre 2026).

## Licence

Le projet est sous licence [AGPL-3.0](../LICENSE). Voir la section Licence du [README](../README.md#licence).
