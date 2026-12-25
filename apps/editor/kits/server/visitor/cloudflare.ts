import type { Context } from 'hono';

/** L'adresse du visiteur. Cloudflare l'écrit lui-même : elle ne s'invente pas. */
export const addressOf = (c: Context): string | undefined => c.req.header('CF-Connecting-IP');
