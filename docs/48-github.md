# Relier Claude ou ChatGPT, WordMobile et GitHub

> État : ✅ construit le 24 décembre 2026, à la demande de Hadi. Essayé dans l'éditeur publié contre un faux GitHub ; **pas encore sur un vrai dépôt**.

```mermaid
flowchart LR
    C["Claude ou ChatGPT<br/>(abonnement de la personne)"] -->|"plugin : dessine les écrans"| W["WordMobile<br/>écran + code"]
    W -->|"Exporter, GitHub :<br/>pull request"| G["Dépôt GitHub<br/>de la personne"]
    G -.->|"connecteur GitHub<br/>de Claude ou de ChatGPT"| C
```

1. **Claude ou ChatGPT vers WordMobile** : le [plugin](18-serveur-mcp.md#brancher-claude-ou-chatgpt).
2. **WordMobile vers GitHub** : ce document.
3. **GitHub vers Claude ou ChatGPT** : leurs propres connecteurs GitHub, sans rien à faire dans WordMobile.

WordMobile ne demande de payer aucune de ces liaisons : pas de clé d'API d'IA, pas de service entre l'éditeur et GitHub.

## Envoyer l'application

Page **Exporter**, partie **2. GitHub**, **Relier GitHub** :

1. Écrire le dépôt (`mon-compte/mon-application`) ou coller son adresse. Il doit déjà exister ; il peut être vide.
2. **Créer le jeton sur GitHub** ouvre la page de GitHub déjà remplie (30 jours, `Contents` et `Pull requests` en écriture). Choisir « Only select repositories » et ce seul dépôt, puis copier le jeton.
3. **Envoyer sur GitHub**. Une pull request s'ouvre avec toute l'application ; la personne l'accepte sur GitHub.

L'envoi se fait au bouton, pas à chaque changement.

## Les règles

| Cas | Ce qui se passe |
| --- | --- |
| Branche principale | Jamais changée par un envoi. Exception : un dépôt sans aucun commit reçoit d'abord un `README.md`, car GitHub n'ouvre pas de pull request sans cela |
| Pull request encore ouverte | Le nouvel envoi s'y ajoute |
| Pull request acceptée ou fermée | Une autre s'ouvre, à partir de la branche principale |
| Rien de neuf | Rien n'est envoyé |
| Fichier changé sur GitHub | Laissé tel quel, et dit à la personne. Même règle que pour le [dossier relié](41-code-en-direct.md#le-dossier-relié), avec le même `wordmobile.generated.json` |
| Dépôt qui contient déjà autre chose | L'application va dans un dossier à son nom |
| Quelqu'un change la branche pendant l'envoi | Refus, sans écraser (`force: false`) |

## Sécurité

- Le navigateur parle **directement** à `https://api.github.com`, seule adresse ajoutée à la politique de sécurité de l'éditeur. Le jeton ne passe pas par le serveur WordMobile.
- Le jeton reste en mémoire : ni disque, ni `localStorage`, ni journal. Recharger la page l'oublie. Seul le nom du dépôt est gardé.
- Les chemins des fichiers sont vérifiés comme pour le dossier relié.

## Code et tests

| Fichier | Rôle |
| --- | --- |
| `apps/editor/src/codegen/github.ts` | L'envoi : dépôt, branche, arbre, commit, pull request, messages d'erreur |
| `apps/editor/src/codegen/folder.ts` | La règle « ne toucher qu'à ce que WordMobile a écrit », partagée avec le dossier relié |
| `apps/editor/src/ui/GitHubSend.tsx` | Le formulaire de la page Exporter |
| `apps/editor/test/github.test.tsx` (11) | Chaque ligne du tableau ci-dessus, les refus de GitHub, le jeton jamais gardé |
| `apps/editor/e2e/github.e2e.mjs` | L'éditeur publié, avec sa politique de sécurité, contre `fake-github.mjs` |

## Limites

- Il faut copier un jeton. Un vrai bouton « Se connecter avec GitHub » demande une application GitHub déclarée et un serveur en ligne : à faire après la [mise en ligne](16-mise-en-ligne.md).
- Un changement fait sur GitHub ne revient pas dans le design.
- WordMobile ne crée pas le dépôt.
