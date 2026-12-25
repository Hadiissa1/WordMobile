import type { CartLine } from './cart';

/** Le panier dessiné. Avec un serveur, il commence vide ; ces lignes ne servent qu'à compter les totaux. */
export const drawn: CartLine[] = [
  { id: 'cart-item', title: 'Bowl poulet signature', price: '14,90 €', quantity: 1 },
];

/** Ce que le total compte en plus des articles (livraison, service). Le serveur a le même montant, table `fees`. */
export const fees = 1.99;
