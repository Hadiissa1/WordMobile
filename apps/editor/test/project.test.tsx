import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { adoptIntoDesign, adoptProjectTheme, componentsByElement, type ProjectProfile } from "../src/model/project";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

function demoProfile(): ProjectProfile {
  return JSON.parse(readFileSync(resolve(__dirname, "../../../examples/projects/demo-react-native.project.json"), "utf8")) as ProjectProfile;
}

describe("thème du vrai projet", () => {
  it("ne change rien quand le projet a déjà les tokens du design", () => {
    const d = shopyline();
    const r = adoptIntoDesign(d, demoProfile().theme.tokens);
    expect(r.changes).toEqual([]);
    expect(r.design).toBe(d);
  });

  it("reprend les valeurs du projet et ajoute ce qui manque, sans rien retirer", () => {
    const d = shopyline();
    const { tokens, changes } = adoptProjectTheme(d.tokens, {
      color: { primary: "#2563EB", accent: "#F59E0B" },
      space: [0, 4, 8, 12, 20],
      font: { family: "Roboto", variants: { title: { size: 28, weight: 700 } } },
      dark: { color: { accent: "#FBBF24" } },
      motion: { fast: { duration: 120, easing: "linear" } },
    });
    expect(tokens.color.primary).toBe("#2563EB");
    expect(tokens.color.accent).toBe("#F59E0B");
    expect(tokens.color.text).toBe(d.tokens.color.text);
    // space.N par position : les positions absentes du projet restent.
    expect(tokens.space).toEqual([0, 4, 8, 12, 20, 24, 32]);
    expect(tokens.font.family).toBe("Roboto");
    expect(tokens.font.variants.title).toEqual({ size: 28, weight: 700 });
    expect(tokens.font.variants.body).toEqual(d.tokens.font.variants.body);
    expect(tokens.dark?.color.accent).toBe("#FBBF24");
    expect(tokens.dark?.color.surface).toBe(d.tokens.dark?.color.surface);
    expect(tokens.motion?.fast).toEqual({ duration: 120, easing: "linear" });
    const names = changes.map((c) => c.token);
    expect(names).toEqual(expect.arrayContaining(["color.primary", "color.accent", "space.4", "font.family", "font.title", "dark.color.accent", "motion.fast"]));
    expect(changes.find((c) => c.token === "color.accent")?.from).toBeUndefined();
    expect(changes.find((c) => c.token === "color.primary")).toMatchObject({ from: "#FF6B00", to: "#2563EB" });
  });

  it("regroupe les composants par élément du format", () => {
    const m = componentsByElement(demoProfile());
    expect(m.get("card")?.map((c) => c.name)).toEqual(["ProductCard", "PromoCard"]);
    expect(m.get("tabbar")?.[0].file).toBe("src/components/TabBar.tsx");
  });
});

describe("panneau Projet", () => {
  afterEach(() => localStorage.clear());

  function setup(profile: ProjectProfile | null) {
    const d = shopyline();
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: d, link: { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 3 } }));
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      if (String(url).endsWith("/v1/projects/p1/project-profile")) {
        return profile
          ? json(200, { project_id: "p1", revision: 2, target: profile.target, target_supported: true, updated_by: null, updated_at: "2026-12-14T06:00:00Z", profile })
          : json(404, { error: { code: "no_project_profile", message: "ce projet n'a pas encore de profil" } });
      }
      return json(404, { error: { code: "not_found", message: "?" } });
    }) as unknown as typeof fetch;
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    return fetchImpl;
  }

  it("montre le profil reçu, reprend le thème puis l'annule", async () => {
    const p = demoProfile();
    p.theme.tokens = { ...p.theme.tokens, color: { ...p.theme.tokens!.color!, primary: "#2563EB" } };
    setup(p);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Projet" }));
    expect(await screen.findByText("WordMobile demo RN")).toBeTruthy();
    expect(screen.getByText("ProductCard")).toBeTruthy();
    expect(screen.getByText(/change 1 token du design/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reprendre le thème du projet" }));
    expect(await screen.findByText(/Thème repris \(1 changement\)/)).toBeTruthy();
    const promo = () => document.querySelector('.phone [data-wm-id="promo"]') as HTMLElement;
    await waitFor(() => expect(promo().style.background || promo().style.backgroundColor).toMatch(/37, 99, 235|2563eb/i));
    expect(screen.getByText("Le design utilise déjà le thème du projet.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(promo().style.background || promo().style.backgroundColor).toMatch(/255, 107, 0|ff6b00/i));
  });

  it("explique comment envoyer le profil quand il n'y en a pas", async () => {
    setup(null);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Projet" }));
    expect(await screen.findByText(/Aucun profil reçu/)).toBeTruthy();
    expect(screen.getByText("push_project_profile")).toBeTruthy();
  });
});
