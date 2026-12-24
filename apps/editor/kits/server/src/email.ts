import { HTTPException } from 'hono/http-exception';

/**
 * L'envoi d'e-mails, par Brevo ou Resend. Réglages : EMAIL_SERVICE, EMAIL_KEY,
 * EMAIL_FROM et l'adresse de ce serveur, qui va dans les liens envoyés.
 */
export type Email = { to: string; subject: string; text: string };

/** Expéditeur : « Ma boutique <bonjour@exemple.com> », ou l'adresse seule. */
function sender(): { name: string; email: string } | undefined {
  const from = process.env.EMAIL_FROM?.trim() ?? '';
  const [, name, email] = /^(.*)<([^<>\s]+@[^<>\s]+)>$/.exec(from) ?? [, '', from];
  return email?.includes('@') ? { name: name!.replace(/"/g, '').trim(), email } : undefined;
}

const SERVICES: Record<string, (key: string, from: { name: string; email: string }, mail: Email) => [url: string, headers: Record<string, string>, body: unknown]> = {
  brevo: (key, from, { to, subject, text }) => ['https://api.brevo.com/v3/smtp/email', { 'api-key': key }, { sender: from.name ? from : { email: from.email }, to: [{ email: to }], subject, textContent: text }],
  resend: (key, from, { to, subject, text }) => ['https://api.resend.com/emails', { Authorization: `Bearer ${key}` }, { from: from.name ? `"${from.name}" <${from.email}>` : from.email, to: [to], subject, text }],
};

/**
 * L'adresse publique de ce serveur. Elle ne vient jamais de la demande reçue :
 * quelqu'un pourrait y écrire la sienne, et recevoir les liens des clients.
 */
export function publicUrl(): string | undefined {
  const { PUBLIC_URL, RENDER_EXTERNAL_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  const url = PUBLIC_URL || RENDER_EXTERNAL_URL || (VERCEL_PROJECT_PRODUCTION_URL && `https://${VERCEL_PROJECT_PRODUCTION_URL}`);
  return url && /^https?:\/\/[^\s/]+/.test(url) ? url.replace(/\/+$/, '') : undefined;
}

export const sendsEmail = () => !!(process.env.EMAIL_KEY && SERVICES[process.env.EMAIL_SERVICE ?? ''] && sender() && publicUrl());

export async function sendEmail(mail: Email): Promise<void> {
  const [url, headers, body] = SERVICES[process.env.EMAIL_SERVICE!](process.env.EMAIL_KEY!, sender()!, mail);
  const answer = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'app-server' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  }).catch((e: unknown) => {
    console.error('E-mail non envoyé :', e);
  });
  if (answer?.ok) return;
  // La raison (clé refusée, expéditeur non vérifié) reste dans les journaux du serveur.
  if (answer) console.error(`E-mail non envoyé : ${answer.status} ${(await answer.text()).slice(0, 500)}`);
  throw new HTTPException(502, { message: 'L’e-mail n’est pas parti. Réessayez plus tard.' });
}
