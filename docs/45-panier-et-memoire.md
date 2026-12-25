# Panier et mémoire de l'application

> État : ✅ construit pour l'aperçu, React Native, Flutter, Jetpack Compose et SwiftUI, le 24 décembre 2026. Suite du [document 44](44-boutons-et-recherche.md).

![Le panier dans l'aperçu et dans l'application React Native](captures/panier.png)

## Le panier

| Dans le design | Ce qui se passe |
| --- | --- |
| Bouton « Ajouter au panier » | L'article de la fiche ouverte ([document 46](46-fiche-de-chaque-article.md)) ou de la carte va dans le panier, puis le lien du bouton s'ouvre. Déjà présent, sa quantité augmente |
| Icône plus sur une ligne avec un prix, hors du panier | Ajoute cet article ; un bouton « Voir le panier, 23,40 € » suit le total |
| « Quantité 1 », « Qté 1 », « x1 » et le prix d'une ligne | Suivent la quantité |
| Couleur ou taille choisie sur la fiche | Elle suit l'article : « Noir, quantité 1 ». Le même article dans une autre couleur a sa propre ligne |
| Bouton « Payer » de la page de paiement | Son lien s'ouvre et le panier est vide ; la page suivante garde le montant payé |
| Total et sous-total, « Payer 79,70 € » dans la page de paiement | Suivent le panier ; les frais dessinés restent comptés. Pour un panier vide, le total et les frais disent 0,00 € |
| « Voir mon panier · 14,90 € », dans n'importe quelle page | Suit le panier, si le montant dessiné est celui du panier |
| Icône corbeille ou croix, « Retirer » dans une ligne | La ligne part |
| Icônes ou boutons plus et moins dans une ligne | La quantité change |
| Plus aucun article | « Votre panier est vide. » |

`src/model/cart.ts` lit tout cela dans les écrans déjà dessinés ; le format ne change pas. Le panier est la page dont le nom ou le titre dit « panier » ou « cart » et qui a des lignes avec un prix. Sans cette page, rien ne change.

À la première ouverture, le panier est celui du design. Une application reliée à son serveur ([document 50](50-base-et-hebergement.md)) commence, elle, avec un panier vide. Les lignes dessinées restent écrites, car les totaux se comptent à partir d'elles : `src/cartItems.ts` (React Native), `lib/cart_items.dart` (Flutter), `data/CartItems.kt` (Compose) ou `App/Data/CartItems.swift` (SwiftUI).

## Ce qui reste enregistré

Favoris (cœurs et signets), messages envoyés et panier. L'application les garde sur le téléphone et les retrouve après une fermeture : `src/saved.ts` avec AsyncStorage, `lib/saved.dart` avec shared_preferences, `data/Saved.kt` avec SharedPreferences, `App/Data/Saved.swift` avec UserDefaults. Dans l'aperçu, ils restent d'un écran à l'autre jusqu'à « Recommencer ».

```tsx
const cart = useCart();
…
<Text testID="total">{cart.total('79,70 €')}</Text>
<Button label="Ajouter au panier" onPress={() => { cart.add({ title: 'Sac en toile', price: '39,90 €' }); nav.go('cart'); }} />
```

Le texte du design reste écrit dans le code : un changement dans WordMobile se retrouve au même endroit.

## Vérifications

`test/cart.test.tsx` pour les règles. `e2e/live.mjs` remplit et vide le panier dans l'aperçu et dans l'application React Native en version web, qui est ensuite rechargée pour vérifier que le panier et les messages sont restés. `vivant_test.dart` fait de même en Flutter, `VivantTest.kt` en Compose, et `Vivant.swift` dans le simulateur d'iPhone, où l'application est fermée puis rouverte.

## Limites

- La couleur ou la taille est reconnue par son titre (« Couleur », « Taille »…) ou par une ligne du panier dessiné.
- Aucun paiement n'a lieu.
- La page « Mes favoris » n'affiche pas les cœurs allumés.
- Tout reste sur ce téléphone : il n'y a ni compte ni serveur.
- Essayé sur un vrai téléphone Android avec Expo Go ; pas encore sur un iPhone.
