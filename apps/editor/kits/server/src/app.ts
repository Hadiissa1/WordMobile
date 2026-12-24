import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';

import { customerOf, deleteAccount, mustSignIn, readAccount, signIn, signOut, signUp } from './accounts.js';
import { withDb, type Env } from './db.js';
import { placeOrder, readOrder } from './orders.js';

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
app.post('/account', small, async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  return c.json(await withDb(c.env, (db) => signUp(db, body)), 201);
});
/** Connecte : { email, password }. La clé reçue va dans l'en-tête Authorization des demandes suivantes. */
app.post('/session', small, async (c) => {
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

/** Enregistre une commande, au nom du client s'il est connecté. Les prix viennent de la base, jamais du téléphone. */
app.post('/orders', bodyLimit({ maxSize: 32 * 1024 }), async (c) => {
  const order = readOrder(await c.req.json().catch(() => null));
  return c.json(await withDb(c.env, async (db) => placeOrder(db, order, await customerOf(db, c.req.header('Authorization')))), 201);
});

app.notFound((c) => c.json({ error: 'Adresse inconnue.' }, 404));
app.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ error: e.message || 'Demande refusée.' }, e.status);
  // Le détail reste dans les journaux du serveur.
  console.error(e);
  return c.json({ error: 'Le serveur a rencontré un problème.' }, 500);
});

export default app;
