import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';

import { customerOf, deleteAccount, mustSignIn, readAccount, signIn, signOut, signUp } from './accounts.js';
import { withDb, type Env } from './db.js';
import { limited } from './limits.js';
import { placeOrder, readOrder } from './orders.js';
import { askReset, changedPage, changePassword, PAGE_HEADERS, passwordPage } from './passwords.js';
import { backPage, orderStatus, payPage, paysOnline, readBack, readNotice } from './payments.js';
import { keepPhoto, MAX_PHOTO, photoHeaders, readPhoto, removePhoto } from './photos.js';

type Article = { id: string; title: string; detail: string | null; price: string | null; price_cents: number | null; currency: string | null; image_url: string | null };
const COLUMNS = 'id, title, detail, price, price_cents, currency, image_url';

const app = new Hono<{ Bindings: Env }>();

// Une application installée n'en a pas besoin ; sa version web, si : donnez son
// adresse dans ALLOWED_ORIGIN. Sans elle, aucun autre site ne lit les réponses.
app.use(cors({ origin: (origin) => (origin && origin === process.env.ALLOWED_ORIGIN ? origin : null) }));

/** Le serveur répond, et la base aussi. */
app.get('/health', async (c) => {
  await withDb(c.env, (db) => db.query('select 1'));
  return c.json({ ok: true });
});

app.get('/articles', async (c) => {
  const { rows } = await withDb(c.env, (db) => db.query<Article>(`select ${COLUMNS} from articles where available order by position, title limit 500`));
  return c.json({ articles: rows });
});

app.get('/articles/:id', async (c) => {
  const { rows } = await withDb(c.env, (db) => db.query<Article>(`select ${COLUMNS} from articles where id = $1 and available`, [c.req.param('id')]));
  if (!rows[0]) throw new HTTPException(404, { message: 'Article introuvable.' });
  return c.json(rows[0]);
});

const small = bodyLimit({ maxSize: 4 * 1024 });

/** Crée un compte : { email, password, name }. */
app.post('/account', small, limited('account'), async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  return c.json(await withDb(c.env, (db) => signUp(db, body)), 201);
});
/** Connecte : { email, password }. La clé reçue va dans l'en-tête Authorization des demandes suivantes. */
app.post('/session', small, limited('session'), async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  return c.json(await withDb(c.env, (db) => signIn(db, body)));
});
app.delete('/session', async (c) => {
  await withDb(c.env, (db) => signOut(db, c.req.header('Authorization')));
  return c.body(null, 204);
});
app.get('/account', async (c) => c.json(await withDb(c.env, async (db) => readAccount(db, await mustSignIn(db, c.req.header('Authorization'))))));
app.delete('/account', async (c) => {
  await withDb(c.env, async (db) => deleteAccount(db, await mustSignIn(db, c.req.header('Authorization'))));
  return c.body(null, 204);
});

/** La photo de profil : { photo }, en base64. Répond son adresse. */
app.put('/account/photo', bodyLimit({ maxSize: Math.ceil((MAX_PHOTO * 4) / 3) + 1024 }), async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  return c.json(await withDb(c.env, async (db) => keepPhoto(db, await mustSignIn(db, c.req.header('Authorization')), body)));
});
app.delete('/account/photo', async (c) => {
  await withDb(c.env, async (db) => removePhoto(db, await mustSignIn(db, c.req.header('Authorization'))));
  return c.body(null, 204);
});
/** Une photo de profil ou d'article. Son adresse, tirée au hasard, ne se devine pas. */
app.get('/photos/:id', async (c) => {
  const { type, bytes } = await withDb(c.env, (db) => readPhoto(db, c.req.param('id')));
  return c.body(new Uint8Array(bytes), 200, photoHeaders(type));
});

/** Mot de passe oublié : { email }. Un lien part si l'adresse a un compte ; la réponse ne le dit pas. */
app.post('/password/forgot', small, limited('forgot'), async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  await withDb(c.env, (db) => askReset(db, body));
  return c.body(null, 204);
});
/** La page où mène ce lien, puis son formulaire. */
app.get('/password', (c) => c.html(passwordPage(c.req.query('key')), 200, PAGE_HEADERS));
app.post('/password', small, async (c) => {
  const form = await c.req.parseBody();
  try {
    await withDb(c.env, (db) => changePassword(db, form));
  } catch (e) {
    if (!(e instanceof HTTPException)) throw e;
    return c.html(passwordPage(typeof form.key === 'string' ? form.key : '', e.message), e.status, PAGE_HEADERS);
  }
  return c.html(changedPage(), 200, PAGE_HEADERS);
});

/** Enregistre une commande, au nom du client s'il est connecté. Les prix viennent de la base, jamais du téléphone. */
app.post('/orders', bodyLimit({ maxSize: 32 * 1024 }), limited('order'), async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  const order = readOrder(body);
  // `back` : l'application sait ouvrir la page de Stripe, et y revenir.
  const { back } = body as { back?: unknown };
  const online = paysOnline() && !order.later && back !== undefined;
  const home = online ? readBack(back) : '';
  const url = new URL(c.req.url);
  const secure = c.req.header('X-Forwarded-Proto')?.startsWith('https');
  const placed = await withDb(c.env, async (db) => {
    const done = await placeOrder(db, order, await customerOf(db, c.req.header('Authorization')), online);
    return online ? { ...done, pay_url: await payPage(db, done, home, `${secure ? 'https:' : url.protocol}//${url.host}`) } : done;
  });
  return c.json(placed, 201);
});
/** L'état d'une commande. Son identifiant, tiré au hasard, n'est connu que du téléphone qui l'a passée. */
app.get('/orders/:id', async (c) => c.json(await withDb(c.env, (db) => orderStatus(db, c.req.param('id')))));
/** Après la page de Stripe : ramène dans l'application. */
app.get('/paid', (c) => c.html(backPage(readBack(c.req.query('back')))));
/** Stripe prévient ici qu'un paiement est reçu, même si le client ne revient pas. */
app.post('/payments/webhook', bodyLimit({ maxSize: 512 * 1024 }), async (c) => {
  const body = await c.req.text();
  await withDb(c.env, (db) => readNotice(db, body, c.req.header('Stripe-Signature')));
  return c.json({ received: true });
});

app.notFound((c) => c.json({ error: 'Adresse inconnue.' }, 404));
app.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ error: e.message || 'Demande refusée.' }, e.status);
  // Le détail reste dans les journaux du serveur.
  console.error(e);
  return c.json({ error: 'Le serveur a rencontré un problème.' }, 500);
});

export default app;
