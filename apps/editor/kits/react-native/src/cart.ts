import { drawn } from './cartItems';
import { useSaved } from './saved';

export type Article = { title: string; price: string };
export type CartLine = Article & { id: string; quantity: number };
/** Ce qui a changé depuis le panier dessiné. */
type Changes = { quantities: Record<string, number>; added: CartLine[] };

const PRICE = /[€$£]\s?\d(?:[\d.,]*\d)?|\d(?:[\d\s.,]*\d)?\s?(?:€|\$|£|(?:eur|usd|da|dh|mad|dzd|tnd|fcfa)\b)/i;
const NUMBER = /\d(?:[\d\s.,]*\d)?/;
const QUANTITY = /((?:quantit[ée]|quantity|qt[ée]|qty)\s*:?\s*)\d+|^([x×]\s?)\d+$/i;

/** « Payer 1 299,90 € » → 1299.9 */
export function amountOf(text: string): number {
  const number = (PRICE.exec(text)?.[0].match(NUMBER)?.[0] ?? '0').replace(/\s/g, '');
  const cents = /[.,](\d{1,2})$/.exec(number)?.[1] ?? '';
  return Number(`${number.slice(0, cents ? -cents.length - 1 : undefined).replace(/[.,]/g, '')}.${cents || 0}`);
}

/** Le même texte avec un autre montant, écrit de la même façon. */
export function withAmount(text: string, amount: number): string {
  return text.replace(PRICE, (price) =>
    price.replace(NUMBER, (number) => {
      const decimals = /([.,])\d{1,2}$/.exec(number);
      const mark = decimals?.[1] ?? ',';
      const digits = decimals || !Number.isInteger(Math.round(amount * 100) / 100) ? 2 : 0;
      const [whole, cents] = amount.toFixed(digits).split('.');
      const between = /\d([\s.,])\d{3}(?!\d)/.exec(number)?.[1] ?? (mark === ',' ? '\u00a0' : ',');
      return whole.replace(/\B(?=(\d{3})+$)/g, between) + (cents ? mark + cents : '');
    }),
  );
}

const sum = (lines: CartLine[]) => lines.reduce((n, l) => n + amountOf(l.price) * l.quantity, 0);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Le panier, le même dans tous les écrans, gardé sur le téléphone. */
export function useCart() {
  const [changes, keep] = useSaved<Changes>('cart', { quantities: {}, added: [] });
  const { quantities, added } = changes;
  const lines = [...drawn.map((l) => ({ ...l, quantity: quantities[l.id] ?? l.quantity })), ...added];
  const quantity = (id: string) => lines.find((l) => l.id === id)?.quantity ?? 0;

  /** `by` : un de plus, un de moins, ou 0 pour retirer la ligne. */
  const change = (id: string, by: number) => {
    const next = by === 0 ? 0 : Math.max(0, quantity(id) + by);
    if (drawn.some((l) => l.id === id)) keep({ ...changes, quantities: { ...quantities, [id]: next } });
    else keep({ ...changes, added: added.map((l) => (l.id === id ? { ...l, quantity: next } : l)).filter((l) => l.quantity > 0) });
  };
  return {
    /** Articles ajoutés depuis l'application. */
    added,
    empty: lines.every((l) => l.quantity === 0),
    has: (id: string) => quantity(id) > 0,
    change,
    add: (article: Article) => {
      const known = lines.find((l) => same(l.title, article.title));
      if (known) change(known.id, 1);
      else keep({ ...changes, added: [...added, { ...article, id: `+${article.title}`, quantity: 1 }] });
    },
    /** Un texte d'une ligne, avec sa quantité ou son prix du moment. */
    line: (id: string, text: string) => {
      const line = lines.find((l) => l.id === id);
      if (!line) return text;
      if (QUANTITY.test(text)) return text.replace(QUANTITY, (_, word?: string, times?: string) => `${word ?? times}${line.quantity}`);
      return withAmount(text, amountOf(line.price) * line.quantity);
    },
    /** Un texte qui dit le total ; les frais dessinés restent comptés. */
    total: (text: string) => withAmount(text, amountOf(text) + sum(lines) - sum(drawn)),
  };
}
