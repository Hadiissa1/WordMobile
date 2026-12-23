import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiProposal } from "../src/api/client";
import { Auth, readAuthConfig } from "../src/auth/session";
import { addTokens, applyProposal, buildRequest } from "../src/model/ai";
import { findById } from "../src/model/tree";
import type { Element } from "../src/model/types";
import { App } from "../src/ui/App";
import { shopyline, startBlank } from "./helpers";

const cta = (): Element => ({ id: "promo-cta", type: "button", label: "Voir les offres", variant: "primary", style: { radius: "radius.pill" } }) as Element;

describe("demandes à l'IA", () => {
  it("n'envoie que les tokens et l'écran ouvert", () => {
    const d = shopyline();
    const zone = buildRequest(d, 0, "restyle", "  plus visible  ", "promo-cta");
    expect(zone.prompt).toBe("plus visible");
    expect(zone.design.screens).toHaveLength(1);
    expect(zone.design.screens[0].id).toBe(d.screens[0].id);
    expect(zone.element_id).toBe("promo-cta");
    // La racine sélectionnée = tout l'écran.
    expect(buildRequest(d, 0, "restyle", "x", d.screens[0].root.id).element_id).toBeUndefined();
    const gen = buildRequest(d, 0, "generate", "x", "promo-cta");
    expect(gen.element_id).toBeUndefined();
    expect(gen.other_screen_ids).toEqual(d.screens.slice(1).map((s) => s.id));
  });

  it("ajoute des tokens sans jamais en remplacer", () => {
    const d = shopyline();
    const t = addTokens(d.tokens, { color: { primary: "#000000", mint: "#10B981" }, radius: { pill: 999 }, dark: { color: { mint: "#34D399" } }, font: { variants: { hero: { size: 40, weight: 800 } } } });
    expect(t.color.primary).toBe(d.tokens.color.primary);
    expect(t.color.mint).toBe("#10B981");
    expect(t.radius.pill).toBe(999);
    expect(t.dark?.color.mint).toBe("#34D399");
    expect(t.font.variants.hero).toEqual({ size: 40, weight: 800 });
    expect(t.font.variants.title).toEqual(d.tokens.font.variants.title);
  });

  it("applique un restyle de zone au design actuel", () => {
    const d = shopyline();
    const p: AiProposal = { tokens: { radius: { pill: 999 } }, screen_id: d.screens[0].id, element: cta(), changes: [] };
    const r = applyProposal(d, p);
    if (!r.ok) throw new Error(r.reason);
    expect(r.select).toBe("promo-cta");
    expect(findById(r.design.screens[0].root, "promo-cta")).toEqual(cta());
    expect(r.design.tokens.radius.pill).toBe(999);
    // Les autres écrans ne bougent pas.
    expect(r.design.screens[1]).toBe(d.screens[1]);
  });

  it("refuse une proposition dont la zone a disparu", () => {
    const d = shopyline();
    const r = applyProposal(d, { tokens: {}, screen_id: d.screens[0].id, element: { ...cta(), id: "absent" } as Element, changes: [] });
    expect(r.ok).toBe(false);
    expect(applyProposal(d, { tokens: {}, screen_id: "nulle-part", element: cta(), changes: [] }).ok).toBe(false);
  });

  it("ajoute un nouvel écran avec un identifiant libre", () => {
    const d = shopyline();
    const s = { ...d.screens[0], name: "Copie" };
    const r = applyProposal(d, { tokens: {}, screen: s, changes: [] });
    if (!r.ok) throw new Error(r.reason);
    expect(r.screen).toBe(d.screens.length);
    expect(r.design.screens.at(-1)!.id).toBe(`${s.id}-2`);
  });
});

describe("panneau IA", () => {
  afterEach(() => localStorage.clear());

  it("envoie la demande, suit la file, applique puis annule la proposition", async () => {
    const d = shopyline();
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: d, link: { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 3 } }));
    const calls: { method: string; url: string; body?: unknown }[] = [];
    let polls = 0;
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      calls.push({ method, url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      if (u.endsWith("/v1/ai/usage")) return json(200, { enabled: true, model: "claude-opus-5-5", used_today: 0, daily_limit: 30, available: true });
      if (u.endsWith("/v1/projects/p1/ai/jobs")) return json(202, { id: "job1", status: "queued", used_today: 1, daily_limit: 30 });
      if (u.endsWith("/v1/ai/jobs/job1")) {
        polls++;
        if (polls === 1) return json(200, { id: "job1", status: "running", kind: "restyle", project_id: "p1" });
        return json(200, {
          id: "job1",
          status: "done",
          kind: "restyle",
          project_id: "p1",
          result: { tokens: { radius: { pill: 999 } }, screen_id: d.screens[0].id, element: cta(), changes: [{ id: "promo-cta", why: "Bouton plein, coins très ronds" }] },
          usage: { model: "claude-opus-5-5", input_tokens: 10, output_tokens: 5 },
        });
      }
      return json(404, { error: { code: "not_found", message: "?" } });
    }) as unknown as typeof fetch;
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    await screen.findByText(/Design valide/);

    // Sélection de la zone sur le canevas, puis l'onglet IA.
    fireEvent.click(document.querySelector('.phone [data-wm-id="promo-cta"]')!);
    fireEvent.click(screen.getByRole("tab", { name: /IA/ }));
    await screen.findByText(/0 \/ 30 aujourd'hui/);
    fireEvent.click(screen.getByRole("radio", { name: /Restyler la sélection/ }));
    fireEvent.change(screen.getByLabelText(/Votre demande/), { target: { value: "Plus visible" } });
    // Sans relecture : la proposition s'applique d'un coup.
    fireEvent.click(screen.getByRole("checkbox", { name: "Relire les changements un par un" }));
    fireEvent.click(screen.getByRole("button", { name: "Demander à l'IA" }));

    expect(await screen.findByText(/Bouton plein, coins très ronds/, {}, { timeout: 5000 })).toBeTruthy();
    const sent = calls.find((c) => c.method === "POST")!;
    expect(sent.body).toMatchObject({ kind: "restyle", prompt: "Plus visible", element_id: "promo-cta" });
    expect((sent.body as { design: { screens: unknown[] } }).design.screens).toHaveLength(1);
    const button = () => document.querySelector('.phone [data-wm-id="promo-cta"]') as HTMLElement;
    await waitFor(() => expect(button().textContent).toContain("Voir les offres"));
    expect(screen.getByText("Proposition appliquée.")).toBeTruthy();

    // Annuler la proposition revient au design d'avant.
    fireEvent.click(screen.getByRole("button", { name: "Annuler la proposition" }));
    await waitFor(() => expect(screen.queryByText("Proposition appliquée.")).toBeNull());
    fireEvent.click(screen.getByRole("tab", { name: "Tokens" }));
    expect(screen.queryByText("radius.pill")).toBeNull();
  });

  it("sans projet en ligne, invite à se connecter", async () => {
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    startBlank();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: /IA/ }));
    expect(screen.getByText(/L'IA travaille sur un projet en ligne/)).toBeTruthy();
  });
});
