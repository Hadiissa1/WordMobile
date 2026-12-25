import type { Context } from 'hono';

/** L'adresse du visiteur, écrite par Cloudflare, qui est devant Render ; sinon, celle que donne Render. */
export const addressOf = (c: Context): string | undefined => c.req.header('CF-Connecting-IP') ?? c.req.header('X-Forwarded-For')?.split(',')[0];
