import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { diffScreens, isSame, restoreScreen, same, tokenRefs, variantDocument, type Snapshot } from "../src/model/history";
import { insertElement, moveElement, moveElementTo, removeElement, updateElement, updateStyle } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import { App } from "../src/ui/App";
import { validateDesign } from "../src/validator";
import { shopyline, startBlank } from "./helpers";

const snap = (d: Design, i = 0): Snapshot => ({ screen: d.screens[i], tokens: d.tokens });
function withRoot(d: Design, f: (root: Element) => Element): Design {
  return { ...d, screens: d.screens.map((s, i) => (i === 0 ? { ...s, root: f(s.root) } : s)) };
}
const changes = (a: Design, b: Design) => diffScreens(snap(a), snap(b)).elements.map((c) => [c.id, c.kind, ...c.texts]);

/** Une petite colonne a, b, c, d, plus une rangée vide. */
function letters(order = ["a", "b", "c", "d"]): Design {
  const d = shopyline();
  const text = (id: string): Element => ({ id, type: "text", content: id });
  return withRoot(d, () => ({ id: "page", type: "column", children: [...order.map(text), { id: "row", type: "row", children: [] }] }));
}

describe("changements entre deux états d'un écran", () => {
  it("n'en trouve aucun entre deux copies, même si l'ordre des clés change", () => {
    const flip = (v: unknown): unknown => (Array.isArray(v) ? v.map(flip) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, flip(x)])) : v);
    const d = shopyline();
    expect(isSame(diffScreens(snap(d), snap(flip(d) as Design)))).toBe(true);
    expect(same({ a: 1 }, { b: 1 })).toBe(false);
    expect(same([1], { 0: 1 })).toBe(false);
  });

  it("décrit un champ changé, ajouté ou retiré", () => {
    const a = letters();
    const b = withRoot(a, (r) => updateStyle(updateElement(r, "a", { content: "Bonjour" }), "a", { color: "color.primary", padding: { x: "space.2" } }));
    expect(changes(a, b)).toEqual([["a", "changed", "texte : «\u00a0a\u00a0» → «\u00a0Bonjour\u00a0»", "couleur : aucun → color.primary", "marge intérieure : aucun → côtés space.2"]]);
    expect(changes(b, a)[0]).toContain("couleur : color.primary → aucun");
  });

  it("ne signale que l'élément vraiment déplacé", () => {
    const a = letters();
    expect(changes(a, withRoot(a, (r) => moveElementTo(r, "a", "page", 4)))).toEqual([["a", "moved", "changé de place dans page"]]);
    expect(changes(a, withRoot(a, (r) => moveElement(r, "c", -1)))).toHaveLength(1);
    expect(changes(a, withRoot(a, (r) => moveElementTo(r, "b", "row", 0)))).toEqual([["b", "moved", "déplacé de page vers row"]]);
  });

  it("dit une seule fois un groupe ajouté ou retiré", () => {
    const a = letters();
    const card: Element = { id: "card", type: "card", children: [{ id: "t", type: "text", content: "x" }] };
    const b = withRoot(a, (r) => removeElement(insertElement(r, "page", card, 0), "d"));
    expect(changes(a, b)).toEqual([
      ["card", "added", "ajouté dans page (avec son contenu)"],
      ["d", "removed", "retiré de page"],
    ]);
    // Un élément gardé mais rangé dans le nouveau groupe est déplacé, pas ajouté.
    const c = withRoot(b, (r) => moveElementTo(r, "a", "card", 0));
    expect(changes(a, c)).toContainEqual(["a", "moved", "déplacé de page vers card"]);
  });

  it("suit une racine renommée au lieu de tout déclarer neuf", () => {
    const a = letters();
    const b = withRoot(a, (r) => ({ ...r, id: "main" }));
    expect(changes(a, b)).toEqual([["main", "changed", "identifiant : page → main"]]);
  });

  it("signale les tokens utilisés dont la valeur a changé, pas les autres", () => {
    const a = shopyline();
    const b: Design = { ...a, tokens: { ...a.tokens, color: { ...a.tokens.color, primary: "#2563EB", inutile: "#000000" } } };
    const d = diffScreens(snap(a), snap(b));
    expect(d.elements).toEqual([]);
    expect(d.tokens.map((t) => t.token)).toEqual(["color.primary"]);
    expect(d.tokens[0].from).toContain("#FF6B00");
  });

  it("ne prend jamais un texte affiché pour un token", () => {
    const d = withRoot(letters(), (r) => updateElement(r, "a", { content: "color.absente" }));
    expect(tokenRefs(d.screens[0].root).has("color.absente")).toBe(false);
  });
});

describe("reprise d'un ancien écran", () => {
  it("garde les tokens d'aujourd'hui et ne remet que ceux qui manquent", () => {
    const old = shopyline();
    old.tokens.color.vieux = "#112233";
    old.tokens.dark = { color: { ...old.tokens.dark?.color, vieux: "#445566" } };
    old.tokens.color.jamaisCite = "#000000";
    old.tokens.space = [...old.tokens.space, 40, 48];
    const last = old.tokens.space.length - 1;
    old.screens[0] = { ...old.screens[0], root: updateStyle(old.screens[0].root, old.screens[0].root.id, { bg: "color.vieux", padding: `space.${last}` }) };

    const now = shopyline();
    now.tokens.color.primary = "#2563EB";
    now.screens[0] = { ...now.screens[0], root: { id: "vide", type: "column", children: [] } };
    const { design, added } = restoreScreen(now, 0, snap(old));

    expect(added.sort()).toEqual(["color.vieux", `space.${last}`]);
    expect(design.tokens.color).toMatchObject({ primary: "#2563EB", vieux: "#112233" });
    expect(design.tokens.color).not.toHaveProperty("jamaisCite");
    expect(design.tokens.dark?.color.vieux).toBe("#445566");
    expect(design.tokens.space).toEqual(old.tokens.space);
    expect(design.screens[0].root).toEqual(old.screens[0].root);
    expect(validateDesign(design)).toEqual({ ok: true, issues: [] });
    // Le design de départ n'est pas modifié : Annuler le retrouve intact.
    expect(now.tokens.color).not.toHaveProperty("vieux");
  });

  it("garde l'id et le nom de l'écran quand la variante vient d'un autre", () => {
    const d = shopyline();
    const from = { screen: { ...d.screens[0], id: "ailleurs", name: "Ailleurs" }, tokens: d.tokens };
    const { design } = restoreScreen(d, 0, from);
    expect(design.screens[0]).toMatchObject({ id: d.screens[0].id, name: d.screens[0].name });
  });

  it("une variante est un design valide à un seul écran", () => {
    const d = shopyline();
    const doc = variantDocument({ ...d, brief: "notes" }, 0);
    expect(doc.screens).toHaveLength(1);
    expect(doc).not.toHaveProperty("brief");
    expect(validateDesign(doc).ok).toBe(true);
  });
});

describe("onglet Historique", () => {
  function setup() {
    const current = shopyline();
    const home = current.screens[0];
    const promo = (label: string) => withRoot(shopyline(), (r) => updateElement(r, "promo-title", { content: label }));
    const old = promo("Ancienne promo");
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: current, link: { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 2 } }));
    let versions = [2, 1].map((revision) => ({ revision, author: "Hadi", created_at: "2026-12-20T10:00:00Z", label: null as string | null }));
    let variants: { id: string; screen_id: string; name: string; author: string; created_at: string; document: Design }[] = [];
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      const json = (status: number, b: unknown) => new Response(status === 204 ? null : JSON.stringify(b), { status });
      const path = url.pathname.replace("/v1/projects/p1", "");
      if (method !== "GET") calls.push(`${method} ${path}`);
      if (path === "/design/versions") return json(200, versions.filter((v) => !url.searchParams.has("named") || v.label));
      if (path === "/design/versions/1" && method === "PATCH") {
        versions = versions.map((v) => (v.revision === 1 ? { ...v, label: body.label } : v));
        return json(204, null);
      }
      if (path === "/design/versions/1") return json(200, { document: old });
      if (path === "/variants" && method === "POST") {
        variants = [{ id: "v1", screen_id: body.document.screens[0].id, name: body.name, author: "Hadi", created_at: "2026-12-21T10:00:00Z", document: body.document }, ...variants];
        return json(201, variants[0]);
      }
      if (path === "/variants") return json(200, { items: variants });
      if (path === "/variants/v1" && method === "DELETE") {
        variants = [];
        return json(204, null);
      }
      if (path === "/variants/v1") return json(200, variants[0]);
      return json(404, { error: { code: "not_found", message: "?" } });
    }) as unknown as typeof fetch;
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    return { calls, home };
  }
  const titles = () => [...document.querySelectorAll('.compare-picture [data-wm-id="promo-title"]')].map((e) => e.textContent);

  it("compare une révision, la reprend et l'annule", async () => {
    const { home } = setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Historique" }));
    fireEvent.click(await screen.findByRole("button", { name: /Révision 1/ }));
    await waitFor(() => expect(titles()).toHaveLength(2));
    expect(titles()[0]).toBe("Ancienne promo");
    const list = screen.getByRole("list", { name: "Changements" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(list.textContent).toContain("«\u00a0Ancienne promo\u00a0» → ");
    expect(document.querySelectorAll(".wm-mark-changed")).toHaveLength(2);

    // Le clavier ne supprime rien pendant qu'on regarde l'historique.
    fireEvent.click(within(list).getByRole("button", { name: "promo-title" }));
    fireEvent.keyDown(window, { key: "Delete" });
    expect(titles()).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Reprendre cet écran" }));
    expect(await screen.findByText("Aucune différence sur cet écran.")).toBeTruthy();
    expect(titles()).toEqual(["Ancienne promo", "Ancienne promo"]);
    fireEvent.click(screen.getByRole("button", { name: /Annuler/ }));
    await waitFor(() => expect(titles()[1]).not.toBe("Ancienne promo"));
    expect(home.id).toBe("home");
  });

  it("nomme une version", async () => {
    const { calls } = setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Historique" }));
    fireEvent.click(await screen.findByRole("button", { name: /Révision 1/ }));
    fireEvent.change(screen.getByLabelText("Nom de la version"), { target: { value: "Avant Noël" } });
    fireEvent.click(screen.getByRole("button", { name: "Nommer" }));
    expect(await screen.findByText("Versions nommées")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Avant Noël/ })).toBeTruthy();
    expect(calls).toEqual(["PATCH /design/versions/1"]);
  });

  it("garde une variante, puis la supprime après confirmation", async () => {
    const { calls } = setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Historique" }));
    await screen.findByRole("button", { name: /Révision 1/ });
    fireEvent.change(screen.getByLabelText("Nom de la variante"), { target: { value: "Dense" } });
    fireEvent.click(screen.getByRole("button", { name: "Garder l'écran" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Dense/ }));
    expect(await screen.findByText("Aucune différence sur cet écran.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    expect(calls).toEqual(["POST /variants"]);
    fireEvent.click(screen.getByRole("button", { name: "Supprimer la variante" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Dense/ })).toBeNull());
    expect(calls).toEqual(["POST /variants", "DELETE /variants/v1"]);
  });

  it("sans projet en ligne, explique quoi faire", async () => {
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    startBlank();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Historique" }));
    expect(screen.getByText(/gardés avec un projet en ligne/)).toBeTruthy();
    expect(document.querySelectorAll(".compare-picture")).toHaveLength(1);
  });
});
