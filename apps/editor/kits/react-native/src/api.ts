import { Alert, Platform } from 'react-native';

import type { CartLine } from './cart';
import { save, useSaved } from './saved';

/** Adresse du serveur (dossier server/). Sans elle, l'application marche seule. */
const URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
let sending = false;
/** Garde la clé d'une commande restée sans réponse : la renvoyer ne la double pas. */
let last: { key: string; lines: string } | undefined;

const newKey = () => `${Date.now().toString(36)}-${Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('')}`;
const say = (text: string) => (Platform.OS === 'web' ? globalThis.alert(text) : Alert.alert('Commande non envoyée', text));

/** Envoie la commande, puis `done`. Si elle ne part pas, l'écran et le panier restent. */
export async function sendOrder(cart: CartLine[], done: () => void) {
  if (!URL) return done();
  if (sending) return;
  sending = true;
  const lines = JSON.stringify(cart.filter((l) => l.quantity > 0).map(({ title, quantity, option }) => ({ title, quantity, option })));
  if (last?.lines !== lines) last = { key: newKey(), lines };
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), 20_000);
  try {
    const answer = await fetch(`${URL}/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: `{"key":${JSON.stringify(last.key)},"lines":${lines}}`, signal: wait.signal });
    if (!answer.ok) {
      const { error } = (await answer.json().catch(() => ({}))) as { error?: string };
      return say(error ?? 'Le serveur a refusé la commande.');
    }
    const { number } = (await answer.json().catch(() => ({}))) as { number?: string };
    last = undefined;
    save('placed', number);
    done();
  } catch {
    say('Vérifiez la connexion, puis réessayez.');
  } finally {
    clearTimeout(timer);
    sending = false;
  }
}

/** « Commande nº 1042 » dessiné, au numéro de la commande qui vient de partir. */
export function usePlaced() {
  const [number] = useSaved<string | undefined>('placed', undefined);
  return (text: string) => (number ? text.replace(/\d+/, String(number)) : text);
}
