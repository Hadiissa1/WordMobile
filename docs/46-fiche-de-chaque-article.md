# La fiche de chaque article

> État : ✅ construit pour l'aperçu, React Native, Flutter, Jetpack Compose et SwiftUI, le 24 décembre 2026. Suite du [document 45](45-panier-et-memoire.md).

On dessine une seule fiche ; elle sert à tous les articles. Toucher « Lampe de bureau » dans le catalogue ouvre la fiche de la lampe, et « Ajouter au panier » ajoute la lampe.

## La règle

Une page est une fiche quand au moins deux cartes ou lignes différentes, avec un nom et un prix, y mènent, et que le nom de l'une d'elles y est écrit : c'est l'article dessiné. Ouverte depuis une autre carte, la fiche change :

| Dans la fiche dessinée | Devient |
| --- | --- |
| Le nom de l'article, dans la barre de titre ou un texte | Le nom de la carte touchée |
| Son prix, seul ou dans un bouton (« Réserver, 110 € / nuit ») | Le prix de la carte |
| Sa légende, si elle est écrite pareil dans la carte | La légende de la carte |
| La première photo | La photo de la carte |

Chaque article a son propre cœur. Un résultat de recherche ouvre aussi la bonne fiche. `src/model/article.ts` lit tout cela dans les écrans dessinés : le format ne change pas.

## Une personne, une discussion, un morceau

Sans prix, la règle est la même pour une liste où se trouve l'article dessiné : la liste des contacts contient « Zoé Lambert », la fiche dessinée est la sienne, donc toucher « Paul Girard » ouvre celle de Paul. « Zoé vous suit », dans une liste de notifications, ne nomme pas la personne du profil : la page s'ouvre telle que dessinée.

- Les rangées d'une grille (deux cartes côte à côte, puis deux autres) comptent comme une seule liste.
- Les initiales suivent le nom (« ZL » devient « PG »).
- La légende vient de la liste qui dit la même chose que la fiche : « En ligne » vient des contacts, pas de « Hier, 12 min » dans les appels.
- Un bouton d'une fiche vers une autre fiche de la même personne la garde : « Écrire » ouvre la discussion de Paul.
- Les messages envoyés restent dans la discussion où ils sont partis.

## Dans le code écrit

```tsx
// Dans le catalogue
onPress={() => nav.go('product', 'push', 'lampe-de-bureau')}
// Dans la fiche
const article = useArticle('sac-en-toile'); // celui du dessin
<Text testID="prix">{article.show('39,90 €')}</Text>
```

Les articles sont dans `src/articles.ts` (React Native), `lib/articles.dart` (Flutter), `data/Articles.kt` (Compose) et `App/Data/Articles.swift` (SwiftUI) : c'est là qu'on met ses propres données.

## Vérifications

`test/article.test.tsx` pour les règles ; `e2e/live.mjs` ouvre plusieurs fiches et remplit le panier dans l'aperçu et en React Native ; `vivant_test.dart`, `VivantTest.kt` et `Vivant.swift` le font en Flutter, en Compose et dans le simulateur d'iPhone.

## Limites

- Le reste de la fiche (description, couleurs, avis) est le même pour tous les articles. Les modèles E-commerce, Voyage et Immobilier ont donc des descriptions qui vont à tous.
- Les pages suivantes (réservation, demande de visite) gardent leurs textes dessinés.
- Les bulles dessinées dans une discussion, ou les plats d'un restaurant, sont les mêmes pour tous : seul ce que dit la liste change.
- Une page dont le nom dessiné n'est dans aucune liste (un cours) s'ouvre telle que dessinée.
