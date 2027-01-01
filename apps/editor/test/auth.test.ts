import { describe, expect, it } from "vitest";
import { Auth, readAuthConfig, readReturnError } from "../src/auth/session";

describe("connexion", () => {
  it("lit les réglages Supabase et ne garde que les fournisseurs connus", () => {
    const c = readAuthConfig({ VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", VITE_SUPABASE_PROVIDERS: "github, Google,evil" });
    expect(c.providers).toEqual(["google", "github"]);
    expect(new Auth(c).supabaseEnabled).toBe(true);
    expect(new Auth(readAuthConfig({})).supabaseEnabled).toBe(false);
  });

  it("garde un jeton d'API en mémoire seulement", async () => {
    const auth = new Auth(readAuthConfig({}));
    const seen: unknown[] = [];
    auth.subscribe((s) => seen.push(s));
    expect(() => auth.useApiToken("pas-un-jeton")).toThrow();
    auth.useApiToken("  wm_" + "a".repeat(43) + " ");
    expect(await auth.accessToken()).toBe("wm_" + "a".repeat(43));
    expect(Object.keys(localStorage)).toEqual(["wordmobile.tools"]);
    expect(sessionStorage.length).toBe(0);
    await auth.signOut();
    expect(await auth.accessToken()).toBeNull();
    expect(seen).toEqual([{ kind: "token", label: "jeton d'API" }, null]);
  });

  it("demande à Supabase les fournisseurs activés, et garde les siens s'il ne répond pas", async () => {
    const env = { VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", VITE_SUPABASE_PROVIDERS: "github" };
    const real = globalThis.fetch;
    let asked: unknown[] = [];
    try {
      globalThis.fetch = async (...args) => {
        asked = args;
        return new Response(JSON.stringify({ external: { github: true, google: true, apple: false, email: true, facebook: true } }));
      };
      expect(await new Auth(readAuthConfig(env)).openProviders()).toEqual(["google", "github"]);
      expect(asked).toEqual(["https://x.supabase.co/auth/v1/settings", { headers: { apikey: "sb_publishable_x" } }]);
      globalThis.fetch = async () => new Response("", { status: 500 });
      expect(await new Auth(readAuthConfig(env)).openProviders()).toEqual(["github"]);
      globalThis.fetch = async () => Promise.reject(new TypeError("réseau"));
      expect(await new Auth(readAuthConfig(env)).openProviders()).toEqual(["github"]);
    } finally {
      globalThis.fetch = real;
    }
  });

  it("explique un retour sans connexion, sans répéter le texte de l'adresse", () => {
    expect(readReturnError("?projet=1", "#compte")).toBeNull();
    expect(readReturnError("?error=access_denied&error_description=Appelez+le+0123", "")).toBe("La connexion a été annulée. Vous pouvez réessayer.");
    expect(readReturnError("", "#error=access_denied&error_code=otp_expired")).toMatch(/plus valable/);
    expect(readReturnError("?error=server_error&error_description=Appelez", "")).toMatch(/n'a pas abouti/);
  });

  it("dit en clair pourquoi l'e-mail n'est pas parti", async () => {
    const auth = new Auth(readAuthConfig({ VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" }));
    const real = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ code: "over_email_send_rate_limit", message: "email rate limit exceeded" }), { status: 429, headers: { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" } });
    try {
      await expect(auth.signInWithEmail("lina@exemple.fr", "https://app.test/")).rejects.toThrow("trop d'e-mails");
      globalThis.fetch = async () => new Response(JSON.stringify({ code: "otp_expired", message: "Token has expired or is invalid" }), { status: 403, headers: { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" } });
      await expect(auth.confirmEmailCode("lina@exemple.fr", "000 000")).rejects.toThrow("ce code est faux");
    } finally {
      globalThis.fetch = real;
    }
  });
});
