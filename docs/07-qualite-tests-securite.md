# 7. Qualité, tests et sécurité

## Tests

Fichier : `packages/schema/test/validate.test.ts`. Lancer avec `pnpm test` à la racine. **10 tests, tous verts.**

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

### Tests à ajouter

- Les trois problèmes connus ci-dessous, d'abord en test qui échoue, puis corrigés.
- Un design profondément imbriqué (plusieurs centaines de niveaux) pour vérifier le comportement de `walk`, qui est récursive.
- Un test qui régénère le JSON Schema et vérifie qu'il est identique au fichier commité, pour qu'il ne soit jamais oublié.

## Problèmes connus

Ces trois problèmes ont été **vérifiés en exécutant le code**, pas seulement en le lisant.

### 1. Faux positif sur le texte qui ressemble à un token

`strings()` (`validate.ts`, ligne 42) collecte **toutes** les chaînes d'un élément, y compris le texte affiché. Un texte dont le contenu est exactement `color.inconnue` est donc signalé comme token inconnu :

```json
{ "id": "title", "type": "text", "content": "color.inconnue" }
```
→ `token inconnu : color.inconnue` sur `screens[1].root.children[1].content`.

Risque faible en pratique, mais réel (un écran de documentation, un libellé technique). **Correction suggérée** : ne vérifier que les champs qui acceptent des tokens (`style.*`, `gap`, `variant` de `text`, `size` d'`icon`).

### 2. `variant` d'un texte accepte n'importe quelle chaîne

`TextVariant` (`elements.ts`, ligne 43) accepte un `TokenRef` **ou n'importe quelle chaîne**. `"variant": "font.absent"` est bien refusé, mais `"variant": "nimportequoi"` passe sans erreur. **Correction suggérée** : n'accepter que `font.<variante>`, ou vérifier aussi les noms nus dans `font.variants`.

### 3. Couleurs sombres non vérifiées

Dans `Tokens.dark.color` (`tokens.ts`), les valeurs sont `z.string()` sans contrôle de format, alors que `Tokens.color` exige un hex. `"text": "pas-une-couleur"` dans `dark` est accepté. Rien ne vérifie non plus que les clés de `dark.color` existent dans `color`. **Correction suggérée** : réutiliser la même règle hex et contrôler les clés dans `validateDesign`.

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

Seul point à surveiller : `walk` est **récursive**. Un fichier JSON malveillant très profondément imbriqué pourrait épuiser la pile. À vérifier avant d'exposer la validation à des fichiers venus de l'extérieur (serveur MCP).

### À vérifier quand les étapes prévues arriveront 🔜

La version produit ajoute une sécurité en profondeur complète (comptes, isolation des équipes, MCP avec OAuth, isolation de l'IA, fuzzing, protection anti-DDoS) : voir [Architecture produit](11-architecture-produit.md#sécurité--défense-en-profondeur). Le tableau ci-dessous reste valable pour les points propres au format.

| Composant | Risque | Mesure prévue ou recommandée |
| --- | --- | --- |
| Module IA | Fuite de la clé API Anthropic | Appels côté serveur uniquement, jamais depuis le navigateur ; clé hors du dépôt |
| Module IA | Réponse de l'IA malformée | `validateDesign` systématique avant tout usage (prévu) |
| Serveur MCP | Lecture de fichiers hors du dossier des designs | Accès limité aux projets autorisés par le jeton OAuth ; les ids sont déjà limités à `[A-Za-z0-9_-]` par le schéma, ce qui empêche `../` |
| Serveur MCP | **Injection de prompt** : le texte d'un design (`content`, `brief`, `role`) est lu par Claude Code | Présenter ces champs comme des données ; Claude Code doit rester relu par le développeur avant d'accepter les changements |
| Serveur MCP | Fichiers énormes | Limiter la taille et la profondeur avant `JSON.parse` et `walk` |
| Éditeur | `image.src` vers une URL externe | Pistage possible à l'affichage ; préférer des images locales ou avertir |
| Dépôt public | Secrets commités | Le dépôt est public : ne jamais commiter de `.env` ni de clé ; ajouter `.env` au `.gitignore` dès l'étape 4 |

## Améliorations possibles

Par ordre de priorité :

1. Corriger les problèmes connus 1 à 3, avec un test pour chacun.
2. Ajouter une CI GitHub Actions : `pnpm install`, `pnpm typecheck`, `pnpm test` à chaque push.
3. Ajouter ESLint et Prettier.
4. Vérifier dans la CI que `schema/wordmobile.schema.json` est à jour.
5. Générer le `brief` automatiquement à partir de l'arbre (prévu dans le plan).
6. Prévoir une fonction de migration entre versions du format avant de passer à `0.2`.
7. Rendre `walk` itérative, ou limiter la profondeur.
