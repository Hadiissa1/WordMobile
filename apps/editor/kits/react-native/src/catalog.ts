import { useEffect, useMemo } from 'react';
import { AppState } from 'react-native';

import { articles, type Article } from './articles';
import { amountOf, withAmount } from './money';
import { useSaved } from './saved';

/** Un article, tel que le serveur le donne (`GET /articles`). */
type Row = { id: string; title: string; detail: string | null; price: string | null; price_cents: number | null; currency: string | null; image_url: string | null };
/** Une commande du client connecté (src/account.ts) : elle a aussi sa fiche. */
type Order = { id: string; title: string; price: string; detail: string };
/** Un article mis dans la base après le dessin. `text` : où chercher. */
export type Added = { id: string; title: string; price: string; detail: string; src?: string; text: string };

/** Adresse du serveur (dossier server/). Sans elle, les écrans gardent les articles dessinés. */
const URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
const drawn: Record<string, Article> = articles;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Le prix écrit dans la base, avec le montant que le serveur fera payer. */
const priceOf = ({ price, price_cents, currency }: Row) =>
  price_cents === null ? '' : price && amountOf(price) ? withAmount(price, price_cents / 100) : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: currency ?? 'EUR' }).format(price_cents / 100);

/** Relit les articles à l'ouverture, puis chaque fois que l'application revient à l'écran. */
export function useRefresh(ready: boolean) {
  const [, keep] = useSaved<Row[]>('catalog', []);
  useEffect(() => {
    if (!URL || !ready) return;
    let stopped = false;
    let again: ReturnType<typeof setTimeout>;
    /** Un serveur gratuit endormi met une minute à se réveiller : on redemande jusqu'à cinq fois. */
    const load = async (attempt = 1) => {
      clearTimeout(again);
      let done = false;
      const wait = new AbortController();
      const timer = setTimeout(() => wait.abort(), 20_000);
      try {
        const answer = await fetch(`${URL}/articles`, { signal: wait.signal });
        const { articles: rows } = (await answer.json()) as { articles?: Row[] };
        // Une photo gardée par le serveur commence par « / ».
        done = answer.ok && Array.isArray(rows);
        if (done && rows && !stopped) keep(rows.map((r) => (r.image_url?.startsWith('/') ? { ...r, image_url: `${URL}${r.image_url}` } : r)));
      } catch {
        // Pas de connexion : les derniers articles lus restent.
      } finally {
        clearTimeout(timer);
      }
      if (!done && !stopped && attempt < 5) again = setTimeout(() => void load(attempt + 1), 5_000);
    };
    void load();
    const back = AppState.addEventListener('change', (state) => state === 'active' && void load());
    return () => {
      stopped = true;
      clearTimeout(again);
      back.remove();
    };
  }, [ready, keep]);
}

function read(rows: Row[], orders: Order[]) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const rowOf = (id: string) => byId.get(drawn[id]?.row ?? id);
  const ours = new Set(Object.values(drawn).map((a) => a.row));
  // Les commandes dessinées sont des exemples : le serveur donne les vraies.
  const has = (id: string) => (drawn[id]?.order ? !URL : !rows.length || (Object.hasOwn(drawn, id) && !drawn[id].row) || !!rowOf(id));
  /** L'article du moment ; sans la base, celui du dessin. */
  const article = (id: string): Article | undefined => {
    const row = rowOf(id);
    const old = Object.hasOwn(drawn, id) ? drawn[id] : undefined;
    if (!row) return orders.find((o) => o.id === id) ?? old;
    const src = row.image_url ?? old?.image?.src;
    return { ...old, title: row.title, price: priceOf(row), detail: row.detail ?? old?.detail, image: { ...(src ? { src } : {}), alt: old?.image && old.title === row.title ? old.image.alt : row.title } };
  };
  const title = (id: string, text: string) => rowOf(id)?.title ?? text;
  /** Une légende ne change que si elle a changé dans la base. */
  const detail = (id: string, text: string) => {
    const now = rowOf(id)?.detail;
    return now && now !== drawn[id]?.detail ? now : text;
  };
  /** La description d'une photo suit le nom de l'article, s'il a changé dans la base. */
  const alt = (id: string, text: string) => {
    const [old, now] = [drawn[id]?.title, rowOf(id)?.title];
    if (!old || !now || now === old) return text;
    return text.includes(old) ? text.replaceAll(old, now) : now;
  };
  const price = (id: string, text: string) => {
    const row = rowOf(id);
    if (!row || row.price_cents === null) return text;
    return text.trim() === drawn[id]?.price ? priceOf(row) : withAmount(text, row.price_cents / 100);
  };
  const added = rows
    .filter((r) => !ours.has(r.id))
    .map((r): Added => {
      const cost = priceOf(r);
      return { id: r.id, title: r.title, price: cost, detail: r.detail ?? '', src: r.image_url ?? undefined, text: `${r.title} ${r.detail ?? ''} ${cost}` };
    });
  return {
    /** Faux pour un article retiré de la base. Une base vide ne retire rien. */
    has,
    article,
    title,
    detail,
    alt,
    price,
    src: (id: string, src?: string) => rowOf(id)?.image_url ?? src,
    /** Le texte où chercher cet article ; rien s'il n'est plus là. */
    text: (id: string, text: string) => {
      const [old, now] = [drawn[id], article(id)];
      if (!has(id)) return '';
      if (!now || now === old) return text;
      return [[old.title, now.title], [old.detail, now.detail], [old.price, now.price]].reduce((t: string, [a, b]) => (a && b ? t.replace(a, () => b) : t), text);
    },
    added,
    /** Une ligne du panier, au nom et au prix du moment. */
    line: <L extends { title: string; price: string }>(line: L): L => {
      const id = Object.keys(drawn).find((k) => same(drawn[k].title, line.title));
      const row = (id && rowOf(id)) || rows.find((r) => same(r.title, line.title));
      return row && row.price_cents !== null ? { ...line, title: row.title, price: priceOf(row) } : line;
    },
  };
}

/** Les articles de la base, les mêmes dans tous les écrans. */
export function useCatalog() {
  const [rows] = useSaved<Row[] | null>('catalog', null);
  const [orders] = useSaved<Order[] | null>('orders', null);
  return useMemo(() => read((URL && rows) || [], (URL && orders) || []), [rows, orders]);
}

/** Coupe une liste en rangées de `size`. */
export const rowsOf = <T,>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
