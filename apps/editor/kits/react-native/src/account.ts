import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { Alert, AppState, Platform } from 'react-native';

import { save, useSaved } from './saved';

/** `photo` : l'adresse de sa photo de profil, s'il en a une. */
export type Account = { email: string; name: string; photo?: string | null };
/** Une commande du client, prête à s'afficher. */
export type PastOrder = { id: string; title: string; price: string; detail: string; src?: string };
type Row = { number: string; status: string; total_cents: number; currency: string; created_at: string };
type Form = { email: string; password: string; name?: string; again?: string };

/** Adresse du serveur (dossier server/). Sans elle, les écrans restent ceux du dessin. */
const URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
const KEY = 'session';
const web = Platform.OS === 'web';
const STATUS: Record<string, string> = { pending: 'Reçue', processing: 'Paiement en cours', paid: 'Payée', shipped: 'Envoyée', cancelled: 'Annulée' };

const say = (title: string, text = '') => (web ? globalThis.alert([title, text].filter(Boolean).join('\n')) : Alert.alert(title, text));

/* La clé de session reste dans le coffre du téléphone ; sur le web, dans l'onglet. */
let token: string | null | undefined;
async function session(): Promise<string | null> {
  if (token === undefined) token = web ? sessionStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY).catch(() => null);
  return token;
}
async function hold(next: string | null) {
  token = next;
  if (web) return next ? sessionStorage.setItem(KEY, next) : sessionStorage.removeItem(KEY);
  await (next ? SecureStore.setItemAsync(KEY, next) : SecureStore.deleteItemAsync(KEY)).catch(() => {});
}
/** Oublie le client sur ce téléphone. */
export async function forget() {
  await hold(null);
  save('account', null);
  save('orders', []);
}

/** L'en-tête qui dit au serveur qui demande ; vide si personne n'est connecté. */
export async function signedHeaders(): Promise<Record<string, string>> {
  const key = await session();
  return key ? { Authorization: `Bearer ${key}` } : {};
}

async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; data?: T; error?: string }> {
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), 20_000);
  try {
    const headers = { ...(await signedHeaders()), ...(body ? { 'Content-Type': 'application/json' } : {}) };
    const answer = await fetch(`${URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: wait.signal });
    const data = answer.status === 204 ? {} : await answer.json();
    return answer.ok ? { status: answer.status, data: data as T } : { status: answer.status, error: (data as { error?: string }).error ?? 'Le serveur a refusé la demande.' };
  } catch {
    return { status: 0, error: 'Vérifiez la connexion, puis réessayez.' };
  } finally {
    clearTimeout(timer);
  }
}

const orderOf = (o: Row): PastOrder => ({
  id: `commande-${o.number}`,
  title: `Commande nº ${o.number}`,
  price: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: o.currency }).format(o.total_cents / 100),
  detail: `${STATUS[o.status] ?? o.status}, passée le ${new Date(o.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`,
});

/** Une photo gardée par le serveur commence par « / ». */
const full = (path?: string | null) => (path?.startsWith('/') ? `${URL}${path}` : path);

/** Relit le compte et ses commandes. */
export async function refreshAccount() {
  const key = await session();
  if (!URL || !key) return;
  const { status, data } = await call<{ account: Account; orders: Row[] }>('GET', '/account');
  // Entre-temps, le client a pu se déconnecter.
  if (token !== key) return;
  if (status === 401) return forget();
  if (!data) return;
  save('account', { ...data.account, photo: full(data.account.photo) });
  save('orders', data.orders.map(orderOf));
}

/** À l'ouverture, puis chaque fois que l'application revient à l'écran. */
export function useAccountRefresh(ready: boolean) {
  useEffect(() => {
    if (!URL || !ready) return;
    void refreshAccount();
    const back = AppState.addEventListener('change', (state) => state === 'active' && void refreshAccount());
    return () => back.remove();
  }, [ready]);
}

let busy = false;
async function enter(path: string, { again, ...form }: Form, done: () => void) {
  if (!URL) return done();
  if (busy) return;
  if (again !== undefined && again !== form.password) return say('Les deux mots de passe sont différents.');
  busy = true;
  try {
    const { data, error } = await call<{ token: string; account: Account }>('POST', path, form);
    if (!data) return say(error ?? '');
    save('orders', []);
    await hold(data.token);
    save('account', data.account);
    await refreshAccount();
    done();
  } finally {
    busy = false;
  }
}
/** Connecte, puis `done`. Si le serveur refuse, l'écran reste et dit pourquoi. */
export const signIn = (form: Form, done = () => {}) => enter('/session', form, done);
/** Crée le compte et connecte, puis `done`. */
export const signUp = (form: Form, done = () => {}) => enter('/account', form, done);

/** Demande un lien pour choisir un nouveau mot de passe, puis `done`. */
export async function forgotPassword(email: string, done = () => {}) {
  if (!URL) return done();
  if (busy) return;
  busy = true;
  try {
    const { data, error } = await call('POST', '/password/forgot', { email });
    if (!data) return say(error ?? '');
    say('Regardez vos e-mails', 'Si cette adresse a un compte, un lien pour choisir un nouveau mot de passe vient de partir.');
    done();
  } finally {
    busy = false;
  }
}

export async function signOut(done = () => {}) {
  if (URL && (await session())) {
    await call('DELETE', '/session');
    await forget();
  }
  done();
}

const confirmed = (title: string, text: string, yes: string) =>
  web
    ? Promise.resolve(globalThis.confirm(`${title}\n${text}`))
    : new Promise<boolean>((ok) =>
        Alert.alert(title, text, [{ text: 'Annuler', style: 'cancel', onPress: () => ok(false) }, { text: yes, style: 'destructive', onPress: () => ok(true) }], { onDismiss: () => ok(false) }),
      );
/** Efface le compte, après une question. */
export async function removeAccount(done = () => {}) {
  if (!URL) return done();
  if (!(await session())) return say('Connectez-vous pour supprimer votre compte.');
  if (!(await confirmed('Supprimer votre compte ?', 'Cette action est définitive.', 'Supprimer'))) return;
  const { data, error } = await call('DELETE', '/account');
  if (!data) return say(error ?? '');
  await forget();
  done();
}

/** Envoie la photo que rend `choose` ; rien si le client renonce. */
export async function keepPhoto(choose: () => Promise<string | undefined>) {
  if (!URL || busy) return;
  busy = true;
  try {
    const photo = await choose().catch(() => null);
    if (photo === undefined) return;
    if (!photo) return say('Cette photo ne s’ouvre pas. Choisissez-en une autre.');
    const { data, error } = await call('PUT', '/account/photo', { photo });
    if (!data) return say(error ?? '');
    await refreshAccount();
  } finally {
    busy = false;
  }
}
/** Enlève la photo du client, après une question. */
export async function removePhoto() {
  if (!URL || !(await confirmed('Retirer votre photo ?', 'Vous pourrez en choisir une autre.', 'Retirer'))) return;
  const { data, error } = await call('DELETE', '/account/photo');
  if (!data) return say(error ?? '');
  await refreshAccount();
}

/** Le client connecté ; ses méthodes changent un texte du dessin en le sien. */
export function useAccount() {
  const [account] = useSaved<Account | null>('account', null);
  const [orders] = useSaved<PastOrder[]>('orders', []);
  const own = (drawn: string, mine: (a: Account) => string, nobody: string) => (!URL ? drawn : account ? mine(account) : nobody);
  const initials = ({ name, email }: Account) => (name || email).split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return {
    /** Le serveur est relié. */
    online: !!URL,
    signedIn: !!URL && !!account,
    photo: (URL && account?.photo) || undefined,
    orders: URL ? orders : [],
    name: (text: string) => own(text, (a) => a.name || a.email, 'Non connecté'),
    email: (text: string) => own(text, (a) => a.email, ''),
    initials: (text: string) => own(text, initials, '?'),
    count: (text: string) => own(text, () => `${orders.length} commande${orders.length > 1 ? 's' : ''}`, 'Connectez-vous pour les voir'),
    /** Le bouton qui déconnecte mène à la connexion quand personne n'est connecté. */
    exit: (text: string) => own(text, () => text, 'Se connecter'),
  };
}
