# 9. Feuille de route après le prototype

> **Tout ce document est 🔜 Prévu.** Aucune de ces fonctions n'a de code aujourd'hui. Les choix techniques de chaque étape restent à faire au moment de la commencer.

Huit fonctions ont été ajoutées au plan le 11 décembre 2026 pour démarquer WordMobile des outils de maquette existants :

- **L'IA ciblée** rejoint l'**étape 4** du prototype, car elle prolonge directement le restyle par l'IA.
- **Les sept autres** deviennent les **étapes 6 à 12**, après le prototype.

## Vue d'ensemble

```mermaid
flowchart LR
    subgraph P1["Prototype · étapes 1 à 5"]
        direction TB
        S1["1 Schéma ✅"] --> S2["2 Éditeur manuel"] --> S3["3 Serveur MCP"] --> S4["4 IA + IA ciblée"] --> S5["5 Démo ShopyLine"]
    end
    subgraph P2["Fidélité au projet · 6 et 7"]
        direction TB
        S6["6 Import du vrai projet"] --> S7["7 Aller-retour avec le code"]
    end
    subgraph P3["Itérer · 8 à 10"]
        direction TB
        S8["8 Historique et variantes"]
        S9["9 Commentaires et notes"]
        S10["10 Parcours entre écrans"]
    end
    subgraph P4["Vérifier · 11 et 12"]
        direction TB
        S11["11 Aperçu sur téléphone"]
        S12["12 Sombre, tailles, accessibilité"]
    end
    P1 --> P2 --> P3 --> P4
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

L'éditeur (étape 2) est la base de presque tout. L'import du projet (6) et l'aller-retour (7) dépendent du serveur MCP (3), car c'est Claude Code qui lit le vrai projet.

## Les fonctions une par une

| Étape | Fonction | Ce qu'elle apporte | Dépend de | Effet sur le format (`packages/schema`) |
| --- | --- | --- | --- | --- |
| 4 (ajout) | IA ciblée | « Rends cette zone plus moderne » sur une sélection seulement | 4 | Aucun : l'IA reçoit et renvoie un sous-arbre, validable avec le schéma existant |
| 6 | Import du vrai projet | Lire couleurs, polices et composants de ShopyLine pour que l'éditeur dessine avec ces briques | 3 | Tokens importés ; nouvelle liste des composants du projet |
| 7 | Aller-retour avec le code | Après application par Claude Code, relire l'écran réel et montrer les différences | 3, 6 | Capture de l'écran réel à comparer à celle du design |
| 8 | Historique et variantes | Comparer plusieurs versions d'un écran côte à côte, comme les révisions de Word | 2 | Versions et variantes par écran |
| 9 | Commentaires et notes | Une note posée sur un élément, transmise à Claude Code comme consigne | 2, 3 | Nouveau champ de notes sur les éléments |
| 10 | Parcours entre écrans | Relier un bouton à un écran pour simuler la navigation | 2 | Action « aller à l'écran » sur les boutons, avec une règle de cohérence : l'écran cible doit exister |
| 11 | Aperçu sur téléphone | Voir l'écran en direct sur son téléphone via un QR code | 2 | Aucun |
| 12 | Sombre, tailles, accessibilité | Vérifier automatiquement le mode sombre, chaque taille d'écran, les contrastes et la taille des boutons | 2 | Aucun, voir ci-dessous |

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

- **Étape 6** : quelle techno utilise ShopyLine (React Native, Flutter, autre) ? Elle décide de la façon de lire ses composants.
- **Étape 8** : les versions vivent-elles dans le fichier `.wordmobile.json`, ou dans des fichiers séparés ?
- **Étape 11** : comment servir l'aperçu au téléphone (réseau local, app compagnon) ? Aucun choix n'est fait.
- **Format** : les étapes 8, 9 et 10 changent le format. Il faudra passer `SCHEMA_VERSION` à `0.2` et écrire une migration pour les fichiers en `0.1`.
