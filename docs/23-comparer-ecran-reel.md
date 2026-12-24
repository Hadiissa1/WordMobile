# 23. Comparer l'écran réel au design (étape 7)

L'étape 7 ferme la boucle : Claude Code a appliqué un écran dans le vrai
projet, et WordMobile montre **ce qui diffère du design**, élément par
élément. Hadi (ou n'importe quel développeur) décoche les écarts voulus et
copie une demande de correction prête à coller dans Claude Code.

La comparaison se fait **dans le navigateur, sans IA** : elle ne coûte rien.

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Développeur
    participant CC as Claude Code (vrai projet)
    participant S as Serveur WordMobile
    participant DB as PostgreSQL
    participant E as Éditeur (onglet Comparer)
    Dev->>CC: « Applique l'écran Accueil »
    CC->>S: get_screen (brief : section « Après l'application »)
    CC->>CC: écrit le code, lance l'app, prend une capture PNG
    CC->>S: push_implementation_screenshot(projet, écran, thème)
    S-->>CC: lien d'envoi à usage unique (15 min) + commande curl
    CC->>S: POST /v1/captures (le fichier PNG)
    S->>S: vérifie le PNG, retire ses métadonnées
    S->>DB: une capture par écran et par thème
    E->>S: GET /v1/projects/{id}/captures
    E->>E: compare la capture au design
    E-->>Dev: côte à côte, écarts encadrés et listés
    Dev->>CC: colle la demande de correction
```

## Où en est-on

| Partie | État |
| --- | --- |
| Outil MCP `push_implementation_screenshot` et envoi `POST /v1/captures` | ✅ |
| Tables `screen_captures` et `capture_tickets` (migration 0007), règles par ligne, journal d'audit | ✅ |
| Comparaison dans le navigateur (`apps/editor/src/compare/`) | ✅ |
| Éditeur : onglet **Comparer**, demande de correction à copier | ✅ |
| Comparer une image de l'ordinateur, sans compte ni envoi | ✅ |
| Captures dans un stockage d'objets (S3) | 🔜 dans PostgreSQL en attendant |
| `get_screenshot` : donner l'image du design à Claude Code | 🔜 demande un rendu côté serveur |
| Premier essai avec Claude Code sur un projet de Hadi | 🔜 après la mise en ligne ([document 16](16-mise-en-ligne.md)) |

![Onglet Comparer : la capture de la démo React Native face au design](captures/comparer.png)

## L'onglet Comparer

- **Sans capture** : il explique quoi demander à Claude Code.
- **Avec une capture** : design et écran réel côte à côte, écarts encadrés en
  rouge, liste à droite. Un clic sur un écart sélectionne l'élément.
- **Choisir une image…** compare un PNG de l'ordinateur. Rien n'est envoyé, et
  cela marche sans compte.
- **Copier la demande de correction** : le texte ne contient que les écarts
  cochés, les ids des éléments et les tokens attendus. Claude Code doit
  relire l'écran avec `get_screen`, corriger, puis renvoyer une capture.
- Si le design a changé depuis l'envoi, l'onglet prévient.
- Le thème comparé est celui de l'aperçu (bouton « Clair / Sombre »).
- **Supprimer** retire la capture (rôle éditeur).

## Comment la comparaison marche

Comparer deux images pixel par pixel ne sert à rien : polices, lissage et
quelques points de décalage rendent tout « différent ». WordMobile connaît la
place de chaque élément du design ; il cherche donc **chaque élément** dans la
capture, par ses contours, autour de l'endroit prévu.

```mermaid
flowchart LR
    D["Design affiché<br/>(2 pixels par point)"] --> C
    P["Capture ramenée<br/>à la même largeur"] --> C["Contours<br/>des deux images"]
    C --> R{"Élément<br/>retrouvé ?"}
    R -->|non| M["introuvable,<br/>ou très différent"]
    R -->|oui| X["position, taille,<br/>couleurs, texte"]
    X --> L["écarts au-delà<br/>des tolérances"]
```

| Écart signalé | Tolérance |
| --- | --- |
| Introuvable, ou très différent | ressemblance des contours sous 0,42 (de 0 à 1) |
| Déplacé | plus de 4 points |
| Taille différente (cartes, barres) | bords du fond mesurés |
| Couleur du fond | écart perçu (ΔE) de plus de 3 |
| Couleur du texte ou de l'icône | ΔE de plus de 18 : le lissage change la couleur des traits fins |
| Texte, taille ou police différents | ressemblance sous 0,83, seulement si la police du design est installée |

Autres règles :

- **un décalage n'est signalé qu'une fois** : ce qui suit un élément déplacé
  est attendu au même décalage ;
- la **barre d'état** du téléphone est reconnue et ignorée ;
- les **photos** ne sont pas comparées (l'app montre de vraies images) ;
- les éléments plus bas que l'écran ne sont pas comparés, et le panneau le dit ;
- si la **police du design n'est pas installée** sur l'ordinateur, le contenu
  des textes n'est pas vérifié, et le panneau le dit.

### Réglage sur les deux démos

Les tolérances viennent des vraies captures des démos
([document 21](21-demo-deux-technos.md)), pas de valeurs choisies au hasard :

| Capture | Résultat |
| --- | --- |
| Le design contre lui-même | aucun écart |
| React Native, clair et sombre | barre de titre 12 points plus haute, titre et icônes décalés, bouton « Voir les offres » plus étroit et au texte orange |
| Flutter | carte promo 8 points moins haute (clair), couleurs des icônes et des onglets, bouton « Voir les offres » |

Ces écarts sont réels et restent dans les démos : les corriger n'est pas
l'objet de cette étape. Une comparaison prend environ une seconde.

## L'outil MCP

| Outil | Arguments | Effet |
| --- | --- | --- |
| `push_implementation_screenshot` | `project_id`, `screen_id`, `theme` (facultatif : `light` ou `dark`) | Rôle éditeur. Renvoie un lien d'envoi et la commande `curl` à lancer |

L'outil **ne prend pas l'image** : une image dans un appel d'outil devrait
être écrite par le modèle, octet par octet. Claude Code reçoit donc un lien et
envoie lui-même le fichier.

Exemple de demande, dans le vrai projet :

> Prends une capture de l'écran Accueil en thème clair et envoie-la à
> WordMobile (projet « Mon app ») avec push_implementation_screenshot.

## API

| Route | Accès | Réponse |
| --- | --- | --- |
| `POST /v1/captures` | lien d'envoi (`Authorization: Bearer wmu_…`) | `201` et la description de la capture ; `401` si le lien est inconnu, expiré ou déjà utilisé ; `413` au-delà de 4 Mio ; `422 invalid_png` |
| `GET /v1/projects/{id}/captures` | lecteur | La liste, sans les images |
| `GET /v1/projects/{id}/captures/{écran}/{thème}` | lecteur | Le PNG ; `404 no_capture` |
| `DELETE /v1/projects/{id}/captures/{écran}/{thème}` | éditeur | `204` |

Une capture refusée ne consomme pas le lien : elle peut être corrigée et
renvoyée.

## Sécurité

- **Lien d'envoi** : 256 bits, seule l'empreinte est en base, 15 minutes, un
  seul envoi, pour un seul écran et un seul thème. Il ne lit rien. Il cesse de
  marcher si le jeton d'API est révoqué, si la personne se déconnecte partout,
  si son compte est désactivé ou si elle perd le rôle d'éditeur.
- **Jetons d'application OAuth** : toujours limités à `/mcp`. Ils peuvent
  maintenant demander un lien d'envoi, en plus du profil de projet. Ils ne
  peuvent toujours pas modifier un design.
- **Image** : le serveur ne la décode jamais. Il vérifie la structure du PNG
  (4096 pixels de côté au plus), puis le **réécrit sans ses métadonnées**
  (textes, dates, EXIF). Elle est servie en téléchargement, avec son type.
- **Bornes** : 4 Mio par capture, 40 captures par projet, 20 liens en attente
  par personne, limites de débit habituelles.
- **Isolation** : règles par ligne de PostgreSQL ; un projet d'une autre
  équipe répond « introuvable ».
- **Journal d'audit** : `screen_capture.pushed` et `screen_capture.deleted`.
- **Données privées** : une capture montre ce que l'app affiche. La
  description de l'outil demande des données d'exemple.

**Stockage** : le [document 11](11-architecture-produit.md) prévoit un
stockage d'objets. Tant qu'il n'existe pas, les captures sont dans PostgreSQL,
d'où ces bornes. L'offre gratuite de Supabase est petite : à surveiller, et à
déplacer vers S3 avant d'avoir de vrais utilisateurs.

## Tests

| Tests | Commande | Ce qui est vérifié |
| --- | --- | --- |
| PNG | `cargo test -p wordmobile-server --lib png` | Structure, sommes de contrôle, dimensions, métadonnées retirées |
| Intégration (6) | `cargo test -p wordmobile-server --test captures` | Lien à usage unique, accès retiré, application OAuth, rôles et équipes, bornes, règles par ligne |
| Éditeur (12) | `pnpm --filter @wordmobile/editor test` | Écran fidèle, barre d'état, couleurs, décalage, taille, manque, texte ; onglet Comparer avec et sans compte |
| Bout en bout | `pnpm --filter @wordmobile/editor e2e` | Lien par MCP, envoi de la vraie capture React Native, écarts affichés, demande copiée, copie fidèle sans écart |

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `crates/server/migrations/0007_screen_captures.sql` | Tables, règles par ligne, lecture d'un lien d'envoi |
| `crates/server/src/screen_capture.rs` | Liens d'envoi, enregistrement, liste, bornes |
| `crates/server/src/png.rs` | Vérification et réécriture du PNG |
| `crates/server/src/routes/captures.rs` | Routes `/v1/…/captures` |
| `crates/server/src/mcp/tools.rs` | `push_implementation_screenshot` |
| `apps/editor/src/compare/raster.ts` | Transformer le design et la capture en images comparables |
| `apps/editor/src/compare/diff.ts` | La comparaison et ses tolérances (sans DOM ni réseau) |
| `apps/editor/src/compare/report.ts` | Phrases en français et demande de correction |
| `apps/editor/src/ui/ComparePanel.tsx`, `useComparison.ts` | Onglet Comparer |

## Limites connues

- **Pas vus** : les arrondis, les ombres, les petits changements de texte
  (un prix), et les animations.
- **Mesures approximatives** : elles viennent d'images. La demande de
  correction rappelle à Claude Code de vérifier dans le code.
- **Même largeur** : une capture prise sur un appareil plus large ou plus
  étroit que celui du design montre des écarts dus à l'appareil. Prendre
  l'appareil du design si possible.
- **Haut de l'écran seulement** : pas de capture de tout le défilement.
- **La demande est copiée à la main** : Claude Code ne lit pas encore la liste
  des écarts par MCP.
- **Tests automatiques d'images** dans le projet : ✅ [contrat de design](40-contrat-de-design.md).
