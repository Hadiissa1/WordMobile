import pg from 'pg';

import { connection } from './pool.js';

export type Env = object;
let pool: pg.Pool | undefined;

/** Prête une connexion à la base, le temps du travail. */
export async function withDb<T>(_env: Env, work: (db: pg.ClientBase) => Promise<T>): Promise<T> {
  if (!pool) {
    pool = new pg.Pool(connection(__MAX__));
    // Une connexion au repos coupée par la base ne doit pas arrêter le serveur.
    pool.on('error', (e) => console.error(e));
  }
  const db = await pool.connect();
  try {
    return await work(db);
  } finally {
    db.release();
  }
}
