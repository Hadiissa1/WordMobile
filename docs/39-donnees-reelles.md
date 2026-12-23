# 39. Voir ses écrans avec les données réelles (étape 19)

✅ Existe depuis le 23 décembre 2026. Essayé avec des données inventées, pas
encore avec celles d'un vrai projet.

Un design montre des textes bien choisis : « Sac Weekend », « 89,00 € ». Le vrai
projet a des noms de quatre lignes, des prix à cinq chiffres et des photos
absentes. L'outil **Données** remplit l'écran avec eux et dit ce qui casse.

![Le même écran avec trois jeux d'exemples, et les problèmes trouvés](captures/donnees.png)

## Le chemin

```mermaid
flowchart LR
    CC["Claude Code<br/>dans le vrai projet"] -->|push_sample_data| S[("Exemples du projet<br/>sur le serveur")]
    F["Fichier JSON ou CSV"] --> B["Navigateur"]
    B -->|"« Enregistrer avec le projet »"| S
    S --> E["Outil Données"]
    B --> E
    D["Design<br/>noms de champs seulement"] --> E
    E --> V["Trois écrans remplis<br/>et les débordements"]
```

1. **Recevoir des exemples.** Demander à Claude Code « Envoie des exemples de
   données de ce projet à WordMobile, avec les cas limites », ouvrir ou coller
   un JSON ou un CSV, ou prendre les exemples inventés.
2. **Relier.** « Relier cet écran » reconnaît les cartes et les listes répétées
   (image, prix, nom), sinon la fiche d'un seul produit. On corrige à la main :
   choisir un élément, puis son champ.
3. **Regarder.** Trois téléphones côte à côte :

| Écran | Ce qu'il montre |
| --- | --- |
| Telles quelles | Les premiers exemples, dans l'ordre |
| Les plus longues | Pour chaque champ, l'exemple au texte le plus long d'abord |
| Valeurs manquantes | Les exemples les plus incomplets d'abord ; absent si rien ne manque |

La liste des problèmes utilise les mesures de l'outil [Vérifier](31-verifier.md),
sur toutes les tailles d'écran. Elle ne garde que ce qui **déborde à cause de ces
données** : ce que les textes du design cassaient déjà reste dans « Vérifier ».

## Dans le format

`bind`, facultatif, en version `0.2` :

| Élément | Valeur | Sens |
| --- | --- | --- |
| `column`, `row`, `card`, `list` | `{ "collection": "produits", "each": true }` | Chaque enfant montre l'exemple suivant |
| `column`, `row`, `card`, `list` | `{ "collection": "produits" }` | Tout le contenu montre un seul exemple |
| `text`, `image` | `{ "field": "prix" }` | Le champ de cet exemple |

Le design garde ses propres textes. L'IA ne peut ni ajouter ni changer un `bind`,
comme pour les notes et les liens. Le brief de Claude Code dit quel champ va où,
et entre quelles longueurs ses valeurs varient, sans les valeurs.

## Le format des exemples

```json
{
  "format": "wordmobile-sample-data/1",
  "collections": [{
    "name": "produits",
    "label": "Produits",
    "source": "src/api/products.ts",
    "fields": [{ "name": "nom" }, { "name": "photo", "kind": "image" }],
    "items": [{ "nom": "Bougie", "photo": null }]
  }]
}
```

Au plus 10 collections, 30 champs, 50 exemples, 2 000 caractères par valeur et
128 Ko en tout. Les valeurs sont des textes, tels que l'application les affiche,
ou `null`. À l'ouverture d'une longue liste, l'éditeur garde d'abord les valeurs
les plus longues, les plus courtes et les absences.

## Choix

| Choix | Pourquoi |
| --- | --- |
| Claude Code envoie, ou un fichier | Il connaît déjà le projet. Se brancher sur l'API du projet demanderait ses clés à WordMobile |
| Valeurs hors du design | Un design s'exporte et se partage ; les données d'un projet, non |
| Un jeu par projet, remplacé à chaque envoi | Ce sont des exemples, pas une copie de la base |
| Images jamais chargées | Leur adresse vient de l'extérieur : l'ouvrir préviendrait un autre site. On voit seulement si elle manque |

## Sécurité et vie privée

| Risque | Règle |
| --- | --- |
| Données de vraies personnes | L'outil MCP les interdit à Claude Code ; l'éditeur prévient s'il voit des adresses e-mail. **Rien d'autre n'est détecté** : à relire avant d'enregistrer |
| Envoi sans le vouloir | Un fichier ouvert reste dans le navigateur jusqu'à « Enregistrer avec le projet » |
| Accès | Lecture : équipe du projet. Écriture et effacement : éditeur, journalisés sans les valeurs. Règles par ligne en base |
| Texte piégé | Affiché comme du texte. Jamais envoyé à l'IA de WordMobile ni mis dans le brief |
| Dépôt public | Les exemples de ce dépôt et de ses tests sont inventés |

## Tests

| Où | Quoi |
| --- | --- |
| `conformance/cases.json` | `bind` accepté et refusé, pareil en Rust, WASM et TypeScript |
| `crates/profiles/src/sample.rs`, `crates/server/tests/sample_data.rs` | Bornes, droits, outil MCP, brief sans valeurs |
| `apps/editor/test/samples.test.tsx` | Lecture JSON et CSV, reliure, remplissage, envoi sur demande |
| `apps/editor/e2e/data.e2e.mjs` | Dans Chromium : liste collée, débordement trouvé, exemples reçus par MCP |

## Limites connues

- **Textes et images seulement** : pas les graphiques, les tableaux ni les listes
  déroulantes.
- **Le nombre d'éléments ne change pas** : trois cartes restent trois cartes,
  même avec cinquante exemples.
- **Un prix absent ne se voit pas** sur l'écran, car le texte est vide ; le nombre
  de valeurs absentes est écrit dessous.
- **L'aperçu sur téléphone et Comparer** gardent les textes du design.
- **La reliure automatique se trompe parfois** : elle se fie aux noms des champs
  et à la forme des cartes.
