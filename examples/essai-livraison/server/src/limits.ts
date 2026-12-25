import { createHash } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ClientBase } from 'pg';

import { withDb, type Env } from './db.js';
import { addressOf } from './visitor.js';

/** Combien de demandes d'un même visiteur, et en combien de minutes. À régler selon vos clients. */
const LIMITS = {
  order: { most: 20, minutes: 10 },
  account: { most: 10, minutes: 60 },
  session: { most: 30, minutes: 10 },
  forgot: { most: 10, minutes: 60 },
};
/** Les visiteurs dont l'adresse n'est pas connue comptent ensemble, avec une limite plus haute. */
const TOGETHER = 20;

const HERE = /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd]|fe[89ab])/i;

/** L'adresse à compter : rien pour celle d'un réseau privé, qui est celle d'un relais. */
function network(address = ''): string | undefined {
  const ip = address.trim().replace(/^::ffff:(?=\d+\.)/i, '');
  if (!ip || HERE.test(ip)) return undefined;
  if (!ip.includes(':')) return ip;
  // En IPv6, un abonné reçoit tout un réseau : ses quatre premiers groupes.
  const [start, end] = ip.toLowerCase().split('::');
  const before = start ? start.split(':') : [];
  const after = end ? end.split(':') : [];
  const zeros = end === undefined ? [] : Array<string>(Math.max(0, 8 - before.length - after.length)).fill('0');
  return [...before, ...zeros, ...after].slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

/** Compte une demande ; répond combien ont été faites depuis le début de la période. */
async function count(db: ClientBase, what: string, who: string, minutes: number): Promise<number> {
  const { rows } = await db.query<{ count: number }>(
    `insert into visits as v (what, who) values ($1, $2)
     on conflict (what, who) do update set
       count = case when v.started_at < now() - make_interval(mins => $3) then 1 else v.count + 1 end,
       started_at = case when v.started_at < now() - make_interval(mins => $3) then now() else v.started_at end
     returning count`,
    [what, who, minutes],
  );
  // Un nouveau visiteur : l'occasion d'oublier les anciens.
  if (rows[0].count === 1) await db.query("delete from visits where started_at < now() - interval '1 day'");
  return rows[0].count;
}

/** Refuse les demandes en masse d'un même visiteur. Le compte est dans la base : il tient avec plusieurs serveurs. */
export function limited(what: keyof typeof LIMITS): MiddlewareHandler<{ Bindings: Env }> {
  const { most, minutes } = LIMITS[what];
  return async (c, next) => {
    const from = network(addressOf(c));
    // Une empreinte, pas l'adresse elle-même.
    const who = from ? createHash('sha256').update(from).digest('hex') : 'inconnu';
    const seen = await withDb(c.env, (db) => count(db, what, who, minutes));
    if (seen > (from ? most : most * TOGETHER)) throw new HTTPException(429, { message: 'Trop de demandes à la suite. Réessayez un peu plus tard.' });
    await next();
  };
}
