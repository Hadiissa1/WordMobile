import { HTTPException } from 'hono/http-exception';
import type { ClientBase } from 'pg';

export type OrderLine = { title: string; quantity: number; option?: string };
/** `key` : la même pour un nouvel essai, pour ne pas commander deux fois. */
export type Order = { key: string; lines: OrderLine[]; /** Payer à la livraison. */ later: boolean; /** Montant que le client a lu, en centimes. */ shown?: number };
export type PlacedOrder = { id: string; number: string; status: string; total_cents: number; currency: string };

const refuse = (message: string) => new HTTPException(400, { message });
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Une commande bien formée, ou un refus. */
export function readOrder(body: unknown): Order {
  const { key, lines, later, shown_cents: shown } = (body ?? {}) as Record<string, unknown>;
  if (!isText(key, 100) || key.length < 16) throw refuse('Commande sans clé.');
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 50) throw refuse('Une commande a entre 1 et 50 lignes.');
  if (shown !== undefined && !Number.isInteger(shown)) throw refuse('Le montant est illisible.');
  return {
    key,
    later: later === true,
    ...(shown !== undefined ? { shown: shown as number } : {}),
    lines: lines.map((line: unknown): OrderLine => {
      const { title, quantity, option } = (line ?? {}) as Record<string, unknown>;
      if (!isText(title, 200)) throw refuse('Une ligne n’a pas d’article.');
      if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw refuse('Une quantité va de 1 à 99.');
      if (option !== undefined && !isText(option, 200)) throw refuse('Une option est illisible.');
      return { title: title.trim(), quantity, ...(option !== undefined ? { option: option.trim() } : {}) };
    }),
  };
}

export async function placeOrder(db: ClientBase, { key, lines, shown }: Order, customer?: string, online = false): Promise<PlacedOrder> {
  await db.query('begin');
  try {
    const { rows } = await db.query<{ id: string; title: string; price_cents: number; currency: string }>(
      `select id, title, price_cents, currency from articles
       where available and price_cents is not null and lower(title) = any(select lower(t) from unnest($1::text[]) t)`,
      [lines.map((l) => l.title)],
    );
    const known = new Map(rows.map((a) => [a.title.toLowerCase(), a]));
    const bought = lines.map((l) => {
      const article = known.get(l.title.toLowerCase());
      if (!article) throw new HTTPException(409, { message: `« ${l.title} » n’est plus en vente.` });
      return { ...l, article };
    });
    const currency = bought[0].article.currency;
    if (bought.some((l) => l.article.currency !== currency)) throw refuse('Une commande se fait dans une seule monnaie.');
    // Livraison, service : la table « fees ». Un nouvel essai garde le montant du premier.
    const { rows: [{ fees }] } = await db.query<{ fees: number }>('select coalesce(sum(amount_cents), 0)::int as fees from fees');
    const total = bought.reduce((n, l) => n + l.article.price_cents * l.quantity, fees);
    if (shown !== undefined && shown !== total) {
      const { rows: again } = await db.query('select 1 from orders where request_key = $1 and total_cents = $2', [key, shown]);
      if (!again.length) throw new HTTPException(409, { message: 'Les prix ont changé. Vérifiez le nouveau montant, puis réessayez.' });
    }

    const placed = await db.query<PlacedOrder>(
      `insert into orders (request_key, total_cents, currency, customer_id, fees_cents, status) values ($1, $2, $3, $4, $5, $6)
       on conflict (request_key) do nothing returning id, number, status, total_cents, currency`,
      [key, total, currency, customer ?? null, fees, online ? 'unpaid' : 'pending'],
    );
    let order = placed.rows[0];
    if (order) {
      await db.query(
        `insert into order_lines (order_id, article_id, title, option, quantity, price_cents)
         select $1, * from unnest($2::text[], $3::text[], $4::text[], $5::int[], $6::int[])`,
        [order.id, bought.map((l) => l.article.id), bought.map((l) => l.article.title), bought.map((l) => l.option ?? null), bought.map((l) => l.quantity), bought.map((l) => l.article.price_cents)],
      );
    } else {
      // Déjà reçue : le téléphone n'avait pas eu la réponse.
      order = (await db.query<PlacedOrder>('select id, number, status, total_cents, currency from orders where request_key = $1', [key])).rows[0];
    }
    await db.query('commit');
    return order;
  } catch (e) {
    await db.query('rollback').catch(() => {});
    throw e;
  }
}
