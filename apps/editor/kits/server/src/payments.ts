import { HTTPException } from 'hono/http-exception';
import type { ClientBase } from 'pg';
import Stripe from 'stripe';

import type { PlacedOrder } from './orders.js';

/**
 * Le paiement par carte, sur la page de Stripe : aucun numéro de carte ne passe
 * par ce serveur ni par l'application. Sans STRIPE_SECRET_KEY, une commande est
 * seulement enregistrée, « pending ».
 */
export const paysOnline = () => !!process.env.STRIPE_SECRET_KEY;
const open = () => new Stripe(process.env.STRIPE_SECRET_KEY!, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 1, timeout: 15_000 });

type Session = Stripe.Checkout.Session;
type Unpaid = { id: string; number: string; status: string; total_cents: number; fees_cents: number; currency: string; payment_session: string | null; payment_tries: number };

/** Stripe compte en plus petite unité de la monnaie : pas toujours des centièmes. */
const WHOLE = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
const THOUSANDS = new Set(['BHD', 'JOD', 'KWD', 'OMR', 'TND']);
export const toStripe = (cents: number, currency: string) => (WHOLE.has(currency) ? Math.round(cents / 100) : THOUSANDS.has(currency) ? cents * 10 : cents);

/** Où revenir après la page de Stripe : l'application, ou sa version web. Jamais un autre site. */
export function readBack(back: unknown): string {
  // Une application qui n'a pas d'adresse à elle : le client ferme la page.
  if (back === 'close') return back;
  if (typeof back === 'string' && back.length <= 500) {
    const web = process.env.ALLOWED_ORIGIN;
    if (web && (back === web || back.startsWith(`${web}/`))) return back;
    if (/^[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]*$/i.test(back) && !/^(https?|javascript|data|file|blob|vbscript|intent|ws|wss|ftp):/i.test(back)) return back;
  }
  throw new HTTPException(400, { message: 'Adresse de retour refusée.' });
}

/** Ce que dit Stripe de cette page de paiement, noté dans la commande. */
async function note(db: ClientBase, session: Session): Promise<void> {
  const id = session.metadata?.order_id;
  if (!id) return;
  if (session.status === 'complete') {
    const paid = session.payment_status !== 'unpaid';
    const { rows: [order] } = await db.query<{ total_cents: number; currency: string }>('select total_cents, currency from orders where id::text = $1', [id]);
    if (!order) return;
    if (session.amount_total !== toStripe(order.total_cents, order.currency) || session.currency !== order.currency.toLowerCase()) {
      console.error(`Commande ${id} : le montant payé n'est pas celui de la commande.`);
      return;
    }
    // Un avis en retard ne défait pas un paiement reçu.
    if (paid) await db.query("update orders set status = 'paid', paid_at = now(), payment_session = $2 where id::text = $1 and status in ('unpaid', 'processing', 'expired')", [id, session.id]);
    else await db.query("update orders set status = 'processing' where id::text = $1 and payment_session = $2 and status = 'unpaid'", [id, session.id]);
  } else if (session.status === 'expired') await db.query("update orders set status = 'expired' where id::text = $1 and payment_session = $2 and status = 'unpaid'", [id, session.id]);
}

const read = async (db: ClientBase, id: string) =>
  (await db.query<Unpaid>('select id, number, status, total_cents, fees_cents, currency, payment_session, payment_tries from orders where id::text = $1', [id])).rows[0] as Unpaid | undefined;

/** L'état d'une commande, demandé à Stripe tant qu'elle n'est pas réglée. */
export async function orderStatus(db: ClientBase, id: string): Promise<{ number: string; status: string }> {
  let order = await read(db, id);
  if (!order) throw new HTTPException(404, { message: 'Commande introuvable.' });
  if (paysOnline() && order.payment_session && ['unpaid', 'processing'].includes(order.status)) {
    await note(db, await open().checkout.sessions.retrieve(order.payment_session));
    order = (await read(db, id))!;
  }
  return { number: order.number, status: order.status };
}

/** La page de Stripe où payer cette commande ; rien si elle l'est déjà. */
export async function payPage(db: ClientBase, placed: PlacedOrder, back: string, server: string): Promise<string | undefined> {
  const stripe = open();
  let order = (await read(db, placed.id))!;
  if (order.payment_session) {
    const known = await stripe.checkout.sessions.retrieve(order.payment_session);
    if (known.status === 'open' && known.url) return known.url;
    await note(db, known);
    order = (await read(db, placed.id))!;
  }
  if (!['unpaid', 'expired'].includes(order.status)) return undefined;

  const { rows: lines } = await db.query<{ title: string; option: string | null; quantity: number; price_cents: number }>('select title, option, quantity, price_cents from order_lines where order_id = $1 order by id', [order.id]);
  const currency = order.currency.toLowerCase();
  const item = (name: string, cents: number, quantity: number) => ({ quantity, price_data: { currency, unit_amount: toStripe(cents, order.currency), product_data: { name } } });
  const home = `${server}/paid?back=${encodeURIComponent(back)}`;
  const session = await stripe.checkout.sessions.create(
    {
      mode: 'payment',
      line_items: [...lines.map((l) => item(l.option ? `${l.title} (${l.option})` : l.title, l.price_cents, l.quantity)), ...(order.fees_cents ? [item('Frais', order.fees_cents, 1)] : [])],
      client_reference_id: `commande-${order.number}`,
      metadata: { order_id: order.id },
      payment_intent_data: { description: `Commande nº ${order.number}`, metadata: { order_id: order.id } },
      success_url: home,
      cancel_url: home,
    },
    // Deux demandes à la fois reçoivent la même page : on ne paie pas deux fois.
    { idempotencyKey: `${order.id}-${order.payment_tries}` },
  );
  await db.query("update orders set payment_session = $2, payment_tries = payment_tries + 1, status = 'unpaid' where id = $1 and payment_tries = $3 and status in ('unpaid', 'expired')", [order.id, session.id, order.payment_tries]);
  return session.url ?? undefined;
}

/** Un avis de Stripe, vérifié par sa signature. */
export async function readNotice(db: ClientBase, body: string, signature: string | undefined): Promise<void> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!paysOnline() || !secret) throw new HTTPException(404, { message: 'Paiement non réglé.' });
  let event: Stripe.Event;
  try {
    event = await Stripe.webhooks.constructEventAsync(body, signature ?? '', secret, undefined, Stripe.createSubtleCryptoProvider());
  } catch {
    throw new HTTPException(400, { message: 'Signature refusée.' });
  }
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded' || event.type === 'checkout.session.expired') await note(db, event.data.object);
  // Un virement refusé après coup : le client pourra payer de nouveau.
  if (event.type === 'checkout.session.async_payment_failed') await db.query("update orders set status = 'expired' where payment_session = $1 and status in ('unpaid', 'processing')", [event.data.object.id]);
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** La page qui ramène dans l'application. */
export const backPage = (back: string) => {
  const say = back === 'close' ? "<p>Fermez cette page pour revenir à l'application." : `<a href="${escape(back)}">Revenir à l'application</a>`;
  const go = back === 'close' ? '' : `<meta http-equiv="refresh" content="0;url=${escape(back)}">`;
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${go}<title>Retour à l'application</title><body style="font:18px system-ui;display:grid;place-items:center;min-height:90vh">${say}</body></html>`;
};
