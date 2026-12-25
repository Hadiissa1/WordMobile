import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

/**
 * L'adresse du visiteur. Derrière un relais (Caddy, nginx, Traefik), donnez dans
 * CLIENT_IP_HEADER l'en-tête où il l'écrit, comme X-Real-IP, et vérifiez qu'il
 * remplace celui qu'un visiteur aurait inventé.
 */
export function addressOf(c: Context): string | undefined {
  const header = process.env.CLIENT_IP_HEADER;
  return header ? c.req.header(header)?.split(',')[0] : getConnInfo(c).remote.address;
}
