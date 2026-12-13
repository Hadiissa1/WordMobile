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
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    await auth.signOut();
    expect(await auth.accessToken()).toBeNull();
    expect(seen).toEqual([{ kind: "token", label: "jeton d'API" }, null]);
  });
});
