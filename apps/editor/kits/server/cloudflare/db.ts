import { Client, type ClientBase } from 'pg';

/** Hyperdrive garde les connexions ouvertes près de la base ; voir wrangler.jsonc. */
export type Env = { HYPERDRIVE: { connectionString: string } };

/** Ouvre une connexion à la base, le temps du travail. */
export async function withDb<T>(env: Env, work: (db: ClientBase) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: env.HYPERDRIVE.connectionString });
  await db.connect();
  try {
    return await work(db);
  } finally {
    await db.end();
  }
}
