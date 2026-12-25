import { randomBytes } from 'node:crypto';
import { HTTPException } from 'hono/http-exception';
import type { ClientBase } from 'pg';

import { fingerprint, readEmail, readPassword, seal } from './accounts.js';
import { publicUrl, sendEmail, sendsEmail } from './email.js';

const MINUTES = 30;
/** Liens envoyés à un même client en une heure. */
const LINKS = 3;

/**
 * Envoie un lien pour choisir un nouveau mot de passe. La réponse est la même
 * si l'adresse n'a pas de compte.
 */
export async function askReset(db: ClientBase, body: unknown): Promise<void> {
  const email = readEmail(body);
  if (!sendsEmail()) throw new HTTPException(503, { message: 'Ce service ne sait pas encore envoyer d’e-mails.' });
  const key = randomBytes(32).toString('base64url');
  const hash = fingerprint(key);
  await db.query('begin');
  try {
    // Le compte est retenu pendant le calcul : dix demandes à la fois n'envoient pas dix e-mails.
    const { rows: [found] } = await db.query<{ id: string }>('select id from customers where email = $1 for update', [email]);
    const { rowCount } = found
      ? await db.query(
          `insert into resets (token_hash, customer_id, expires_at) select $1, $2, now() + make_interval(mins => $3)
           where (select count(*) from resets where customer_id = $2 and created_at > now() - interval '1 hour') < $4`,
          [hash, found.id, MINUTES, LINKS],
        )
      : { rowCount: 0 };
    await db.query("delete from resets where created_at < now() - interval '1 day'");
    await db.query('commit');
    if (!rowCount) return;
  } catch (e) {
    await db.query('rollback').catch(() => {});
    throw e;
  }
  try {
    await sendEmail({
      to: email,
      subject: 'Choisir un nouveau mot de passe',
      text: `Bonjour,\n\nPour choisir un nouveau mot de passe, ouvrez ce lien dans les ${MINUTES} minutes :\n${publicUrl()}/password?key=${key}\n\nVous n'avez rien demandé ? Ignorez ce message : votre mot de passe ne change pas.\n`,
    });
  } catch (e) {
    // Un lien jamais parti ne compte pas parmi les envois.
    await db.query('delete from resets where token_hash = $1', [hash]);
    throw e;
  }
}

/** Change le mot de passe. Le lien ne sert qu'une fois, et ferme toutes les sessions du client. */
export async function changePassword(db: ClientBase, form: { key?: unknown; password?: unknown; again?: unknown }): Promise<void> {
  const password = readPassword(form.password);
  if (form.again !== password) throw new HTTPException(400, { message: 'Les deux mots de passe sont différents.' });
  const hash = fingerprint(typeof form.key === 'string' ? form.key : '');
  const alive = 'token_hash = $1 and used_at is null and expires_at > now()';
  const over = () => new HTTPException(410, { message: 'Ce lien ne marche plus. Demandez-en un autre dans l’application.' });
  // Le calcul de l'empreinte est long : pas pour un lien inventé.
  if (!(await db.query(`select 1 from resets where ${alive}`, [hash])).rowCount) throw over();
  const sealed = await seal(password);
  await db.query('begin');
  try {
    const { rows: [used] } = await db.query<{ customer_id: string }>(`update resets set used_at = now() where ${alive} returning customer_id`, [hash]);
    if (!used) throw over();
    await db.query('update customers set password = $2, failures = 0, failed_at = null where id = $1', [used.customer_id, sealed]);
    await db.query('delete from sessions where customer_id = $1', [used.customer_id]);
    await db.query('update resets set used_at = now() where customer_id = $1 and used_at is null', [used.customer_id]);
    await db.query('commit');
  } catch (e) {
    await db.query('rollback').catch(() => {});
    throw e;
  }
}

/** Ces pages portent une clé : ni gardées, ni citées à un autre site, ni montrées dans un cadre. */
export const PAGE_HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const STYLE = `body{font:17px/1.5 system-ui;max-width:24rem;margin:12vh auto;padding:0 1.25rem;color:#141619;background:#fff}
label{display:block;margin:1rem 0}input,button{font:inherit;box-sizing:border-box;width:100%;min-height:48px;border-radius:12px}
input{padding:0 .9rem;border:1px solid #767b84;margin-top:.35rem;background:#fff;color:inherit}button{border:0;margin-top:.5rem;background:#141619;color:#fff}
.non{color:#b3261e}@media(prefers-color-scheme:dark){body,input{background:#141619;color:#f3f4f6}button{background:#f3f4f6;color:#141619}.non{color:#ffb4ab}}`;
const page = (title: string, inside: string) =>
  `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>${STYLE}</style><body><h1>${title}</h1>${inside}</body></html>`;

/** Ouvrir le lien ne l'use pas : des messageries l'ouvrent avant le client. */
export function passwordPage(key: string | undefined, refusal = ''): string {
  if (!key || !/^[\w-]{43}$/.test(key)) return page('Lien incomplet', '<p>Ouvrez le lien reçu par e-mail en entier.');
  const field = (label: string, name: string) => `<label>${label}<input type="password" name="${name}" required minlength="8" maxlength="200" autocomplete="new-password"></label>`;
  return page('Nouveau mot de passe', `${refusal && `<p class="non" role="alert">${refusal}</p>`}<form method="post" action="/password"><input type="hidden" name="key" value="${key}">${field('Mot de passe, 8 caractères au moins', 'password')}${field('Le même, encore une fois', 'again')}<button>Changer le mot de passe</button></form>`);
}
export const changedPage = () => page('Mot de passe changé', "<p>Revenez dans l'application et connectez-vous avec le nouveau.");
