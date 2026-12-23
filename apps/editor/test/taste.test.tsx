import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import shared from "../../../conformance/style-traits.json";
import type { AiProposal, StyleMemory } from "../src/api/client";
import { Auth, readAuthConfig } from "../src/auth/session";
import { reviewItems, startReview, type Unit } from "../src/model/review";
import { lessonsOf } from "../src/model/taste";
import type { Design, Element, Tokens } from "../src/model/types";
import { uuid } from "../src/model/uuid";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

const tokens = {
  color: { primary: "#6D28D9", paper: "#FFFFFF", ink: "#111827", glass: "#FFFFFF20" },
  space: [0, 4, 8, 16, 32],
  radius: { md: 12, pill: 999 },
  font: { family: "Inter", variants: { body: { size: 15, weight: 400 }, h1: { size: 34, weight: 700 }, h2: { size: 22, weight: 600 } } },
  motion: { soft: { duration: 200, easing: "ease-out" } },
} as unknown as Tokens;
const design = (...children: object[]) =>
  ({ version: "0.2", project: "T", tokens, screens: [{ id: "s", name: "S", device: "iphone-15", root: { id: "root", type: "column", children } }] }) as unknown as Design;

function learned(before: object[], after: object[], more: AiProposal["tokens"] = {}, accept = true, only?: (u: Unit) => boolean): string[] {
  const d = design(...before);
  const r = startReview(d, { tokens: more, screen_id: "s", element: design(...after).screens[0].root, changes: [] });
  if (!r.ok || !r.review) throw new Error("rien à relire");
  const units = reviewItems(r.review, d.screens[0].root).flatMap((i) => i.units.map((u) => u.unit));
  const lessons = lessonsOf(r.review, d.screens[0].root, d.tokens, only ? units.filter(only) : units, accept);
  for (const l of lessons) {
    expect(shared.families).toContain(l.family);
    expect(shared.traits).toContain(l.trait);
    expect(l.accepted).toBe(accept);
  }
  return lessons.map((l) => `${l.family} ${l.trait}`).sort();
}
const cta = (style: object = {}, more: object = {}) => ({ id: "cta", type: "button", label: "Payer", style, ...more });

describe("ce qu'une décision apprend", () => {
  it("retient la valeur d'arrivée, traduite en trait", () => {
    expect(learned([cta({ radius: "radius.md" })], [cta({ radius: "radius.pill" })])).toEqual(["button radius-pill"]);
    // Un token proposé avec le changement compte aussi.
    expect(learned([cta()], [cta({ radius: "radius.new" })], { radius: { new: 0 } })).toEqual(["button radius-square"]);
    expect(learned([cta({ shadow: "md", borderWidth: 2 })], [cta({ borderWidth: 1 })])).toEqual(["button border-thin", "button shadow-none"]);
    expect(learned([cta({ bg: "color.paper" })], [cta({ bg: "color.primary" })])).toEqual(["button fill-vivid"]);
    expect(learned([cta()], [cta({ padding: { x: "space.4", y: "space.3" } }, { variant: "ghost" })])).toEqual(["button padding-airy", "button variant-ghost"]);
    expect(learned([cta()], [cta({}, { motion: { enter: { effect: "fadeUp", timing: "motion.soft" }, press: { effect: "pressScale", timing: "motion.soft" } } })])).toEqual(["button enter-fadeUp", "button press-scale"]);
  });

  it("ne retient rien d'un texte, d'un déplacement, ou d'un changement dans le même palier", () => {
    expect(learned([cta({ radius: 8 })], [cta({ radius: 10 }, { label: "Régler" })])).toEqual([]);
    expect(learned([cta({ bg: "color.paper" })], [cta({ bg: "color.glass" })])).toEqual([]);
    const t = { id: "t", type: "text", content: "A" };
    expect(learned([t, cta()], [cta(), t])).toEqual([]);
    // Un texte courant garde sa taille selon son rôle ; un titre a un style.
    expect(learned([{ ...t, variant: "font.h1" }], [{ ...t, variant: "font.body" }])).toEqual([]);
    expect(learned([{ ...t, variant: "font.h1" }], [{ ...t, variant: "font.h2" }])).toEqual(["title size-medium", "title weight-semibold"]);
  });

  it("un seul point, plusieurs éléments, un ajout", () => {
    const both = { radius: "radius.pill", shadow: "sm" };
    expect(learned([cta()], [cta(both)], {}, false, (u) => u.on === "field" && u.field === "style.radius")).toEqual(["button radius-pill"]);
    expect(learned([cta(), { ...cta(), id: "b" }], [cta(both), { ...cta(both), id: "b" }])).toEqual(["button radius-pill", "button shadow-light"]);
    const list = { id: "l", type: "list", children: [] as Element[] };
    expect(learned([list], [{ ...list, gap: 24, align: "center" }, { id: "i", type: "image", alt: "Vitrine" }])).toEqual(["screen add-image", "zone align-center", "zone gap-airy"]);
  });

  it("fabrique des UUID v4", () => {
    expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuid()).not.toBe(uuid());
  });
});

describe("« Votre style »", () => {
  afterEach(() => localStorage.clear());
  const PILL = { family: "button", trait: "radius-pill", likes: true, accepted: 2, refused: 0, text: "Boutons : coins en pilule" };

  function open(fail = false) {
    const d = shopyline();
    const root = structuredClone(d.screens[0].root);
    const find = (e: Element): Element | undefined => (e.id === "promo-cta" ? e : "children" in e ? e.children.map(find).find(Boolean) : undefined);
    find(root)!.style = { ...find(root)!.style, radius: "radius.ai" };
    const r = startReview(d, { tokens: { radius: { ai: 999 } }, screen_id: d.screens[0].id, element: root, changes: [] });
    if (!r.ok || !r.review) throw new Error("rien à relire");
    // Un brouillon d'avant l'étape 15 : la relecture n'a pas d'identifiant.
    const { id: _, ...old } = r.review;
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: d, link: { orgId: "o", projectId: "p1", projectName: "S", revision: 1 }, reviews: [old] }));
    const calls: { method: string; path: string; body?: unknown }[] = [];
    let memory: StyleMemory = { preferences: [], reviews: 1 };
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      if (path === "/v1/ai/usage") return json(200, { enabled: true, model: "m", used_today: 0, daily_limit: 30, available: true });
      if (path.endsWith("/ai/jobs") || path.startsWith("/v1/me/style")) {
        const method = init?.method ?? "GET";
        calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (path.endsWith("/ai/jobs")) return json(429, { error: { code: "ai_busy", message: "?" } });
        if (fail) return json(503, { error: { code: "unavailable", message: "?" } });
        if (method === "PUT") memory = { preferences: [PILL], reviews: 2 };
        if (method === "DELETE") memory = { preferences: [], reviews: 1 };
        return json(200, memory);
      }
      return json(404, { error: { code: "not_found", message: "?" } });
    }) as unknown as typeof fetch;
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    return calls;
  }
  const tab = (name: RegExp) => fireEvent.click(screen.getByRole("tab", { name }));
  const panel = () => within(document.querySelector<HTMLElement>(".review-panel")!);

  it("apprend d'un clic, l'oublie avec Ctrl+Z, le réapprend en rétablissant", async () => {
    const calls = open();
    await screen.findByText(/Design valide/);
    tab(/^Relire \(1\)$/);
    await panel().findByText("rien de retenu");
    fireEvent.click(screen.getByRole("button", { name: "Accepter : promo-cta" }));
    await panel().findByText("1 goût retenu");
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.body).toEqual({ review_id: expect.stringMatching(/^[0-9a-f-]{36}$/), lessons: [{ family: "button", trait: "radius-pill", accepted: true }] });
    expect(panel().getByRole("list", { name: "Vous aimez" }).textContent).toContain("Boutons : coins en pilule · 2 fois sur 2");

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await panel().findByText("rien de retenu");
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: put.path });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true });
    await panel().findByText("1 goût retenu");
    expect(calls.at(-1)).toEqual(put);

    // Un autre changement annulé ne touche pas à la mémoire.
    const n = calls.length;
    fireEvent.change(screen.getByLabelText("Nom du design"), { target: { value: "Autre" } });
    fireEvent.click(screen.getByRole("button", { name: /^Annuler/ }));
    fireEvent.click(panel().getByRole("button", { name: "Oublier : Boutons : coins en pilule" }));
    await panel().findByText("rien de retenu");
    expect(calls.slice(n)).toMatchObject([{ method: "DELETE", path: "/v1/me/style/preferences/button/radius-pill" }]);
  });

  it("coupée, n'apprend rien et le dit au serveur", async () => {
    const calls = open();
    await screen.findByText(/Design valide/);
    tab(/^Relire/);
    fireEvent.click(await panel().findByRole("checkbox", { name: /Apprendre de mes choix/ }));
    fireEvent.click(screen.getByRole("button", { name: "Refuser : promo-cta" }));
    tab(/IA/);
    fireEvent.change(await screen.findByLabelText(/Votre demande/), { target: { value: "Plus rond" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Demander à l'IA" })));
    await waitFor(() => expect(calls.at(-1)?.path).toMatch(/ai\/jobs$/));
    expect(calls.at(-1)!.body).toMatchObject({ style_memory: false });
    expect(calls.filter((c) => c.method === "PUT")).toEqual([]);
    expect(localStorage.getItem("wordmobile.style.memory")).toBe("0");
  });

  it("une panne de la mémoire ne gêne pas la relecture", async () => {
    const calls = open(true);
    await screen.findByText(/Design valide/);
    tab(/^Relire/);
    fireEvent.click(screen.getByRole("button", { name: "Tout accepter" }));
    await screen.findByText("Aucun changement à relire sur cet écran.");
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    expect(screen.queryByText("Votre style")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
