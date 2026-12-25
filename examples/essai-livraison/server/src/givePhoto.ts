// Donne une photo à un article : npm run photo -- <identifiant ou nom de l'article> <fichier>
import { readFile, stat } from 'node:fs/promises';
import pg from 'pg';

import { MAX_PHOTO, newPhoto, photoPath, typeOf } from './photos.js';
import { connection } from './pool.js';

async function give(name: string | undefined, path: string | undefined): Promise<string> {
  if (!name || !path) throw new Error('Usage : npm run photo -- "nom de l’article" photo.jpg');
  if ((await stat(path)).size > MAX_PHOTO) throw new Error('Cette photo pèse plus de 1 Mo : réduisez-la d’abord, 1200 points de large suffisent.');
  const bytes = await readFile(path);
  const type = typeOf(bytes);
  if (!type) throw new Error('Il faut une photo JPEG, PNG ou WebP.');

  const { max: _, idleTimeoutMillis: __, ...settings } = connection(1);
  const db = new pg.Client(settings);
  await db.connect();
  try {
    await db.query('begin');
    const { rows: [article] } = await db.query<{ id: string; title: string; image_url: string | null }>('select id, title, image_url from articles where id = $1 or lower(title) = lower($1) order by id = $1 desc limit 1 for update', [name]);
    if (!article) throw new Error(`Aucun article ne s’appelle « ${name} ».`);
    const id = newPhoto();
    await db.query('insert into photos (id, type, bytes) values ($1, $2, $3)', [id, type, bytes]);
    await db.query('update articles set image_url = $1 where id = $2', [photoPath(id), article.id]);
    // L'ancienne ne sert plus, sauf si un autre article la montre.
    await db.query("delete from photos where customer_id is null and '/photos/' || id = $1 and not exists (select 1 from articles where image_url = $1)", [article.image_url]);
    await db.query('commit');
    return `« ${article.title} » a sa photo.`;
  } finally {
    await db.end();
  }
}

try {
  console.log(await give(process.argv[2], process.argv[3]));
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
