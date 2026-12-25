import { serve } from '@hono/node-server';

import app from './app.js';

const server = serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3000) }, ({ port }) => console.log(`Serveur prêt : http://localhost:${port}`));
// L'hébergeur prévient avant d'arrêter : on finit les demandes en cours.
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => server.close(() => process.exit(0)));
