/**
 * Connexion de la personne. Deux façons :
 *
 * 1. **Supabase Auth** (choisi le 12 décembre 2026) : e-mail (lien ou code),
 *    ou fournisseurs activés dans Supabase (Google, Apple, GitHub...). Le jeton
 *    obtenu est vérifié par le serveur Rust (OIDC, docs/15).
 * 2. **Jeton d'API `wm_...`** collé à la main : utile en local et tant que
 *    Supabase n'est pas branché. Gardé en mémoire seulement : il disparaît
 *    en fermant l'onglet.
 *
 * Le module Supabase n'est chargé que s'il est configuré.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type Provider = "github" | "google" | "gitlab" | "azure" | "apple";
/** Refus fréquents de l'envoi d'e-mail, en clair (codes de Supabase Auth). */
const EMAIL_ERRORS: Record<string, string> = {
  over_email_send_rate_limit: "trop d'e-mails envoyés en une heure. Attendez un peu, ou connectez-vous autrement.",
  over_request_rate_limit: "trop d'essais. Attendez quelques minutes.",
  email_address_not_authorized: "l'envoi d'e-mails n'est pas encore ouvert à cette adresse. Connectez-vous autrement.",
  otp_expired: "ce code est faux ou n'est plus valable. Vérifiez-le, ou demandez-en un autre.",
};
const explainEmail = (error: { code?: string; message: string }) => (error.code && EMAIL_ERRORS[error.code]) || error.message;

/** Dans l'ordre où les boutons sont montrés. */
const KNOWN_PROVIDERS: readonly Provider[] = ["google", "apple", "github", "gitlab", "azure"];

/**
 * Le refus écrit dans l'adresse au retour d'un fournisseur. Lu au chargement,
 * avant que Supabase ne nettoie l'adresse.
 */
export function readReturnError(search: string, hash: string): string | null {
  const from = [search, hash.replace(/^#/, "")].map((part) => new URLSearchParams(part));
  const read = (name: string) => from.map((p) => p.get(name)).find(Boolean) ?? null;
  const error = read("error");
  if (!error) return null;
  if (read("error_code") === "otp_expired") return "Ce lien n'est plus valable ou a déjà servi. Demandez-en un autre.";
  // Jamais le texte reçu : n'importe qui peut l'écrire dans un lien.
  return error === "access_denied" ? "La connexion a été annulée. Vous pouvez réessayer." : "La connexion n'a pas abouti. Réessayez, ou choisissez une autre façon.";
}
const returnError = typeof window === "undefined" ? null : readReturnError(window.location.search, window.location.hash);

export interface SessionInfo {
  kind: "supabase" | "token";
  label: string;
}

export interface AuthConfig {
  supabaseUrl?: string;
  supabaseKey?: string;
  /** Boutons montrés si Supabase ne dit pas lesquels sont activés. */
  providers: Provider[];
  /** L'e-mail envoyé contient un code à taper (modèle d'e-mail de Supabase). */
  emailCode: boolean;
}

export function readAuthConfig(env: Record<string, string | undefined> = import.meta.env): AuthConfig {
  const asked = (env.VITE_SUPABASE_PROVIDERS ?? "").split(",").map((p) => p.trim().toLowerCase());
  const providers = KNOWN_PROVIDERS.filter((p) => asked.includes(p));
  const url = env.VITE_SUPABASE_URL?.trim();
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  return { supabaseUrl: url || undefined, supabaseKey: key || undefined, providers, emailCode: env.VITE_SUPABASE_EMAIL?.trim().toLowerCase() === "code" };
}

type Listener = (s: SessionInfo | null) => void;

/** Demande d'accès d'une application (OAuth), par exemple Claude Code. */
export type OAuthRequest =
  | { kind: "consent"; id: string; clientName: string; clientUri: string; redirectUri: string; scopes: string[]; email: string }
  /** Déjà acceptée : renvoyer tout de suite vers l'application. */
  | { kind: "redirect"; url: string };

export interface OAuthGrant {
  clientId: string;
  name: string;
  scopes: string[];
  grantedAt: string;
}

export class Auth {
  private client: Promise<SupabaseClient> | null = null;
  private apiToken: string | null = null;
  private listeners = new Set<Listener>();
  private current: SessionInfo | null = null;

  /** Pourquoi la connexion qu'on vient d'essayer n'a pas abouti. */
  readonly returnError: string | null = returnError;
  private opened: Promise<Provider[]> | null = null;

  constructor(readonly config: AuthConfig) {}

  get supabaseEnabled(): boolean {
    return Boolean(this.config.supabaseUrl && this.config.supabaseKey);
  }

  private supabase(): Promise<SupabaseClient> {
    if (!this.supabaseEnabled) return Promise.reject(new Error("Supabase n'est pas configuré"));
    this.client ??= import("@supabase/supabase-js").then(({ createClient }) => {
      const c = createClient(this.config.supabaseUrl!, this.config.supabaseKey!, {
        // PKCE : le lien reçu par e-mail ne marche que dans ce navigateur.
        auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
      c.auth.onAuthStateChange((_event, session) => {
        if (this.apiToken) return;
        this.set(session ? { kind: "supabase", label: session.user.email ?? "compte Supabase" } : null);
      });
      return c;
    });
    return this.client;
  }

  /** Reprend une session Supabase existante (au chargement de la page). */
  async restore(): Promise<SessionInfo | null> {
    if (!this.supabaseEnabled) return null;
    const c = await this.supabase();
    const { data } = await c.auth.getSession();
    if (data.session && !this.apiToken) this.set({ kind: "supabase", label: data.session.user.email ?? "compte Supabase" });
    return this.current;
  }

  subscribe(f: Listener): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }

  get session(): SessionInfo | null {
    return this.current;
  }

  private set(s: SessionInfo | null) {
    this.current = s;
    this.listeners.forEach((f) => f(s));
  }

  /**
   * Les fournisseurs activés dans Supabase : un bouton apparaît dès qu'on en
   * active un, sans republier l'éditeur, et aucun bouton ne mène à une erreur.
   */
  openProviders(): Promise<Provider[]> {
    this.opened ??= fetch(`${this.config.supabaseUrl}/auth/v1/settings`, { headers: { apikey: this.config.supabaseKey ?? "" } })
      .then(async (r) => {
        const external = r.ok ? ((await r.json()) as { external?: Record<string, unknown> }).external : null;
        return external ? KNOWN_PROVIDERS.filter((p) => external[p] === true) : this.config.providers;
      })
      .catch(() => this.config.providers);
    return this.opened;
  }

  /**
   * Envoie un lien de connexion (ou un code) par e-mail. `returnTo` : page où revenir
   * (par défaut l'éditeur, sans paramètres).
   */
  async signInWithEmail(email: string, returnTo = window.location.origin + window.location.pathname): Promise<void> {
    const c = await this.supabase();
    const { error } = await c.auth.signInWithOtp({ email, options: { emailRedirectTo: returnTo } });
    if (error) throw new Error(explainEmail(error));
  }

  /** Le code reçu par e-mail : il marche même si l'e-mail est lu sur un autre appareil. */
  async confirmEmailCode(email: string, code: string): Promise<void> {
    const c = await this.supabase();
    const { error } = await c.auth.verifyOtp({ email, token: code.replace(/\s/g, ""), type: "email" });
    if (error) throw new Error(explainEmail(error));
  }

  async signInWithProvider(provider: Provider, returnTo = window.location.origin + window.location.pathname): Promise<void> {
    const c = await this.supabase();
    const { error } = await c.auth.signInWithOAuth({ provider, options: { redirectTo: returnTo } });
    if (error) throw new Error(error.message);
  }

  /** Détails d'une demande d'accès OAuth (page de consentement). */
  async oauthRequest(authorizationId: string): Promise<OAuthRequest> {
    const c = await this.supabase();
    const { data, error } = await c.auth.oauth.getAuthorizationDetails(authorizationId);
    if (error || !data) throw new Error(error?.message ?? "demande introuvable");
    if ("authorization_id" in data) {
      return {
        kind: "consent",
        id: data.authorization_id,
        clientName: data.client.name,
        clientUri: data.client.uri,
        redirectUri: data.redirect_uri,
        scopes: data.scope.split(" ").filter(Boolean),
        email: data.user.email,
      };
    }
    return { kind: "redirect", url: data.redirect_url };
  }

  /** Accepte ou refuse une demande d'accès. Renvoie l'adresse où retourner. */
  async oauthDecide(authorizationId: string, approve: boolean): Promise<string> {
    const c = await this.supabase();
    const opts = { skipBrowserRedirect: true };
    const { data, error } = approve
      ? await c.auth.oauth.approveAuthorization(authorizationId, opts)
      : await c.auth.oauth.denyAuthorization(authorizationId, opts);
    if (error || !data) throw new Error(error?.message ?? "réponse vide");
    return data.redirect_url;
  }

  /** Applications à qui la personne a donné accès. */
  async oauthGrants(): Promise<OAuthGrant[]> {
    const c = await this.supabase();
    const { data, error } = await c.auth.oauth.listGrants();
    if (error) throw new Error(error.message);
    return (data ?? []).map((g) => ({ clientId: g.client.id, name: g.client.name, scopes: g.scopes, grantedAt: g.granted_at }));
  }

  /** Retire l'accès d'une application (ses jetons cessent de marcher). */
  async oauthRevoke(clientId: string): Promise<void> {
    const c = await this.supabase();
    const { error } = await c.auth.oauth.revokeGrant({ clientId });
    if (error) throw new Error(error.message);
  }

  /** Utilise un jeton d'API WordMobile (`wm_...`), gardé en mémoire seulement. */
  useApiToken(token: string): void {
    const t = token.trim();
    if (!/^wm_[A-Za-z0-9_-]{16,200}$/.test(t)) throw new Error("Jeton attendu : wm_ suivi de lettres et chiffres.");
    this.apiToken = t;
    this.set({ kind: "token", label: "jeton d'API" });
  }

  /** Jeton à envoyer à l'API, toujours frais (Supabase le renouvelle seul). */
  async accessToken(): Promise<string | null> {
    if (this.apiToken) return this.apiToken;
    if (!this.supabaseEnabled || !this.current) return null;
    const c = await this.supabase();
    const { data } = await c.auth.getSession();
    return data.session?.access_token ?? null;
  }

  async signOut(): Promise<void> {
    if (this.apiToken) {
      this.apiToken = null;
      this.set(null);
      return;
    }
    if (this.supabaseEnabled) {
      const c = await this.supabase();
      await c.auth.signOut();
    }
    this.set(null);
  }
}
