import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { mergeDesigns, whatChanged } from "../src/model/together";
import { insertElement, moveElementTo, removeElement, updateElement } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import { App } from "../src/ui/App";
import { ONLINE_MS } from "../src/ui/useOnline";
import { shopyline } from "./helpers";

const text = (id: string, content = id): Element => ({ id, type: "text", content });
const page = (id: string, ...ids: string[]): Design["screens"][number] => ({ id, name: id, device: "iphone-15", root: { id: "page", type: "column", children: ids.map((i) => text(i)) } });
const base = (): Design => ({ ...shopyline(), screens: [page("Accueil", "a", "b", "c"), page("Panier", "x")] });
const on = (d: Design, i: number, f: (root: Element) => Element): Design => ({ ...d, screens: d.screens.map((s, n) => (n === i ? { ...s, root: f(s.root) } : s)) });
const ids = (d: Design | null, i = 0) => (d!.screens[i].root as { children: Element[] }).children.map((c) => c.id);

describe("réunir deux versions", () => {
  it("garde les changements des deux côtés, jusque dans la même page", () => {
    const b = base();
    const mine = on(b, 0, (r) => insertElement(updateElement(r, "a", { content: "Bonjour" }), "page", text("moi"), 1));
    const theirs = { ...on(b, 0, (r) => insertElement(removeElement(r, "b"), "page", text("eux"), 3)), screens: [...on(b, 0, (r) => insertElement(removeElement(r, "b"), "page", text("eux"), 3)).screens, page("Merci")] };
    const d = mergeDesigns(b, mine, theirs)!;
    expect(ids(d)).toEqual(["a", "moi", "c", "eux"]);
    expect(d.screens.map((s) => s.id)).toEqual(["Accueil", "Panier", "Merci"]);
    expect(JSON.stringify(d)).toContain("Bonjour");
    expect(mergeDesigns(b, b, theirs)).toEqual(theirs);
    expect(whatChanged(b, theirs)).toBe("« Accueil », « Merci »");
    expect(whatChanged(b, { ...b, project: "Autre" })).toBe("votre projet");
  });

  it("suit l'ordre changé d'un seul côté", () => {
    const b = base();
    const mine = on(b, 0, (r) => moveElementTo(r, "c", "page", 0));
    const theirs = on(b, 0, (r) => insertElement(r, "page", text("eux"), 1));
    expect(ids(mergeDesigns(b, mine, theirs))).toEqual(["c", "a", "eux", "b"]);
    expect(ids(mergeDesigns(b, theirs, mine))).toEqual(["c", "a", "eux", "b"]);
  });

  it("ne devine pas quand le même détail a changé deux fois", () => {
    const b = base();
    const say = (t: string) => on(b, 0, (r) => updateElement(r, "a", { content: t }));
    expect(mergeDesigns(b, say("Oui"), say("Non"))).toBeNull();
    expect(mergeDesigns(b, say("Oui"), on(b, 0, (r) => removeElement(r, "a")))).toBeNull();
    expect(mergeDesigns(b, say("Oui"), say("Oui"))).toEqual(say("Oui"));
  });
});

describe("le studio ouvert", () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  /** Un petit serveur, dont la version en ligne change pendant que le studio est ouvert. */
  async function studio() {
    let stored = { project_id: "p", revision: 1, updated_at: "", document: shopyline() };
    const puts: { revision: string; body: Design }[] = [];
    const asked: string[] = [];
    const f = vi.fn(async (input: string, init: RequestInit) => {
      const url = new URL(input);
      const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
      asked.push(url.pathname + url.search);
      if (url.pathname === "/v1/me") return json({ id: "u", display_name: "Hadi", auth: "api_token" });
      if (url.pathname === "/v1/orgs") return json([{ id: "o", name: "Perso", role: "owner" }]);
      if (url.pathname.endsWith("/projects")) return json({ items: [{ id: "p", org_id: "o", name: "Essai", updated_at: "", design_revision: 1 }], next: null });
      if (url.pathname.endsWith("/photos")) return json({ items: [] });
      if (url.pathname.endsWith("/code")) return json({ code: {} });
      if (url.pathname.endsWith("/design") && init.method === "PUT") {
        stored = { ...stored, revision: stored.revision + 1, document: JSON.parse(String(init.body)) as Design };
        puts.push({ revision: (init.headers as Record<string, string>)["If-Match"], body: stored.document });
        return json(stored);
      }
      if (url.pathname.endsWith("/design")) return json(url.searchParams.get("known") === String(stored.revision) ? { ...stored, document: undefined } : stored);
      return json({ error: { code: "not_found", message: url.pathname } }, 404);
    });
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout", "Date"] });
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} fetchImpl={f as unknown as typeof fetch} />);
    fireEvent.click(screen.getByRole("button", { name: /Je ne sais pas/ }));
    fireEvent.click(screen.getByRole("button", { name: "Commencer" }));
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));
    fireEvent.change(screen.getByLabelText(/Jeton wm_/), { target: { value: "wm_" + "b".repeat(43) } });
    fireEvent.click(screen.getByRole("button", { name: "Utiliser ce jeton" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Ouvrir$/ }));
    const go = screen.queryByRole("button", { name: "Continuer" });
    if (go) fireEvent.click(go);
    await screen.findByText(/« Essai » ouvert/);
    const claude = (change: (root: Element) => Element) => {
      stored = { ...stored, revision: stored.revision + 1, document: on(stored.document, 0, change) };
    };
    const tick = (ms = ONLINE_MS) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    return { claude, tick, puts, asked, first: () => stored.document.screens[0].root.id };
  }
  const phone = () => document.querySelector(".phone")!.textContent;

  it("montre tout seul le changement de Claude, puis l'annule", async () => {
    const s = await studio();
    s.claude((r) => insertElement(r, r.id, text("claude", "Écrit par Claude"), 0));
    await s.tick();
    await screen.findByText(/Mis à jour depuis le projet en ligne : « /);
    expect(phone()).toContain("Écrit par Claude");
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(phone()).not.toContain("Écrit par Claude");
  });

  it("garde le travail non enregistré, et l'enregistre par-dessus la bonne version", async () => {
    const s = await studio();
    fireEvent.click(screen.getByRole("tab", { name: "Ajouter" }));
    fireEvent.click(screen.getByRole("button", { name: /^Légende/ }));
    s.claude((r) => insertElement(r, r.id, text("claude", "Écrit par Claude"), 0));
    await s.tick();
    await screen.findByText(/Vos changements sont gardés/);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Enregistrer" })));
    await screen.findByText(/Enregistré en ligne \(révision 3\)/);
    expect(s.puts[0].revision).toBe('"2"');
    const saved = JSON.stringify(s.puts[0].body);
    expect(saved).toContain("Écrit par Claude");
    expect(saved).toContain("caption");
  });

  it("laisse le serveur dormir quand personne ne touche au studio", async () => {
    const s = await studio();
    await s.tick(11 * 60_000);
    const n = s.asked.length;
    await s.tick(5 * 60_000);
    expect(s.asked.length).toBe(n);
    fireEvent.pointerDown(document.body);
    await s.tick();
    expect(s.asked.length).toBe(n + 1);
    expect(s.asked.at(-1)).toBe("/v1/projects/p/design?known=1");
  });
});
