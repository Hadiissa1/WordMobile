/**
 * Connexion de la personne. Deux façons :
 *
 * 1. **Supabase Auth** (choisi le 12 décembre 2026) : lien par e-mail, ou
 *    fournisseurs activés dans Supabase (GitHub, Google...). Le jeton
 *    obtenu est vérifié par le serveur Rust (OIDC, docs/15).
 * 2. **Jeton d'API `wm_...`** collé à la main : utile en local et tant que
 *    Supabase n'est pas branché. Gardé en mémoire seulement : il disparaît
 *    en fermant l'onglet.
 *
 * Le module Supabase n'est chargé que s'il est configuré.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type Provider = "github" | "google" | "gitlab" | "azure" | "apple";
const KNOWN_PROVIDERS: readonly Provider[] = ["github", "google", "gitlab", "azure", "apple"];

export interface SessionInfo {
  kind: "supabase" | "token";
  label: string;
}

export interface AuthConfig {
  supabaseUrl?: string;
  supabaseKey?: string;
  providers: Provider[];
}

export function readAuthConfig(env: Record<string, string | undefined> = import.meta.env): AuthConfig {
  const providers = (env.VITE_SUPABASE_PROVIDERS ?? "")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter((p): p is Provider => (KNOWN_PROVIDERS as readonly string[]).includes(p));
  const url = env.VITE_SUPABASE_URL?.trim();
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  return { supabaseUrl: url || undefined, supabaseKey: key || undefined, providers };
}

type Listener = (s: SessionInfo | null) => void;

export class Auth {
  private client: Promise<SupabaseClient> | null = null;
  private apiToken: string | null = null;
  private listeners = new Set<Listener>();
  private current: SessionInfo | null = null;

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

  /** Envoie un lien de connexion par e-mail. */
  async signInWithEmail(email: string): Promise<void> {
    const c = await this.supabase();
    const { error } = await c.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin + window.location.pathname } });
    if (error) throw new Error(error.message);
  }

  async signInWithProvider(provider: Provider): Promise<void> {
    const c = await this.supabase();
    const { error } = await c.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin + window.location.pathname } });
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
