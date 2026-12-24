# Boutons et recherche qui marchent

> État : ✅ construit pour l'aperçu, React Native, Flutter, Jetpack Compose et SwiftUI. Demandé par Hadi le 24 décembre 2026 : « tu cliques sur un bouton, il marche ; tu fais une recherche, il cherche ».

L'application affichée par WordMobile s'utilise, et celle qu'il écrit se comporte pareil. À essayer dans **Aperçu**, l'onglet **Parcours** ou **Sur téléphone**. Dans le studio, un clic choisit toujours l'élément à modifier.

![La même recherche dans l'aperçu et dans l'application React Native](captures/boutons-et-recherche.png)

## Ce qui marche

| Dans le design | Ce qui se passe |
| --- | --- |
| Champ de recherche | Filtre les cartes et les lignes de l'écran, sans tenir compte des accents, des majuscules ni du pluriel. Montre aussi ce qui est trouvé dans les autres pages ; un toucher l'ouvre |
| Rangée de puces (« Tout, Mode, Maison ») | Une seule est choisie. Elle filtre si ses mots se lisent dans les cartes ; sinon c'est un simple choix (« Sable, Noir ») |
| Lignes dont une seule est dite « Choisi » (moyens de paiement, bénéficiaires) | Toucher une ligne la choisit : le mot passe sur elle |
| Cœur, signet | Se remplit. Dans une barre de titre, seulement sur une page qui a un retour ; ailleurs, il mène à une page |
| Lecture, pause | S'échangent |
| Champ suivi d'une icône d'envoi | Le message s'ajoute à la discussion, le champ se vide |
| Tous les champs | On y tape |
| Bouton, carte ou onglet relié | Ouvre sa page ([document 26](26-parcours.md)) |
| Bouton sans lien | L'aperçu le dit, et propose de créer les pages manquantes ([document 28](28-pages-et-scenario.md)) |

Le panier qui se remplit et ce qui reste enregistré : [document 45](45-panier-et-memoire.md).

## Une seule règle pour tous

```mermaid
flowchart LR
  D["Design"] --> B["behavior.ts<br/>ce qui vit dans l'écran"]
  B --> A["Aperçu, Parcours, téléphone"]
  B --> R["React Native"]
  B --> F["Flutter"]
  B --> K["Jetpack Compose"]
  B --> S["SwiftUI"]
```

Le format ne change pas : `src/model/behavior.ts` lit ce qui est déjà dessiné. Un écran fait à la main, par l'IA ou repris d'une capture en profite donc aussi. Un nouveau générateur part de `liveOf` (`src/codegen/common.ts`).

Une recherche fouille : les enfants d'une liste, les cartes et lignes qui ont un lien ou un rôle de carte ou de ligne de liste, et celles qui se répètent avec la même forme.

## Dans le code écrit

```tsx
const [query, setQuery] = useState('');
// Où chercher : les textes de chaque élément.
const found = search([query], { 'carte-produit': 'Sac en toile Mode 39,90 €' });
…
{found.shows('carte-produit') && ( … )}
```

`src/search.ts` (React Native), `lib/search.dart` (Flutter), `components/Search.kt` (Compose) et `App/Components/Search.swift` (SwiftUI) tiennent la règle de recherche. Pour de vraies données, on remplace les textes de `search` par les siens.

## Vérifications

Les mêmes gestes (`e2e/live.mjs`) sont joués dans l'aperçu (`e2e/live.e2e.mjs`) et dans l'application React Native en version web (`scripts/check-live.mjs`). `scripts/check-flutter/vivant_test.dart` joue leur équivalent en Flutter, `scripts/check-compose/VivantTest.kt` en Compose, et `scripts/check-swiftui/Vivant.swift` dans le simulateur d'iPhone. L'intégration continue les lance tous.

## Limites

- La recherche porte sur les textes dessinés, pas sur une API.
- Personne ne répond à un message envoyé.
- Des puces dont la couleur est posée à la main restent des boutons ordinaires.
- Dans l'application écrite, un bouton sans lien ne fait rien : créez sa page avant d'exporter.
- Essayé sur un téléphone Android avec Expo Go, pas encore sur un iPhone.
- Le paiement choisi se voit sur sa page ; rien ne l'envoie à un service de paiement.
