# Relier Claude ou ChatGPT, WordMobile et GitHub

> État : ✅ construit le 24 décembre 2026, à la demande de Hadi. Essayé contre un faux GitHub, puis avec le vrai par Hadi le 2 janvier 2027.

```mermaid
flowchart LR
    C["Claude ou ChatGPT<br/>(abonnement de la personne)"] -->|"plugin : dessine les écrans"| W["WordMobile<br/>écran + code"]
    W -->|"Exporter, GitHub :<br/>pull request"| G["Dépôt GitHub<br/>de la personne"]
    G -.->|"connecteur GitHub<br/>de Claude ou de ChatGPT"| C
```

1. **Claude ou ChatGPT vers WordMobile** : le [plugin](18-serveur-mcp.md#brancher-claude-ou-chatgpt).
2. **WordMobile vers GitHub** : ce document.
3. **GitHub vers Claude ou ChatGPT** : leurs propres connecteurs GitHub, sans rien à faire dans WordMobile.

WordMobile ne demande de payer aucune de ces liaisons : pas de clé d'API d'IA, et une GitHub App est gratuite.

## Relier GitHub une fois

> État : ✅ ouvert le 2 janvier 2027 et essayé par Hadi avec son compte GitHub. Sur un autre serveur, il reste fermé tant que la GitHub App n'est pas réglée ([docs/16](16-mise-en-ligne.md#6-github)). En vidéo dans les connecteurs et dans *Exporter* ([docs/54](54-page-d-accueil.md#envoyer-le-code-sur-github)).

1. Page **Exporter**, partie **2. GitHub**, ou **Mon espace**, **Connecteurs** : **Relier GitHub**. GitHub s'ouvre dans un autre onglet.
2. Accepter, puis choisir ses dépôts (« Only select repositories »).
3. Revenir : la liste des dépôts est là. **Envoyer sur GitHub**, maintenant et les fois suivantes, sans jeton.

```mermaid
sequenceDiagram
    participant N as Navigateur
    participant S as Serveur WordMobile
    participant G as GitHub
    N->>S: POST /v1/me/github/start
    S-->>N: adresse de GitHub, demande signée pour cette personne
    N->>G: la personne accepte
    G-->>N: /github?code&state
    N->>S: POST /v1/me/github (code, state)
    S->>G: échange le code (secret, PKCE)
    S->>S: garde les deux jetons, chiffrés
    N->>S: à chaque envoi, POST /v1/me/github/token
    S-->>N: jeton de 8 h au plus
    N->>G: l'envoi, directement
```

Le lien dure tant qu'on s'en sert : GitHub le ferme après six mois sans envoi. **Retirer l'accès**, dans les connecteurs, l'efface ici et chez GitHub.

| Cas | Ce qui se passe |
| --- | --- |
| Accès retiré sur GitHub | Vu au prochain envoi : le lien est effacé, « Relier GitHub » revient |
| GitHub en panne | Le lien reste, on réessaie |
| Deux onglets en même temps | Un seul renouvellement : la ligne est verrouillée |
| Pas de compte WordMobile, jeton `wm_`, ou serveur sans GitHub App | L'envoi avec un jeton, ci-dessous |

## Envoyer avec un jeton

Sans compte WordMobile, ou avec **Utiliser plutôt un jeton** :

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

- Le navigateur parle **directement** à `https://api.github.com`, seule adresse ajoutée à la politique de sécurité de l'éditeur. Le code de l'application ne passe pas par le serveur WordMobile.
- Un jeton collé ne va qu'à GitHub et reste en mémoire : ni disque, ni `localStorage`, ni journal. Recharger la page l'oublie. Seul le nom du dépôt est gardé.
- Avec le lien permanent, GitHub limite l'accès aux dépôts choisis, aux droits `Contents` et `Pull requests`, et à ce que la personne peut déjà faire elle-même.
- Les jetons gardés sont chiffrés (AES-256-GCM, liés à la personne). La clé est tirée du secret de la GitHub App, qui n'est pas dans la base : une copie de la base ne donne aucun accès. Changer ce secret défait les liens.
- Un jeton d'API `wm_` ou une application reliée (Claude, ChatGPT) ne peut ni relier, ni obtenir un jeton GitHub.
- La demande est signée pour une personne et vaut 15 minutes : un lien préparé par quelqu'un d'autre est refusé.
- Les chemins des fichiers sont vérifiés comme pour le dossier relié.

## Code et tests

| Fichier | Rôle |
| --- | --- |
| `apps/editor/src/codegen/github.ts` | L'envoi : dépôt, branche, arbre, commit, pull request, messages d'erreur |
| `apps/editor/src/codegen/folder.ts` | La règle « ne toucher qu'à ce que WordMobile a écrit », partagée avec le dossier relié |
| `apps/editor/src/ui/GitHubSend.tsx` | Le formulaire de la page Exporter |
| `crates/server/src/github.rs`, `src/routes/github.rs`, migration `0022` | Le lien permanent : demande, échange, chiffrement, renouvellement, retrait |
| `crates/server/tests/github.rs` | Le lien contre un faux GitHub : isolement entre personnes, panne, accès retiré, onglets simultanés |
| `apps/editor/src/ui/useGitHubLink.ts`, `GitHubPage.tsx` | Le lien vu de l'éditeur, et la page `/github` |
| `apps/editor/test/githubLink.test.tsx` | Relier, envoyer, retirer, et les refus |
| `apps/editor/test/github.test.tsx` (11) | Chaque ligne du tableau ci-dessus, les refus de GitHub, le jeton jamais gardé |
| `apps/editor/e2e/github.e2e.mjs` | L'éditeur publié, avec sa politique de sécurité, contre `fake-github.mjs` |

## Limites

- Un changement fait sur GitHub ne revient pas dans le design.
- WordMobile ne crée pas le dépôt.
