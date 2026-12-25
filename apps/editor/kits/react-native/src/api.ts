import { createURL } from 'expo-linking';
import { openAuthSessionAsync } from 'expo-web-browser';
import { useEffect } from 'react';
import { Alert, AppState, Platform } from 'react-native';

import type { CartLine } from './cart';
import { drawn, fees } from './cartItems';
import { amountOf } from './money';
import { save, useSaved } from './saved';

/** Adresse du serveur (dossier server/). Sans elle, l'application marche seule. */
const URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
const web = Platform.OS === 'web';
let sending = false;
/** Garde la clé d'une commande restée sans réponse : la renvoyer ne la double pas. */
let last: { key: string; body: string } | undefined;

type Placed = { id: string; number: string; pay_url?: string };
type Paying = { id: string; number: string };

const newKey = () => `${Date.now().toString(36)}-${Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('')}`;
const say = (title: string, text: string) => (web ? globalThis.alert(`${title}\n${text}`) : Alert.alert(title, text));

/** Où en est le paiement ; `undefined` si le serveur ne répond pas. */
async function statusOf(id: string): Promise<string | undefined> {
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), 20_000);
  try {
    const answer = await fetch(`${URL}/orders/${id}`, { signal: wait.signal });
    return answer.ok ? ((await answer.json()) as { status: string }).status : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
const settled = (status: string | undefined) => status !== undefined && !['unpaid', 'expired'].includes(status);

/**
 * Envoie la commande, la fait payer si le serveur prend les cartes, puis `done`.
 * Si elle ne part pas ou n'est pas payée, l'écran et le panier restent.
 * `later` : le client paie à la livraison. `said` : son nom, son adresse, ce qu'il a répondu.
 */
export async function sendOrder(cart: CartLine[], done: () => void, later = false, said: Record<string, string> = {}) {
  if (!URL) return done();
  if (sending) return;
  sending = true;
  const bought = cart.filter((l) => l.quantity > 0);
  const lines = bought.map(({ title, quantity, option }) => ({ title, quantity, option }));
  const shown = bought.reduce((n, l) => n + Math.round(amountOf(l.price) * 100) * l.quantity, Math.round(fees * 100));
  const body = JSON.stringify({ lines, later, details: Object.entries(said).map(([label, text]) => ({ label, text })), shown_cents: shown, back: web ? globalThis.location.origin : createURL('paid') });
  if (last?.body !== body) last = { key: newKey(), body };
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), 30_000);
  try {
    const answer = await fetch(`${URL}/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: `{"key":${JSON.stringify(last.key)},${body.slice(1)}`, signal: wait.signal });
    clearTimeout(timer);
    if (!answer.ok) {
      const { error } = (await answer.json().catch(() => ({}))) as { error?: string };
      return say('Commande non envoyée', error ?? 'Le serveur a refusé la commande.');
    }
    const { id, number, pay_url } = (await answer.json()) as Placed;
    if (pay_url) {
      save('paying', { id, number } satisfies Paying);
      // Sur le web, la page de paiement remplace l'application, qui reprend au retour (usePaying).
      if (web) return globalThis.location.assign(pay_url);
      await openAuthSessionAsync(pay_url, createURL('paid'));
      const status = await statusOf(id);
      if (status === undefined) return say('Paiement à vérifier', 'Nous n’avons pas pu le vérifier. L’application le fera dès que la connexion revient.');
      if (!settled(status)) return say('Paiement non terminé', 'Votre panier est gardé.');
    }
    last = undefined;
    save('paying', null);
    save('placed', number);
    done();
  } catch {
    say('Commande non envoyée', 'Vérifiez la connexion, puis réessayez.');
  } finally {
    clearTimeout(timer);
    sending = false;
  }
}

/** Un paiement laissé en route (page fermée, application arrêtée) : son résultat, dès qu'on le connaît. */
export function usePaying(ready: boolean) {
  const [paying] = useSaved<Paying | null>('paying', null);
  useEffect(() => {
    if (!URL || !ready || !paying) return;
    let checking = false;
    const check = async () => {
      if (sending || checking) return;
      checking = true;
      const status = await statusOf(paying.id);
      checking = false;
      if (sending || !status || status === 'unpaid') return;
      save('paying', null);
      if (!settled(status)) return;
      last = undefined;
      save('placed', paying.number);
      save('cart', { quantities: Object.fromEntries(drawn.map((l) => [l.id, 0])), added: [] });
      say('Merci !', `Votre commande nº ${paying.number} est enregistrée.`);
    };
    void check();
    const back = AppState.addEventListener('change', (state) => state === 'active' && void check());
    return () => back.remove();
  }, [ready, paying]);
}

/** « Commande nº 1042 » dessiné, au numéro de la commande qui vient de partir. */
export function usePlaced() {
  const [number] = useSaved<string | undefined>('placed', undefined);
  return (text: string) => (number ? text.replace(/\d+/, String(number)) : text);
}
