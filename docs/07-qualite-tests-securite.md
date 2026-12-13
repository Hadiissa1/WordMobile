# 7. Qualité, tests et sécurité

## Tests

Depuis F1, le gros des tests est côté Rust : **54 cas de conformance partagés**, tests de limites, tests aléatoires et fuzzing. Ils sont décrits dans [le validateur Rust](14-validateur-rust.md#comment-cest-testé). La CI GitHub Actions (`.github/workflows/ci.yml`) les lance à chaque push et PR, avec les tests TypeScript.

Côté TypeScript : `packages/schema/test/validate.test.ts` (10 tests ci-dessous) et `packages/schema/test/conformance.test.ts` (les 54 cas partagés). Lancer avec `pnpm test` à la racine. **64 tests, tous verts.**

| Test | Ce qu'il protège |
| --- | --- |
| accepte l'exemple ShopyLine (2 écrans) | L'exemple de référence reste valide : tout changement du format qui le casse est détecté |
| refuse un type d'élément inconnu | L'union discriminée rejette `"slider"` |
| refuse une référence vers un token qui n'existe pas | `color.secondary` absent → Issue avec le bon chemin |
| refuse un index d'espacement hors de l'échelle | `space.42` sur une échelle de 7 valeurs |
| refuse deux éléments avec le même id dans un écran | Unicité des ids par écran |
| refuse deux écrans avec le même id | Unicité des ids d'écran |
| refuse un onglet actif hors limites | `tabbar.active = 9` avec 4 onglets |
| accepte une couleur hex en dur mais refuse une couleur mal formée | `#123456` accepté, `orange` refusé |
| refuse une version de format inconnue | `version: "9.9"` |
| produit un JSON Schema utilisable comme contrat pour l'IA | `designJsonSchema()` contient `version`, `tokens`, `screens` |

Les tests partent tous de l'exemple réel et modifient **une seule chose**. Un échec désigne donc précisément la règle cassée.

### Tests ajoutés avec F1 ✅

- Les trois problèmes connus ci-dessous ont chacun leurs cas dans `conformance/cases.json`.
- Les designs très imbriqués (jusqu'à 100 000 niveaux) sont testés côté Rust : refus propre, sans plantage.
- La CI régénère le JSON Schema et vérifie qu'il est identique au fichier commité.

## Problèmes connus

Les problèmes 1 à 3 ont été **vérifiés en exécutant le code**, pas seulement en le lisant. Ils sont **corrigés depuis F1** ✅, en Rust et en TypeScript ; le texte ci-dessous décrit le problème d'origine.

### 1. Faux positif sur le texte qui ressemble à un token ✅ corrigé

`strings()` (`validate.ts`, ligne 42) collecte **toutes** les chaînes d'un élément, y compris le texte affiché. Un texte dont le contenu est exactement `color.inconnue` est donc signalé comme token inconnu :

```json
{ "id": "title", "type": "text", "content": "color.inconnue" }
```
→ `token inconnu : color.inconnue` sur `screens[1].root.children[1].content`.

Risque faible en pratique, mais réel (un écran de documentation, un libellé technique). **Correction appliquée** : seuls les champs qui acceptent des tokens sont vérifiés (`style.*`, `gap`, `variant` de `text`, `size` d'`icon`).

### 2. `variant` d'un texte accepte n'importe quelle chaîne ✅ corrigé

`TextVariant` (`elements.ts`, ligne 43) accepte un `TokenRef` **ou n'importe quelle chaîne**. `"variant": "font.absent"` est bien refusé, mais `"variant": "nimportequoi"` passe sans erreur. **Correction appliquée** : seul `font.<variante>` est accepté.

### 3. Couleurs sombres non vérifiées ✅ corrigé

Dans `Tokens.dark.color` (`tokens.ts`), les valeurs sont `z.string()` sans contrôle de format, alors que `Tokens.color` exige un hex. `"text": "pas-une-couleur"` dans `dark` est accepté. Rien ne vérifie non plus que les clés de `dark.color` existent dans `color`. **Correction appliquée** : même règle hex, et chaque clé doit exister dans `color` (code `unknown_dark_color`).

### 4. Type `Container` écrit en double

L'interface `Container` (`elements.ts`, ligne 68) et le schéma `ContainerEl` (ligne 84) décrivent la même chose deux fois. De même, `ELEMENT_TYPES` (ligne 91) est une liste écrite à la main. Ajouter un type d'élément demande de modifier trois endroits (voir le [guide](08-guide-developpeur.md#exemple-complet--ajouter-un-type-délément)).

## Bonnes pratiques en place

- **Ne rien croire en entrée** : `validateDesign` prend `unknown` et renvoie un résultat typé.
- **Erreurs localisées** : chaque `Issue` a un `path` exploitable par une machine (surligner un élément, corriger une réponse d'IA).
- **Références plutôt que valeurs** : les styles pointent vers les tokens.
- **Accessibilité dès le format** : `alt` obligatoire sur les images.
- **Une seule source de vérité** : le schéma Zod produit les types et le JSON Schema.
- **Fichier généré séparé** : `schema/wordmobile.schema.json` vient d'un script, jamais d'une édition manuelle.

## Sécurité

### Aujourd'hui ✅

Le code existant est une bibliothèque de validation pure : pas de réseau, pas de secret, pas d'écriture sur disque en dehors du script `json-schema`. La surface d'attaque est très faible.

Le **validateur Rust** (F1) est celui qui recevra les fichiers venus de l'extérieur. Il borne la taille, la profondeur, le nombre d'éléments et la longueur des textes **avant** le travail coûteux, interdit le code `unsafe` et ne peut pas planter sur une entrée (tests aléatoires et fuzzing). Détails : [le validateur Rust](14-validateur-rust.md#limites-contre-les-fichiers-piégés).

La fonction TypeScript `walk` reste **récursive** : elle ne doit pas recevoir de fichiers venus de l'extérieur. Ce rôle revient au validateur Rust.

### À vérifier quand les étapes prévues arriveront 🔜

La version produit ajoute une sécurité en profondeur complète (comptes, isolation des équipes, MCP avec OAuth, isolation de l'IA, fuzzing, protection anti-DDoS) : voir [Architecture produit](11-architecture-produit.md#sécurité--défense-en-profondeur). Le tableau ci-dessous reste valable pour les points propres au format.

| Composant | Risque | Mesure prévue ou recommandée |
| --- | --- | --- |
| Module IA | Fuite de la clé API Anthropic | ✅ Appels côté serveur uniquement (`ANTHROPIC_API_KEY`), jamais depuis le navigateur ni dans les journaux ; redirections non suivies ; clé hors du dépôt ([l'IA](20-ia.md#sécurité)) |
| Module IA | Réponse de l'IA malformée ou détournée | ✅ Forme vérifiée, tokens ajoutés seulement, textes et ids gardés en restyle, validateur Rust, une seule correction ; la personne garde ou annule ([l'IA](20-ia.md#ce-que-lia-reçoit-et-ce-quon-vérifie)) |
| Module IA | Factures surprises, abus | ✅ Quotas par personne et par équipe comptés sous verrou, demandes en cours limitées, disjoncteur ; limite de dépenses Anthropic (docs/16, partie 8) |
| Serveur MCP | Lecture de projets d'autres équipes | ✅ Étape 3 : mêmes droits et mêmes règles par ligne que l'API ; aucun fichier lu sur le disque ; jetons d'application OAuth limités à `/mcp`, en lecture seule (voir [le serveur MCP](18-serveur-mcp.md#sécurité)) |
| Serveur MCP | **Injection de prompt** : le texte d'un design (`content`, `brief`, `role`) est lu par Claude Code | ✅ Étape 3 : le brief cite ces champs comme des données, raccourcis, et le rappelle au modèle ; Claude Code reste relu par le développeur avant d'accepter les changements |
| Serveur MCP | Fichiers énormes | ✅ Le validateur Rust limite déjà taille et profondeur ; le serveur limite la taille des requêtes HTTP à 2 Mio (F2), et à 256 Kio sur `/mcp` (étape 3) |
| Éditeur | `image.src` vers une URL externe | Pistage possible à l'affichage ; préférer des images locales ou avertir |
| Dépôt public | Secrets commités | ✅ F4 : `.env` et fichiers de clés ignorés par git ; secrets lus dans l'environnement ou un fichier, jamais journalisés (voir [le serveur](15-serveur-api.md#secrets)). À activer sur GitHub : *Secret scanning* et *Push protection* |
| Serveur | Saturation par un client | ✅ F4 : limites par IP et par compte partagées dans Redis entre les copies du serveur (voir [le serveur](15-serveur-api.md#limites-de-débit-partagées-redis)) |
| Serveur | Action sensible sans trace | ✅ F4 : journal d'audit en ajout seul (voir [le serveur](15-serveur-api.md#journal-daudit)) |
| Hébergement | API REST automatique de Supabase ouverte sur les tables | ✅ F5 : droits retirés et vérifiés à chaque démarrage, démarrage refusé sinon (voir [mise en ligne](16-mise-en-ligne.md#ce-que-le-serveur-vérifie-au-démarrage)) |
| Hébergement | Perte de la base (offre gratuite sans sauvegarde) | ✅ F5 : sauvegarde nocturne chiffrée, restauration vérifiée à chaque fois (à activer) |
| Dépendances | Faille connue dans une bibliothèque | ✅ F5 : cargo-deny, CodeQL et Dependabot en CI |

## Améliorations possibles

Par ordre de priorité :

1. ~~Corriger les problèmes connus 1 à 3, avec un test pour chacun.~~ ✅ F1
2. ~~Ajouter une CI GitHub Actions.~~ ✅ F1 (Rust, WebAssembly et TypeScript) ; F5 y ajoute audits de sécurité, image Docker et test de restauration.
3. Ajouter ESLint et Prettier.
4. ~~Vérifier dans la CI que `schema/wordmobile.schema.json` est à jour.~~ ✅ F1
5. Générer le `brief` automatiquement à partir de l'arbre (prévu dans le plan).
6. ~~Prévoir une fonction de migration entre versions du format avant de passer à `0.2`.~~ ✅ `upgrade()` (Rust) et `upgradeDesign()` (TypeScript), voir [les animations](19-animations.md#versions-01-et-02).
7. ~~Limiter la profondeur.~~ ✅ F1, dans le validateur Rust (le `walk` TypeScript reste récursif, voir plus haut).
8. Lancer le fuzzing régulièrement (par exemple chaque nuit dans la CI) et garder les entrées trouvées comme cas de test.
9. Décider d'une règle pour `image.src` (schémas d'URL permis), avant que l'éditeur affiche des images.
