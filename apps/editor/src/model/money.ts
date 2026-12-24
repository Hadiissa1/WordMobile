/** Montants et quantités écrits dans un texte. Mêmes règles dans les projets générés (kits). */
export const PRICE = /[€$£]\s?\d(?:[\d.,]*\d)?|\d(?:[\d\s.,]*\d)?\s?(?:€|\$|£|(?:eur|usd|da|dh|mad|dzd|tnd|fcfa)\b)/i;
const NUMBER = /\d(?:[\d\s.,]*\d)?/;
export const QUANTITY = /((?:quantit[ée]|quantity|qt[ée]|qty)\s*:?\s*)\d+|^([x×]\s?)\d+$/i;

/** Montant écrit dans un texte : « Payer 1 299,90 € » → 1299.9. */
export function amountOf(text: string): number {
  const number = (PRICE.exec(text)?.[0].match(NUMBER)?.[0] ?? "0").replace(/\s/g, "");
  const cents = /[.,](\d{1,2})$/.exec(number)?.[1] ?? "";
  return Number(`${number.slice(0, cents ? -cents.length - 1 : undefined).replace(/[.,]/g, "")}.${cents || 0}`);
}

/** Le même texte avec un autre montant, écrit de la même façon. */
export function withAmount(text: string, amount: number): string {
  return text.replace(PRICE, (price) =>
    price.replace(NUMBER, (number) => {
      const decimals = /([.,])\d{1,2}$/.exec(number);
      const mark = decimals?.[1] ?? ",";
      const digits = decimals || !Number.isInteger(Math.round(amount * 100) / 100) ? 2 : 0;
      const [whole, cents] = amount.toFixed(digits).split(".");
      const between = /\d([\s.,])\d{3}(?!\d)/.exec(number)?.[1] ?? (mark === "," ? "\u00a0" : ",");
      return whole.replace(/\B(?=(\d{3})+$)/g, between) + (cents ? mark + cents : "");
    }),
  );
}

export const withQuantity = (text: string, quantity: number): string => text.replace(QUANTITY, (_, word?: string, times?: string) => `${word ?? times}${quantity}`);
