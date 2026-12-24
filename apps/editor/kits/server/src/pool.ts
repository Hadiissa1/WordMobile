/** Réglages de connexion, lus dans l'environnement : jamais dans le code. */
export function connection(max: number) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL manque : copiez .env.example en .env et remplissez-le.');
  const settings = { max, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 10_000 };
  // Certains hébergeurs signent leur base eux-mêmes : on vérifie avec leur certificat.
  const ca = process.env.DATABASE_CA;
  if (!ca) return { ...settings, connectionString: url };
  const bare = new URL(url);
  bare.searchParams.delete('sslmode');
  return { ...settings, connectionString: bare.toString(), ssl: { ca } };
}
