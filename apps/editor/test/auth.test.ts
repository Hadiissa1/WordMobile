import { describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";

describe("connexion", () => {
  it("lit les réglages Supabase et ne garde que les fournisseurs connus", () => {
    const c = readAuthConfig({ VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", VITE_SUPABASE_PROVIDERS: "github, Google,evil" });
    expect(c.providers).toEqual(["github", "google"]);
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

  it("dit en clair pourquoi l'e-mail n'est pas parti", async () => {
    const auth = new Auth(readAuthConfig({ VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" }));
    const real = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ code: "over_email_send_rate_limit", message: "email rate limit exceeded" }), { status: 429, headers: { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" } });
    try {
      await expect(auth.signInWithEmail("lina@exemple.fr", "https://app.test/")).rejects.toThrow("trop d'e-mails");
    } finally {
      globalThis.fetch = real;
    }
  });
});
