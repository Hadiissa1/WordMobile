# 17. L'éditeur web (étape 2)

> **État : ✅ Existe (première tranche de l'étape 2).** Code : `apps/editor` (TypeScript + React, construit avec Vite). Côté serveur, l'étape ajoute les règles CORS (`CORS_ALLOWED_ORIGINS`). Ce qui manque encore est listé [en bas](#ce-qui-nest-pas-encore-fait).

L'éditeur est la page web où l'on dessine un écran mobile : on part d'un téléphone vierge, on pose des éléments à la main, on règle leurs propriétés et les tokens (couleurs, espacements, rayons, polices), puis on enregistre le design en ligne. Claude Code le lira ensuite (étape 3) pour l'appliquer dans le vrai projet.

```mermaid
flowchart LR
    subgraph NAV["Navigateur"]
        ED["Éditeur<br/>apps/editor ✅"]
        WASM["Validateur Rust<br/>en WebAssembly ✅"]
        LS[("Brouillon local<br/>localStorage ✅")]
    end
    AUTH["Supabase Auth ✅<br/>(lien e-mail, GitHub...)"]
    API["Serveur Rust<br/>crates/server ✅"]
    DB[("PostgreSQL")]
    ED -->|"chaque modification"| WASM
    ED --> LS
    ED -->|"connexion"| AUTH
    AUTH -->|"jeton signé"| ED
    ED -->|"Authorization: Bearer<br/>If-Match: révision"| API
    API -->|"même validateur"| DB
```

## Ce qu'on peut faire

| Fonction | Comment |
| --- | --- |
| Démarrer un projet | Au premier lancement et avec « Nouveau » : choisir le langage du projet, puis un modèle complet ou un exemple blanc. Détails : [démarrer un projet](30-demarrer-un-projet.md) |
| Partir d'un téléphone vierge | « Exemple blanc » : un écran à la taille d'un appareil de la techno avec une zone de contenu défilante, les tokens du préréglage « Minimal clair » et les rythmes d'animation par défaut (format 0.2) |
| Ajouter des éléments | Palette à gauche, rangée par catégories (mise en page, texte, actions, saisie, images, navigation, modèles). **Glisser** un élément sur le téléphone ou dans les calques le pose à l'endroit voulu. Un clic ajoute l'élément dans le conteneur sélectionné, ou juste après l'élément sélectionné. Sans sélection : la barre de titre va en haut, la barre d'onglets en bas, le reste dans la zone de contenu |
| Chercher un élément par sa description | « le menu du bas avec les icônes » → Barre d'onglets ; « photo de profil ronde » → Avatar. Les accents et majuscules ne comptent pas |
| Modifier un élément | Clic sur l'élément dans le téléphone ou dans les calques, puis onglet « Style » : texte, variante, rôle (l'intention pour Claude Code), couleurs, arrondi, marges, largeur et hauteur (`fill`, `hug` ou valeur), flex, bordure, opacité, ombre, et les réglages propres à chaque type (onglets, actions de la barre de titre...) |
| Écrire dans un texte | **Double-clic** sur un texte, un bouton, un champ ou une barre de titre du téléphone : on écrit sur place. Entrée garde, Maj + Entrée va à la ligne (textes), Échap laisse le texte d'avant (`src/ui/TextEdit.tsx`) |
| Réorganiser | **Glisser-déposer** un élément dans le téléphone ou dans les calques (voir [plus bas](#le-glisser-déposer)). Ou, au clavier et à la souris, onglet « Calques » : monter, descendre, ranger dans le conteneur au-dessus, sortir du conteneur, dupliquer, supprimer |
| Animer | Onglet « Animation » : apparition (fondu, fondu en montant, arrive du bas, grandit), rythme et délai ; rétrécit au toucher (boutons, cartes, lignes, images, icônes) ; enfants en cascade (conteneurs). Le téléphone joue les animations ; « Rejouer les animations » les relance. Détails : [les animations](19-animations.md) |
| Voir et prendre le code | Panneau **Code** à côté du téléphone : le projet React Native, Flutter, Jetpack Compose ou SwiftUI, réécrit à chaque changement, à télécharger ou à relier à un dossier. Le code s'y modifie aussi, et l'écran suit. Détails : [le code en direct](41-code-en-direct.md), [modifier le code](43-modifier-le-code.md) |
| Demander à l'IA | Onglet **✦ IA** (projet en ligne) : créer un nouvel écran, restyler l'écran, ou restyler seulement l'élément sélectionné. Un nouvel écran s'applique aussitôt ; un restyle ou une modification se relit d'abord. Détails : [l'IA](20-ia.md) |
| Relire les changements de l'IA | Onglet **Relire** : ajouts surlignés, retraits barrés, chaque changement accepté ou refusé. Détails : [relire](32-relire.md) |
| Reprendre le thème du vrai projet | Onglet **Projet** (projet en ligne) : le profil envoyé par Claude Code (techno, couleurs, composants maison), la liste des changements, puis « Reprendre le thème du projet » et « Annuler ». Détails : [l'import](22-import-projet.md) |
| Comparer à l'écran réel | Onglet **Comparer** : design et capture côte à côte, écarts listés, demande de correction à copier. La capture vient de Claude Code (projet en ligne) ou d'une image de l'ordinateur (sans compte). Détails : [la comparaison](23-comparer-ecran-reel.md) |
| Voir et reprendre un ancien état | Onglet **Historique** : une révision, une version nommée ou une variante à côté de l'écran en cours, changements listés, reprise annulable. Demande un projet en ligne. Détails : [l'historique](24-historique-et-variantes.md) |
| Laisser une consigne à Claude Code | Onglet **Notes** : une note sur l'élément sélectionné, ou sur tout l'écran. Pastille sur l'élément, « Réglée » quand c'est fait. Détails : [les notes](25-notes.md) |
| Relier les écrans et essayer la navigation | Onglet Style, « Au toucher » : ouvrir un écran ou revenir. Onglet **Parcours** : le téléphone où les liens marchent. Détails : [le parcours](26-parcours.md) |
| Changer le style d'un coup | Onglet « Thème » → préréglages. Les éléments gardent leurs références (`color.primary`...) : seul le rendu change |
| Régler les tokens | Couleurs claires et sombres, espacements, rayons, police et variantes de texte, rythmes d'animation (durée, courbe). Ajouter ou retirer un token |
| Plusieurs écrans | Onglets au-dessus du téléphone ; sans élément sélectionné, le panneau de droite règle l'écran (nom, id, appareil, thème) |
| Aperçu clair ou sombre | Bouton « Clair / Sombre » : les surcharges `tokens.dark` s'appliquent |
| Vérifier le sombre, les tailles et l'accessibilité | Onglet **Vérifier** : l'écran sur cinq téléphones, ou en clair et en sombre, problèmes encadrés et corrections en un clic. Détails : [vérifier](31-verifier.md) |
| Annuler, rétablir | Boutons ou `Ctrl+Z`, `Ctrl+Maj+Z` / `Ctrl+Y`. Les frappes dans un même champ comptent pour une seule étape |
| Vérifier en continu | Badge en haut à droite : le **validateur Rust** (le même que celui du serveur) vérifie le design à chaque modification. Les problèmes sont listés sous le téléphone ; un clic sélectionne l'élément fautif, encadré en rouge |
| Ne rien perdre | Le brouillon est gardé dans le navigateur à chaque modification, même si la page se ferme aussitôt |
| Fichiers | « Ouvrir… » un `.wordmobile.json` (vérifié avant d'être ouvert ; une version `0.1` passe en `0.2`) ; « Exporter » ouvre la page du brief, de l'accès MCP et du fichier à télécharger ([doc 33](33-interface-studio.md)) |
| Enregistrer en ligne | « Se connecter », puis « Projets en ligne » : choisir l'équipe, ouvrir un projet, ou créer un projet avec le design en cours. « Enregistrer » (`Ctrl+S`) envoie une nouvelle révision |
| Travailler à plusieurs sans s'écraser | Si quelqu'un a enregistré entre-temps, rien n'est écrasé : un bandeau propose de charger sa version ou de garder la sienne |

Raccourcis : `Suppr` supprime l'élément sélectionné, `Ctrl+D` le duplique, `Alt+↑` / `Alt+↓` le déplace, `Échap` désélectionne.

## Le glisser-déposer

Pendant qu'on glisse, l'endroit où l'élément tombera est montré :

- un **trait** avant ou après l'élément survolé (horizontal dans une colonne, vertical dans une ligne) ;
- un **cadre en pointillés** quand l'élément ira **dedans** : survoler le centre d'un conteneur (le quart de chaque bord sert à se placer avant ou après lui).

Un conteneur ne peut pas être rangé dans lui-même ni dans ses enfants (rien ne s'affiche, rien ne bouge). La racine de l'écran ne se déplace pas. Chaque dépôt est une étape d'annulation. Le calcul du placement est dans `model/tree.ts` (`zoneAt`, `dropPlacement`, `moveElementTo`), testé seul ; l'interface est dans `ui/dnd.ts`.

## Lancer en local

Prérequis : Node 22, pnpm, Rust avec la cible WebAssembly et `wasm-bindgen` (voir [le validateur](14-validateur-rust.md#commandes)).

```bash
pnpm install
pnpm --filter @wordmobile/editor wasm      # compile le validateur en WebAssembly
pnpm --filter @wordmobile/editor dev       # http://localhost:5173
```

L'éditeur marche sans serveur (brouillon local, fichiers). Pour enregistrer en ligne, lancer aussi le serveur ([docs/15](15-serveur-api.md#lancer-en-local)) en autorisant l'éditeur :

```bash
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/wordmobile
cargo run -p wordmobile-server -- create-user Hadi       # affiche un jeton wm_...
CORS_ALLOWED_ORIGINS=http://localhost:5173 cargo run -p wordmobile-server
```

Puis dans l'éditeur : « Se connecter » → « Pour les développeurs : jeton d'API » → coller le jeton `wm_...`.

### Réglages (`apps/editor/.env.local`)

Modèle : `apps/editor/.env.example`. **Ces valeurs finissent dans le code envoyé au navigateur : jamais de secret.**

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `VITE_API_URL` | Adresse du serveur Rust | `http://127.0.0.1:8080` |
| `VITE_SUPABASE_URL` | Projet Supabase (`https://<ref>.supabase.co`) | absent : connexion par jeton seulement |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Clé publique Supabase (`sb_publishable_...`), faite pour le navigateur | absent |
| `VITE_SUPABASE_PROVIDERS` | Boutons montrés si Supabase ne dit pas lesquels sont activés : `google`, `apple`, `github`, `gitlab`, `azure` | aucun |
| `VITE_SUPABASE_EMAIL` | `code` : l'e-mail contient un code à taper (modèle d'e-mail à changer, docs/16) | lien |

Côté serveur : `CORS_ALLOWED_ORIGINS` liste les adresses exactes de l'éditeur (voir [plus bas](#sécurité)).

### Brancher Supabase Auth

Le serveur vérifie déjà les jetons Supabase ([docs/15](15-serveur-api.md#brancher-supabase-auth-au-déploiement-voir-mise-en-ligne)). Pour l'éditeur, dans le tableau de bord Supabase :

1. *Authentication → URL Configuration* : mettre l'adresse de l'éditeur dans **Site URL** et dans **Redirect URLs** (en local : `http://localhost:5173`). Le lien reçu par e-mail ramène à cette adresse.
2. *Project Settings → API Keys* : copier la **clé publiable** (`sb_publishable_...`) dans `VITE_SUPABASE_PUBLISHABLE_KEY`. Jamais la clé secrète.
3. Facultatif : activer Google, Apple ou GitHub dans *Authentication → Providers* ([docs/16](16-mise-en-ligne.md)). Leurs boutons apparaissent seuls (`src/ui/SignIn.tsx`).

La connexion utilise le flux **PKCE** : le lien reçu par e-mail ne marche que dans le navigateur qui l'a demandé. Avec un code (`VITE_SUPABASE_EMAIL=code`), cette limite disparaît. « Se déconnecter » ferme aussi la session chez Supabase.

## Organisation du code

```
apps/editor/
  index.html               page unique (CSP ajoutée à la construction)
  vite.config.ts           construction, alias du validateur WASM, CSP
  src/
    main.tsx               point d'entrée (l'éditeur, ou les pages /oauth/consent et /telephone)
    model/                 logique pure, sans interface (testée seule)
      types.ts             types du format (repris de packages/schema, types seulement)
      tree.ts              opérations sur l'arbre : ajouter, déplacer, dupliquer, retrouver un chemin d'erreur...
      store.ts             état de l'éditeur, annuler / rétablir
      catalog.ts           palette : entrées, noms, mots-clés, recherche par description
      presets.ts           préréglages de style
      blank.ts             design et écran vierges
      tokens.ts            résolution des tokens pour l'aperçu
      motion.ts            animations : rythmes par défaut, effets, passage 0.1 → 0.2
      project.ts           profil du vrai projet : reprise du thème, composants par élément (étape 6)
    render/
      Renderer.tsx         aperçu d'un écran (Flexbox + tokens + animations CSS)
      icons.tsx            petit jeu d'icônes dessinées pour l'aperçu
    validator/index.ts     le validateur Rust en WebAssembly
    api/client.ts          client de l'API (jeton, révisions, erreurs)
    auth/session.ts        connexion Supabase ou jeton d'API ; consentement OAuth (étape 3)
    ui/                    interface React
      App.tsx              assemblage, raccourcis, fichiers, enregistrement
      Canvas.tsx           le téléphone
      dnd.ts               glisser-déposer (palette, téléphone, calques)
      Palette.tsx, Layers.tsx, Inspector.tsx, TokensPanel.tsx, CloudPanel.tsx, IssuesPanel.tsx, fields.tsx
      ConsentPage.tsx      page de consentement OAuth et applications connectées (étape 3)
      ProjectPanel.tsx     onglet Projet : profil du vrai projet, reprise du thème (étape 6)
  test/                    tests (Vitest + jsdom), avec le vrai validateur WASM
  e2e/editor.e2e.mjs       essai de bout en bout (Chromium + serveur Rust + PostgreSQL)
  e2e/mcp.e2e.mjs          serveur MCP avec les SDK MCP officiels (étape 3)
  e2e/project.e2e.mjs      profil du vrai projet puis reprise du thème (étape 6)
```

Toutes les opérations du modèle sont **pures** : elles renvoient un nouvel arbre sans modifier l'ancien. C'est ce qui rend annuler / rétablir fiable, et ce que l'historique (étape 8) réutilisera.

## La palette d'éléments

Le format a 16 types d'éléments. La palette propose plus d'entrées que cela : les types de base, et des **assemblages** plus précis construits avec eux. Chaque entrée porte :

- un nom français (« Barre d'onglets ») ;
- le **nom anglais courant** de l'élément, tiré du vocabulaire de NameThatUI ([docs 13](https://github.com/Hadiissa1/WordMobile/blob/claude/project-thread-lu04ro/docs/13-recherche-design-et-prompts.md), « Bottom navigation »), que l'IA et Claude Code comprennent sans ambiguïté ;
- un **rôle** pour les assemblages (`"puce (chip) de filtre"`, `"avatar"`, `"carte produit"`) : c'est l'intention que Claude Code lira ;
- des mots-clés pour la recherche par description.

Les éléments posés ne pointent que vers des tokens qui existent dans le design : si le design n'a pas de `color.primary`, l'élément reçoit une valeur hex à la place. Un test vérifie que **chaque entrée, posée deux fois, donne un design accepté par le validateur Rust**, même avec des tokens aux noms inhabituels.

Quand le format passera en v0.2 (types plus précis comme `bottomSheet`, `toast`, `chip`, recommandés par la recherche), les assemblages deviendront de vrais types.

## Les préréglages de style

Quatre préréglages, choisis dans la liste de la [recherche design](https://github.com/Hadiissa1/WordMobile/blob/claude/project-thread-lu04ro/docs/13-recherche-design-et-prompts.md) (« Préréglages de style proposés ») : **Minimal clair**, **Sombre premium**, **Néo-brutal**, **Doux arrondi**. Les valeurs sont écrites pour WordMobile. Chacun est un jeu de tokens complet avec les mêmes noms (`primary`, `surface`, `text`...) et une phrase de direction (qui servira de contexte à l'IA, étape 4). Appliquer un préréglage remplace les tokens du même nom et **garde les autres** : rien de ce qui est posé ne casse.

L'import du catalogue UI/UX Pro Max (licence MIT) et les tokens de mouvement (`fadeUp`, `spring`...) viendront plus tard.

## La page de consentement (étape 3)

Quand Claude Code se connecte au serveur MCP par OAuth, Supabase envoie la personne sur `/oauth/consent?authorization_id=...` de l'éditeur. La page demande de se connecter si besoin (puis revient sur la même demande), montre l'application, le compte, ce que l'accès permet (lire) et ne permet pas (modifier, supprimer), et l'adresse où la personne sera renvoyée, avec une mise en garde si ce n'est pas son propre ordinateur. **Autoriser** ou **Refuser** renvoie vers l'application. Dans *Projets en ligne*, une personne connectée par Supabase voit ses **Applications connectées** et peut retirer un accès. Détails : [le serveur MCP](18-serveur-mcp.md#2-avec-oauth-sans-jeton-à-copier).

## Sécurité

| Risque | Protection |
| --- | --- |
| Un autre site appelle l'API avec la session de la personne | **Pas de cookie** : l'éditeur envoie son jeton dans `Authorization`, le navigateur ne l'ajoute jamais seul (pas de CSRF possible). Le serveur n'autorise que les adresses listées dans `CORS_ALLOWED_ORIGINS` : origines exactes, `https://` obligatoire hors `localhost`, `*` refusé au démarrage |
| Script injecté dans la page (XSS) | Content-Security-Policy stricte sur la version publiée : scripts de l'éditeur seulement (`'wasm-unsafe-eval'` pour le validateur), connexions vers l'API et Supabase seulement, aucun cadre, aucun formulaire externe. Le texte d'un design n'est **jamais** interprété comme du HTML (testé) |
| Un design partagé piste la personne qui l'ouvre | L'aperçu ne charge **aucune image externe** : `src` est gardé pour Claude Code, l'aperçu montre un cadre avec la description (testé) |
| Fichier piégé | Tout fichier ouvert passe d'abord par le validateur Rust (taille, profondeur, structure) ; 2 Mio au plus |
| Jeton d'API volé | Le jeton `wm_...` collé à la main reste **en mémoire** : il disparaît en fermant l'onglet, il n'est jamais écrit dans le navigateur (testé) |
| Session Supabase | Gardée par Supabase dans le navigateur (`localStorage`), jeton court renouvelé automatiquement ; la CSP réduit le risque de vol par script |
| Écraser le travail d'un autre | Chaque enregistrement cite la révision lue (`If-Match`) ; en cas de conflit, rien n'est écrasé sans choix explicite (testé de bout en bout) |
| Design refusé par le serveur | Le même validateur tourne dans le navigateur : l'éditeur refuse d'envoyer un design invalide, et affiche les problèmes du serveur s'il en renvoie |

## Comment c'est testé

| Tests | Où | Ce qui est vérifié |
| --- | --- | --- |
| Modèle (Vitest) | `test/tree.test.ts`, `test/store.test.ts` | Opérations sur l'arbre (jamais de modification en place), ids libres, chemins d'erreur → élément, annuler / rétablir, regroupement des frappes, limite d'historique |
| Palette et préréglages | `test/catalog.test.ts` | Chaque entrée et chaque préréglage donnent un design **accepté par le vrai validateur Rust** (WebAssembly) ; recherche par description |
| Aperçu | `test/render.test.tsx` | Tokens résolus (clair et sombre), exemple ShopyLine affiché, aucune image externe, aucun HTML injecté |
| Client et connexion | `test/api.test.ts`, `test/auth.test.ts`, `test/signin.test.tsx` | Jeton sans cookie, `If-Match`, conflit 412, design refusé 422, limite 429, panne réseau, jeton gardé en mémoire seulement |
| Glisser-déposer | `test/dnd.test.tsx` | Placement avant / après / dedans, décalage dans le même parent, refus de ranger un conteneur en lui-même, zones selon le pointeur ; dans l'interface : palette → téléphone, téléphone → carte puis annuler, calques |
| Interface (Testing Library) | `test/app.test.tsx` | Ajouter, modifier, annuler ; raccourcis ; token retiré → élément encadré ; préréglage ; brouillon gardé ; création d'un projet et conflit |
| Animations | `test/motion.test.tsx` | Design neuf en 0.2 et valide, ouverture d'une 0.1, préréglages sans effet sur les rythmes, aperçu (effets, délais, cascade, ressort), onglet Animation puis annuler, rythmes dans l'onglet Thème |
| Import du projet (étape 6) | `test/project.test.tsx` | Reprise du thème (valeurs du projet, tokens ajoutés, rien retiré, design valide), composants par élément, onglet Projet (sans profil, avec profil, reprendre puis annuler) |
| Vérifier (étape 12) | `test/check.test.tsx` | Contrastes, création du mode sombre pour chaque modèle, débordements, zones à toucher, corrections valides, onglet |
| Relire (étape 13) | `test/review.test.ts`, `test/reviewpanel.test.tsx` | Accepter et refuser dans n'importe quel ordre, dépendances, retouches à la main, tokens, brouillon, onglet |
| IA (étape 4) | `test/ai.test.tsx` | Demande minimale (tokens + un écran), tokens jamais remplacés, proposition appliquée au design actuel, zone disparue refusée, panneau complet avec file simulée puis annulation |
| Consentement OAuth (étape 3) | `test/consent.test.tsx` | Autoriser, refuser, mise en garde si le retour n'est pas l'ordinateur, connexion d'abord puis retour à la demande, demande déjà acceptée, lien incomplet, sans Supabase, demande expirée, retrait d'un accès |
| CORS (Rust) | `crates/server/tests/cors.rs` | Éditeur autorisé ; sites inconnus refusés ; `ETag` lisible ; erreurs 401 et 429 lisibles ; jamais de cookies |
| **De bout en bout** | `e2e/editor.e2e.mjs` | La version publiée dans Chromium, le vrai serveur et PostgreSQL : construire un écran, glisser une puce dans la bannière et déplacer la recherche, animer la bannière et vérifier que l'animation tourne, appliquer un préréglage, créer le projet, une deuxième personne enregistre, la première reçoit le conflit et charge la version en ligne ; aucune erreur dans la console ; `e2e/ai.e2e.mjs` (avec `WM_AI=1` et le faux Claude `e2e/fake-claude.mjs`) : restyler une zone, annuler, créer un écran, enregistrer ; `e2e/project.e2e.mjs` : recevoir le profil de la démo React Native, le voir dans l'onglet Projet, reprendre son thème puis annuler |

```bash
pnpm --filter @wordmobile/editor typecheck
pnpm --filter @wordmobile/editor test
pnpm --filter @wordmobile/editor build
# de bout en bout : serveur lancé avec CORS_ALLOWED_ORIGINS=http://localhost:4173
pnpm --filter @wordmobile/editor preview &
WM_TOKEN=wm_... pnpm --filter @wordmobile/editor e2e
```

La CI (job « Éditeur web ») fait tout cela à chaque push et PR, essai de bout en bout compris.

## Ce qui n'est pas encore fait

- **Résumé (`brief`)** : ✅ généré par le serveur MCP à chaque lecture d'écran (étape 3, voir [le serveur MCP](18-serveur-mcp.md#le-brief)) ; pas encore affiché dans l'éditeur.
- ~~Tokens de mouvement et prévisualisation animée~~ ✅ (format 0.2, [document 19](19-animations.md)) ; l'aperçu est en CSS, sans bibliothèque. Encore 🔜 : export DESIGN.md ; catalogue UI/UX Pro Max.
- **Types d'éléments v0.2** (bottom sheet, toast, chip...) : changement du format, à décider.
- **App bureau Tauri** : plus tard, avec la même interface (décision : le web d'abord).
- **Mise en ligne de l'éditeur** : prête pour Vercel ou Cloudflare, voir la [partie 2 bis de la mise en ligne](16-mise-en-ligne.md#2-bis-léditeur-vercel-ou-cloudflare).
- Gestion des équipes dans l'interface (invitations, membres, jetons) : l'API existe déjà (docs/15).
