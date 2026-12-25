import type { Context } from 'hono';

/** L'adresse du visiteur. Vercel remplace celle qu'un visiteur aurait inventée. */
export const addressOf = (c: Context): string | undefined => c.req.header('X-Real-IP');
