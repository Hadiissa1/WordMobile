import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { HTTPException } from 'hono/http-exception';
import type { ClientBase } from 'pg';

export type Account = { email: string; name: string };
export type PastOrder = { number: string; status: string; total_cents: number; currency: string; created_at: Date };

const SESSION_DAYS = 90;
/** Essais ratés de suite avant d'attendre un quart d'heure. */
const TRIES = 10;
const COST = { N: 16384, r: 8, p: 5 };

const hashWith = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(password.normalize('NFKC'), salt, 32, COST, (e, key) => (e ? no(e) : ok(key))));

/** Le mot de passe n'est jamais gardé : seulement son empreinte, avec un sel propre à chacun. */
export async function seal(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await hashWith(password, salt)).toString('hex')}`;
}
async function opens(password: string, sealed: string): Promise<boolean> {
  const [salt, key] = sealed.split(':').map((x) => Buffer.from(x, 'hex'));
  return timingSafeEqual(await hashWith(password, salt), key);
}

/** La base garde l'empreinte de la clé de session : la lire ne permet pas de se connecter. */
export const fingerprint = (token: string) => createHash('sha256').update(token).digest('hex');
const tokenOf = (header: string | undefined) => /^Bearer ([\w-]{20,200})$/.exec(header ?? '')?.[1];

export function readEmail(body: unknown): string {
  const { email } = (body ?? {}) as Record<string, unknown>;
  if (typeof email !== 'string' || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new HTTPException(400, { message: 'Écrivez votre adresse e-mail.' });
  return email.trim().toLowerCase();
}
export function readPassword(password: unknown): string {
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new HTTPException(400, { message: 'Le mot de passe a au moins 8 caractères.' });
  return password;
}
export function readCredentials(body: unknown): { email: string; password: string; name: string } {
  const { password, name } = (body ?? {}) as Record<string, unknown>;
  return { email: readEmail(body), password: readPassword(password), name: typeof name === 'string' ? name.trim().slice(0, 100) : '' };
}

async function openSession(db: ClientBase, id: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.query('delete from sessions where expires_at < now()');
  await db.query('insert into sessions (token_hash, customer_id, expires_at) values ($1, $2, now() + make_interval(days => $3))', [fingerprint(token), id, SESSION_DAYS]);
  return token;
}

export async function signUp(db: ClientBase, body: unknown): Promise<{ token: string; account: Account }> {
  const { email, password, name } = readCredentials(body);
  const { rows } = await db.query<{ id: string }>('insert into customers (email, name, password) values ($1, $2, $3) on conflict do nothing returning id', [email, name, await seal(password)]);
  if (!rows[0]) throw new HTTPException(409, { message: 'Cet e-mail a déjà un compte. Connectez-vous.' });
  return { token: await openSession(db, rows[0].id), account: { email, name } };
}

export async function signIn(db: ClientBase, body: unknown): Promise<{ token: string; account: Account }> {
  const { email, password } = readCredentials(body);
  // L'essai est compté avant d'être jugé : mille demandes à la fois n'en font pas mille.
  const { rows } = await db.query<{ id: string; name: string; password: string; failures: number }>(
    `update customers set failures = case when failed_at < now() - interval '15 minutes' then 1 else failures + 1 end,
       failed_at = case when failures >= $2 and failed_at >= now() - interval '15 minutes' then failed_at else now() end
     where email = $1 returning id, name, password, failures`,
    [email, TRIES],
  );
  const found = rows[0];
  if (found && found.failures > TRIES) throw new HTTPException(429, { message: 'Trop d’essais. Réessayez dans un quart d’heure.' });
  if (!found || !(await opens(password, found.password))) throw new HTTPException(401, { message: 'E-mail ou mot de passe incorrect.' });
  await db.query('update customers set failures = 0, failed_at = null where id = $1', [found.id]);
  return { token: await openSession(db, found.id), account: { email, name: found.name } };
}

/** Le client de cette demande ; `undefined` sans clé de session, un refus si elle ne vaut plus rien. */
export async function customerOf(db: ClientBase, header: string | undefined): Promise<string | undefined> {
  if (!header) return undefined;
  const token = tokenOf(header);
  const { rows } = token ? await db.query<{ customer_id: string }>('select customer_id from sessions where token_hash = $1 and expires_at > now()', [fingerprint(token)]) : { rows: [] };
  if (!rows[0]) throw new HTTPException(401, { message: 'Reconnectez-vous.' });
  return rows[0].customer_id;
}
export async function mustSignIn(db: ClientBase, header: string | undefined): Promise<string> {
  const id = await customerOf(db, header);
  if (!id) throw new HTTPException(401, { message: 'Connectez-vous.' });
  return id;
}

export async function signOut(db: ClientBase, header: string | undefined): Promise<void> {
  const token = tokenOf(header);
  if (token) await db.query('delete from sessions where token_hash = $1', [fingerprint(token)]);
}

/** Le compte, l'adresse de sa photo et ses commandes, les plus récentes d'abord. */
export async function readAccount(db: ClientBase, id: string): Promise<{ account: Account & { photo: string | null }; orders: PastOrder[] }> {
  const { rows: [account] } = await db.query<Account & { photo: string | null }>("select email, name, (select '/photos/' || p.id from photos p where p.customer_id = c.id) as photo from customers c where id = $1", [id]);
  const { rows: orders } = await db.query<PastOrder>("select number, status, total_cents, currency, created_at from orders where customer_id = $1 and status not in ('unpaid', 'expired') order by created_at desc limit 100", [id]);
  return { account, orders };
}

/**
 * Efface le compte. Ses commandes restent, sans dire de qui elles sont ; celles
 * à livrer gardent leur adresse, dont le marchand a encore besoin.
 */
export async function deleteAccount(db: ClientBase, id: string) {
  await db.query("update orders set details = '[]' where customer_id = $1 and status in ('unpaid', 'expired', 'shipped', 'cancelled')", [id]);
  await db.query('delete from customers where id = $1', [id]);
}
