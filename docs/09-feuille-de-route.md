# 9. Feuille de route après le prototype

> **Toutes les étapes, jusqu'à la 21, ont une première version ✅** (24 décembre 2026). Chaque document d'étape dit ce qui manque encore. Le reste de cette page garde les raisons et l'ordre d'origine.

Seize fonctions ont été ajoutées au plan le 11 décembre 2026, en deux vagues, pour démarquer WordMobile des outils de maquette existants :

- **Première vague (8)** : l'**IA ciblée** rejoint l'**étape 4** du prototype, car elle prolonge directement le restyle par l'IA. Les sept autres deviennent les **étapes 6 à 12**.
- **Deuxième vague (8)** : les **étapes 13 à 20**, détaillées [plus bas](#deuxième-vague--étapes-13-à-20).
- **Étape 21** ✅ : le [catalogue de technos](42-catalogue-de-technos.md), ajouté avec la version universelle.

## Fondations F1 à F5

Depuis la décision « produit multi-utilisateurs » du 11 décembre 2026, cinq étapes de fondation se placent **entre l'étape 1 et l'étape 2** : validateur Rust + WASM, API Rust + PostgreSQL, comptes et droits, sécurité de base, déploiement et observabilité. Elles sont détaillées dans [Architecture produit](11-architecture-produit.md#impact-sur-la-feuille-de-route). La numérotation des étapes 2 à 21 ne change pas.

**F1 est faite** ✅ : le validateur Rust, compilé aussi en WebAssembly, avec ses tests partagés et son fuzzing. Voir [le validateur Rust](14-validateur-rust.md). **F2 est faite** ✅ : l'API Rust sur PostgreSQL, avec jetons d'accès, équipes, projets, designs validés et révisions. Voir [le serveur et l'API](15-serveur-api.md). **F3 est faite** ✅ : connexion par fournisseur d'identité OIDC, invitations, gestion des membres, et isolation des équipes assurée par PostgreSQL lui-même (sécurité au niveau des lignes). Voir [comptes et connexion](15-serveur-api.md#comptes-et-connexion-f3). **F4 est faite** ✅ : limites de débit partagées entre les copies du serveur (Redis), journal d'audit inviolable des actions sensibles, secrets lisibles depuis des fichiers, en-têtes de sécurité renforcés. Voir [sécurité de base](15-serveur-api.md#sécurité-de-base-f4). **F5 est prête** ✅ : image Docker, blueprint Render, contrôles de sécurité au démarrage, journaux, traces et métriques, sauvegardes chiffrées avec restauration vérifiée, audits de sécurité en CI. Voir [mise en ligne](16-mise-en-ligne.md) ; il reste à la brancher sur les comptes Supabase et Render. Les fondations sont terminées. **L'étape 2 a sa première tranche** ✅ : l'éditeur web (canevas mobile, palette de 26 éléments avec recherche par description et glisser-déposer, propriétés, tokens et préréglages de style, annuler / rétablir, validateur Rust en WebAssembly, enregistrement en ligne avec gestion des conflits). Voir [l'éditeur](17-editeur.md). **L'étape 3 est faite** ✅ : le serveur MCP dans le serveur Rust (six outils en lecture seule, jeton `wm_` ou OAuth par Supabase avec page de consentement dans l'éditeur, protocole 2026-07-28 et versions 2025) et les profils de cible React Native et Flutter. Voir [le serveur MCP](18-serveur-mcp.md) ; la connexion OAuth sera branchée avec la mise en ligne. **Les animations sont faites** ✅ (format 0.2, choix de Hadi : après l'étape 3) : tokens de mouvement, apparition, toucher et cascade, dans l'éditeur, le validateur, les profils et le brief. Voir [les animations](19-animations.md). **L'étape 4 est faite** ✅ : l'IA génère un écran, restyle un écran ou seulement la zone sélectionnée (IA ciblée), par une file de tâches dans PostgreSQL ; chaque réponse est vérifiée (tokens ajoutés seulement, textes gardés, validateur) puis appliquée dans l'éditeur, annulable. Voir [l'IA](20-ia.md) ; la clé de l'API Claude sera réglée avec la mise en ligne. **L'étape 5 est faite** ✅ : l'écran Accueil de ShopyLine en React Native et en Flutter (cette dernière écrite avec Codex), avec des tests qui relisent le design. Le prototype (étapes 1 à 5) est complet. Voir [la démo](21-demo-deux-technos.md).

## Vue d'ensemble

```mermaid
flowchart TB
    subgraph P1["Prototype · étapes 1 à 5"]
        direction LR
        S1["1 Schéma ✅"] --> S2["2 Éditeur manuel ✅"] --> S3["3 Serveur MCP ✅"] --> S4["4 IA + IA ciblée ✅"] --> S5["5 Démo sur 2 technos ✅"]
    end
    subgraph P2["Fidélité au projet · 6 et 7"]
        direction LR
        S6["6 Import du vrai projet"] --> S7["7 Aller-retour avec le code"]
    end
    subgraph P3["Itérer · 8 à 10"]
        direction LR
        S8["8 Historique et variantes"] ~~~ S9["9 Commentaires et notes"] ~~~ S10["10 Parcours entre écrans"]
    end
    subgraph P4["Vérifier · 11 et 12"]
        direction LR
        S11["11 Aperçu sur téléphone"] ~~~ S12["12 Sombre, tailles, accessibilité"]
    end
    subgraph P5["IA qui collabore · 13 à 15"]
        direction LR
        S13["13 Mode révisions"] ~~~ S14["14 États oubliés"] ~~~ S15["15 Mémoire du style"]
    end
    subgraph P6["Nouvelles entrées · 16 à 18"]
        direction LR
        S16["16 Capture → écran"] ~~~ S17["17 Prompt importé"] ~~~ S18["18 Dictée vocale"]
    end
    subgraph P7["Fiabilité · 19 et 20"]
        direction LR
        S19["19 Données réelles ✅"] ~~~ S20["20 Contrat de design ✅"]
    end
    P1 --> P2 --> P3 --> P4 --> P5 --> P6 --> P7
```

## Dépendances

Les flèches suivent ce dont chaque étape a besoin pour exister.

```mermaid
flowchart LR
    E2["2 Éditeur manuel"]
    E3["3 Serveur MCP"]
    E4["4 IA"]
    E4b["4 IA ciblée"]
    E6["6 Import du projet"]
    E7["7 Aller-retour code"]
    E8["8 Historique, variantes"]
    E9["9 Commentaires"]
    E10["10 Parcours"]
    E11["11 Aperçu téléphone"]
    E12["12 Sombre, tailles, a11y"]

    E4 --> E4b
    E3 --> E6 --> E7
    E3 --> E7
    E2 --> E8
    E2 --> E9
    E3 --> E9
    E2 --> E10
    E2 --> E11
    E2 --> E12
```

Les dépendances de la deuxième vague sont dans la colonne « Dépend de » du tableau plus bas : elles reposent presque toutes sur l'IA (4) et l'import du projet (6).

L'éditeur (étape 2) est la base de presque tout. L'import du projet (6) et l'aller-retour (7) dépendent du serveur MCP (3), car c'est Claude Code qui lit le vrai projet.

## Les fonctions une par une

| Étape | Fonction | Ce qu'elle apporte | Dépend de | Effet sur le format (`packages/schema`) |
| --- | --- | --- | --- | --- |
| 4 (ajout) | IA ciblée | « Rends cette zone plus moderne » sur une sélection seulement | 4 | Aucun : l'IA reçoit et renvoie un sous-arbre, validable avec le schéma existant |
| 6 ✅ (première tranche, [document 22](22-import-projet.md)) | Import du vrai projet | Lire couleurs, polices et composants de **n'importe quel projet** pour que l'éditeur dessine avec ces briques | 3 | Tokens importés ; nouvelle liste des composants du projet |
| 7 ✅ (première tranche, [document 23](23-comparer-ecran-reel.md)) | Aller-retour avec le code | Après application par Claude Code, relire l'écran réel et montrer les différences | 3, 6 | Aucun : la capture est gardée à côté du design |
| 8 ✅ ([document 24](24-historique-et-variantes.md)) | Historique et variantes | Comparer plusieurs versions d'un écran côte à côte, comme les révisions de Word | 2 | Aucun : versions et variantes sont rangées à côté du design |
| 9 ✅ ([document 25](25-notes.md)) | Commentaires et notes | Une note posée sur un élément, transmise à Claude Code comme consigne | 2, 3 | Champ facultatif `notes` sur tous les éléments |
| 10 ✅ ([document 26](26-parcours.md)) | Parcours entre écrans | Relier un bouton à un écran pour simuler la navigation | 2 | Champ facultatif `action` sur ce qu'on touche et sur les onglets, avec une règle de cohérence : l'écran cible doit exister |
| 11 ✅ ([document 27](27-apercu-telephone.md)) | Aperçu sur téléphone | Voir l'écran en direct sur son téléphone via un QR code | 2 | Aucun |
| 12 ✅ ([document 31](31-verifier.md)) | Sombre, tailles, accessibilité | Vérifier automatiquement le mode sombre, chaque taille d'écran, les contrastes et la taille des boutons | 2 | Aucun, voir ci-dessous |

## Deuxième vague : étapes 13 à 20

Validées le 11 décembre 2026. Comme le reste de ce document, rien n'est encore codé.

| Étape | Fonction | Ce qu'elle apporte | Dépend de | Effet sur le format (`packages/schema`) |
| --- | --- | --- | --- | --- |
| 13 ✅ ([document 32](32-relire.md)) | Mode révisions (comme Word) | Chaque changement proposé par l'IA s'affiche barré ou surligné ; on accepte ou refuse un par un | 4, 8 | Aucun : les changements attendent hors du design |
| 14 | États oubliés | L'IA repère qu'il manque l'écran de chargement, d'erreur ou de panier vide, et le propose | 4, 10 | ✅ `state` sur un écran, animations `loop` et `countUp` ([document 34](34-etats.md)) |
| 15 ✅ ([document 35](35-memoire-du-style.md)) | Mémoire de ton style | L'IA apprend ce que tu acceptes et refuses, et propose de plus en plus dans ton goût | 4, 13 | Aucun : préférences dans la base du serveur, par personne |
| 16 ✅ ([document 36](36-capture-vers-ecran.md)) | Capture → écran | Photo d'une app qui te plaît, recréée par l'IA avec tes couleurs et composants | 4, 6 | Aucun |
| 17 ✅ ([document 37](37-prompt-importe.md)) | Prompt importé d'une autre plateforme | Coller un prompt de design trouvé ailleurs ; WordMobile le génère avec les tokens et composants du projet | 4, 6 | Aucun : le prompt d'origine n'est pas gardé avec l'écran |
| 18 ✅ ([document 38](38-dictee-vocale.md)) | Dictée vocale | Décrire un écran à voix haute depuis le téléphone | 4, 11 | Aucun |
| 19 ✅ ([document 39](39-donnees-reelles.md)) | Données réelles | Remplir les écrans avec de vraies données du projet (noms longs, prix, images manquantes) pour voir les cas limites | 2, 6 | Jeu de données lié aux éléments |
| 20 ✅ ([document 40](40-contrat-de-design.md)) | Contrat de design | Des tests de captures comparées pour que Claude Code ne casse jamais un écran validé | 3, 7 | Capture de référence par écran validé |

En plus des étapes, à la demande de Hadi : le projet mobile s'écrit pendant qu'on dessine ✅ ([document 41](41-code-en-direct.md)), et changer ce code change l'écran ✅ ([document 43](43-modifier-le-code.md)). Ce projet répond : recherche, filtres, favoris, messages ✅ ([document 44](44-boutons-et-recherche.md)), panier et données gardées sur le téléphone ✅ ([document 45](45-panier-et-memoire.md)), fiche de chaque article ✅ ([document 46](46-fiche-de-chaque-article.md)). Les 14 modèles de départ répondent en entier ✅ ([document 47](47-modeles-complets.md)). Un formulaire ajoute sa ligne, et une réponse suit de page en page ✅ ([document 49](49-formulaires.md)).

Les étapes 16 et 17 servent à s'inspirer, pas à copier : le résultat utilise toujours le thème et les composants du projet.

### Points de sécurité propres à la deuxième vague

| Étape | Point à vérifier |
| --- | --- |
| 15 ✅ | Les préférences sont sur le serveur, comme les designs, et lisibles par leur auteur seul ; jamais de texte ni de couleur exacte |
| 16 ✅ | L'image n'est gardée que le temps de la demande ; ni logo, ni marque, ni donnée personnelle repris |
| 16 | Les photos partent vers l'API Claude : le dire clairement à l'utilisateur |
| 18 ✅ | Le navigateur transcrit la voix, parfois chez son éditeur (Apple, Google…) : dit avant la première écoute. WordMobile et Claude ne reçoivent que le texte |
| 17 ✅ | Un prompt copié d'ailleurs est du texte non fiable : il ne doit servir qu'à générer un design, jamais à donner des ordres à Claude Code |
| 19 | Les vraies données produits ne doivent pas être commitées dans ce dépôt public |

## Ce qui existe déjà et servira

Trois éléments du format actuel (✅ étape 1) préparent déjà ces fonctions :

| Existant | Fichier | Servira à |
| --- | --- | --- |
| `tokens.dark.color` (surcharges sombres) et `Screen.theme` | `tokens.ts`, `design.ts` | Étape 12, mode sombre. Attention : les couleurs sombres ne sont pas encore validées (problème connu n° 3 de la [page qualité](07-qualite-tests-securite.md#3-couleurs-sombres-non-vérifiées)) |
| `DEVICES` (iPhone 15, Pixel 8) | `design.ts` | Étape 12, vérification sur chaque taille d'écran |
| `alt` obligatoire sur `image` | `elements.ts` | Étape 12, accessibilité |
| `Issue { path, message }` | `validate.ts` | Étapes 9 et 12 : situer une note ou un problème sur un élément précis |
| `walk` | `validate.ts` | Étapes 4 (ajout) et 10 : trouver un sous-arbre ou tous les boutons d'un écran |

## Points à trancher plus tard

Ces questions n'ont pas encore de réponse. Elles seront décidées au début de l'étape concernée :

- **Étape 3** ✅ : premières technos décidées et faites : React Native et Flutter. Voir [Un outil universel](12-universel-cibles-et-adaptateurs.md) et [le serveur MCP](18-serveur-mcp.md).
- **Étape 8** ✅ : ni l'un ni l'autre. Les versions et les variantes sont dans la base du serveur, à côté du design ([document 24](24-historique-et-variantes.md)).
- **Étape 11** ✅ : ni réseau local ni app compagnon. Une page web, lue par le serveur avec un lien secret de deux heures ([document 27](27-apercu-telephone.md)).
- **Après l'étape 11** ✅, demandé par Hadi : une page derrière chaque bouton et un scénario d'utilisation ([document 28](28-pages-et-scenario.md)).
- **Étape 13** ✅ : les changements proposés sont hors du design, dans le brouillon du navigateur ([document 32](32-relire.md)).
- **Étape 15** ✅ : dans la base du serveur, une mémoire par personne, commune à ses projets ([document 35](35-memoire-du-style.md)).
- **Étape 16** ✅ : la disposition vient de la capture, le style vient du design ([document 36](36-capture-vers-ecran.md)).
- **Étape 17** ✅ : le prompt d'origine ne va ni dans le design ni à Claude Code ([document 37](37-prompt-importe.md)).
- **Étape 18** ✅ : le navigateur transcrit la voix, l'éditeur ouvert fait la demande à l'IA ([document 38](38-dictee-vocale.md)).
- **Étape 19** ✅ : Claude Code les envoie, ou un fichier JSON ou CSV ; elles restent hors du design ([document 39](39-donnees-reelles.md)).
- **Étape 21** ✅ : un guide vaut pour l'équipe qui l'ajoute ; il entre au catalogue par une PR relue ([document 42](42-catalogue-de-technos.md)).
- **Format** ✅ : `SCHEMA_VERSION` est passé à `0.2` avec les animations (13 décembre 2026, voir [les animations](19-animations.md)) ; une `0.1` reste lisible et `upgrade()` la passe en `0.2`. L'étape 9 y a ajouté `notes` ✅ et l'étape 10 `action` ✅. L'étape 13 n'a rien ajouté. Les étapes 19 et 20 ajouteront leurs champs de la même façon (champs facultatifs, nouvelle version si besoin).
