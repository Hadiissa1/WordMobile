import { drawn } from './cartItems';
import { amountOf, QUANTITY, withAmount } from './money';
import { useSaved } from './saved';

export type Article = { title: string; price: string };
/** `option` : couleur, taille… choisie. */
export type CartLine = Article & { id: string; quantity: number; option?: string };
/** Ce qui a changé depuis le panier dessiné. */
type Changes = { quantities: Record<string, number>; added: CartLine[]; paid?: number };

/** Avec un serveur, un vrai client commence avec un panier vide. */
const ONLINE = !!process.env.EXPO_PUBLIC_API_URL;

const sum = (lines: CartLine[]) => lines.reduce((n, l) => n + amountOf(l.price) * l.quantity, 0);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Le panier, le même dans tous les écrans, gardé sur le téléphone. */
export function useCart() {
  const [changes, keep] = useSaved<Changes>('cart', { quantities: {}, added: [] });
  const { quantities, added } = changes;
  const lines = [...drawn.map((l) => ({ ...l, quantity: quantities[l.id] ?? (ONLINE ? 0 : l.quantity) })), ...added];
  const quantity = (id: string) => lines.find((l) => l.id === id)?.quantity ?? 0;

  /** `by` : un de plus, un de moins, ou 0 pour retirer la ligne. */
  const change = (id: string, by: number) => {
    const next = by === 0 ? 0 : Math.max(0, quantity(id) + by);
    if (drawn.some((l) => l.id === id)) keep({ ...changes, quantities: { ...quantities, [id]: next } });
    else keep({ ...changes, added: added.map((l) => (l.id === id ? { ...l, quantity: next } : l)).filter((l) => l.quantity > 0) });
  };
  return {
    lines,
    /** Articles ajoutés depuis l'application. */
    added,
    empty: lines.every((l) => l.quantity === 0),
    has: (id: string) => quantity(id) > 0,
    change,
    /** Le panier après le paiement. */
    clear: () => keep({ quantities: Object.fromEntries(drawn.map((l) => [l.id, 0])), added: [], paid: sum(lines) }),
    /** Le même article dans une autre couleur (`option`) a sa propre ligne. */
    add: (article: Article, option?: string) => {
      const known = lines.find((l) => same(l.title, article.title) && (!option || !l.option || same(l.option, option)));
      if (known) change(known.id, 1);
      else {
        const id = option ? `+${article.title}/${option}` : `+${article.title}`;
        keep({ ...changes, added: [...added, { title: article.title, price: article.price, id, quantity: 1, option }] });
      }
    },
    /** Un texte d'une ligne, avec sa quantité ou son prix du moment. */
    line: (id: string, text: string) => {
      const line = lines.find((l) => l.id === id);
      if (!line) return text;
      if (QUANTITY.test(text)) return text.replace(QUANTITY, (_, word?: string, times?: string) => `${word ?? times}${line.quantity}`);
      return withAmount(text, amountOf(line.price) * line.quantity);
    },
    /** Un texte de la page qui suit le paiement : le montant payé. */
    paid: (text: string) => withAmount(text, amountOf(text) + (changes.paid ?? sum(lines)) - sum(drawn)),
    /** Un texte qui dit le total ; les frais dessinés restent comptés, sauf pour un panier vide. */
    total: (text: string) => withAmount(text, sum(lines) && amountOf(text) + sum(lines) - sum(drawn)),
    /** Un texte qui dit les frais (livraison, service) : rien pour un panier vide. */
    fee: (text: string) => (sum(lines) ? text : withAmount(text, 0)),
  };
}
