import { randomBytes } from 'node:crypto';
import { HTTPException } from 'hono/http-exception';
import type { ClientBase } from 'pg';

/** Une photo pèse au plus 1 Mo : l'application la réduit avant de l'envoyer. */
export const MAX_PHOTO = 1024 * 1024;

/** Le type se lit dans le fichier, jamais dans ce que dit l'envoi. */
export function typeOf(bytes: Buffer): string | undefined {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return undefined;
}

/** Une adresse impossible à deviner, nouvelle à chaque photo. */
export const newPhoto = () => randomBytes(18).toString('base64url');
export const photoPath = (id: string) => `/photos/${id}`;

/** La photo du client, à la place de l'ancienne : { photo }, en base64. */
export async function keepPhoto(db: ClientBase, customer: string, body: unknown): Promise<{ photo: string }> {
  const { photo } = (body ?? {}) as Record<string, unknown>;
  const bytes = Buffer.from(typeof photo === 'string' ? photo : '', 'base64');
  if (bytes.length > MAX_PHOTO) throw new HTTPException(413, { message: 'Cette photo est trop lourde.' });
  const type = typeOf(bytes);
  if (!type) throw new HTTPException(400, { message: 'Choisissez une photo JPEG, PNG ou WebP.' });
  const id = newPhoto();
  await db.query(
    `insert into photos (id, customer_id, type, bytes) values ($1, $2, $3, $4)
     on conflict (customer_id) do update set id = excluded.id, type = excluded.type, bytes = excluded.bytes, created_at = now()`,
    [id, customer, type, bytes],
  );
  return { photo: photoPath(id) };
}

export const removePhoto = (db: ClientBase, customer: string) => db.query('delete from photos where customer_id = $1', [customer]);

export async function readPhoto(db: ClientBase, id: string): Promise<{ type: string; bytes: Buffer }> {
  const { rows } = await db.query<{ type: string; bytes: Buffer }>('select type, bytes from photos where id = $1', [id]);
  if (!rows[0]) throw new HTTPException(404, { message: 'Photo introuvable.' });
  return rows[0];
}
/** Une adresse montre toujours la même photo : le téléphone peut la garder une semaine. */
export const photoHeaders = (type: string) => ({
  'Content-Type': type,
  'Cache-Control': 'private, max-age=604800, immutable',
  'Content-Security-Policy': "default-src 'none'",
  'X-Content-Type-Options': 'nosniff',
});
