// Crée les tables et y met les articles du design. Se relance sans rien effacer.
import { readFile } from 'node:fs/promises';
import pg from 'pg';

import { connection } from '../src/pool.js';

const { max: _, idleTimeoutMillis: __, ...settings } = connection(1);
const db = new pg.Client(settings);
await db.connect();
try {
  for (const file of ['schema.sql', 'seed.sql']) await db.query(await readFile(new URL(`../db/${file}`, import.meta.url), 'utf8'));
  const { rows } = await db.query('select count(*)::int as n from articles');
  console.log(`Base prête : ${rows[0].n} article(s).`);
} finally {
  await db.end();
}
