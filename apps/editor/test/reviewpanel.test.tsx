import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiProposal } from "../src/api/client";
import { Auth, readAuthConfig } from "../src/auth/session";
import { startReview } from "../src/model/review";
import { findById, removeElement, updateElement } from "../src/model/tree";
import type { Design } from "../src/model/types";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

const DRAFT = "wordmobile.draft.v1";
const link = { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 3 };

/** Un titre changé, un bouton retiré. */
function proposal(d: Design): AiProposal {
  const root = updateElement(removeElement(d.screens[0].root, "promo-cta"), "promo-title", { content: "Nouvelle promo" });
  return { tokens: {}, screen_id: d.screens[0].id, element: root, changes: [{ id: "promo-title", why: "Plus court" }] };
}
function open(d: Design, withReview = true) {
  const r = startReview(d, proposal(d));
  if (!r.ok || !r.review) throw new Error("pas de relecture");
  localStorage.setItem(DRAFT, JSON.stringify({ design: d, link: null, ...(withReview ? { reviews: [r.review] } : {}) }));
  render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
}
const el = (id: string) => document.querySelector(`.phone [data-wm-id="${id}"]`);
const tab = (name: RegExp) => fireEvent.click(screen.getByRole("tab", { name }));

describe("onglet Relire", () => {
  afterEach(() => localStorage.clear());

  it("affiche les marques, accepte l'un, refuse l'autre, et annule", async () => {
    const d = shopyline();
    const old = (findById(d.screens[0].root, "promo-title") as { content: string }).content;
    open(d);
    await screen.findByText(/Design valide/);
    // Tant que rien n'est accepté, le canevas montre le design tel quel.
    expect(el("promo-title")!.textContent).toBe(old);
    tab(/^Relire \(2\)$/);
    expect(el("promo-title")!.textContent).toBe("Nouvelle promo");
    expect(el("promo-title~")!.className).toContain("wm-mark-removed");
    expect(el("promo-cta")!.className).toContain("wm-mark-removed");
    expect(screen.getByText("Plus court")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tout accepté" }));
    expect(el("promo-cta")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Avant" }));
    expect(el("promo-title")!.textContent).toBe(old);
    fireEvent.click(screen.getByRole("button", { name: "Avec les marques" }));

    fireEvent.click(screen.getByRole("button", { name: "Accepter : promo-title" }));
    tab(/^Relire \(1\)$/);
    fireEvent.click(screen.getByRole("button", { name: "Refuser : promo-cta" }));
    expect(screen.getByText("Aucun changement à relire sur cet écran.")).toBeTruthy();
    expect(el("promo-title")!.textContent).toBe("Nouvelle promo");
    expect(el("promo-cta")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Annuler/ }));
    tab(/^Relire \(1\)$/);
    fireEvent.click(screen.getByRole("button", { name: /Annuler/ }));
    tab(/^Relire \(2\)$/);
  });

  it("un clic sur l'ancien texte désigne le changement ; Suppr n'efface rien", async () => {
    open(shopyline());
    await screen.findByText(/Design valide/);
    tab(/^Relire/);
    fireEvent.click(el("promo-title~")!);
    const picked = within(screen.getByRole("list", { name: "Changements à relire" })).getAllByRole("listitem").filter((li) => li.getAttribute("aria-current"));
    expect(picked).toHaveLength(1);
    expect(picked[0].textContent).toContain("promo-title");
    fireEvent.keyDown(window, { key: "Delete" });
    expect(screen.getByRole("tab", { name: "Relire (2)" })).toBeTruthy();
  });

  it("garde la relecture dans le brouillon, hors du design", async () => {
    const d = shopyline();
    open(d);
    await screen.findByText(/Design valide/);
    tab(/^Relire/);
    fireEvent.click(screen.getByRole("button", { name: "Accepter : promo-title" }));
    await waitFor(() => {
      const draft = JSON.parse(localStorage.getItem(DRAFT)!);
      expect(draft.reviews).toHaveLength(1);
      expect(draft.design.reviews).toBeUndefined();
      expect(findById(draft.design.screens[0].root, "promo-cta")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "Tout refuser" }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT)!).reviews).toBeUndefined());
  });

  it("ignore une relecture illisible sans perdre le design", async () => {
    const d = shopyline();
    localStorage.setItem(DRAFT, JSON.stringify({ design: d, link: null, reviews: [null, { screenId: d.screens[0].id }, { screenId: "absent" }] }));
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
    expect(el("promo-title")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Relire" })).toBeTruthy();
  });

  it("une proposition de l'IA s'ouvre dans la relecture et bloque la suivante", async () => {
    const d = shopyline();
    localStorage.setItem(DRAFT, JSON.stringify({ design: d, link }));
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      const u = String(url);
      if (u.endsWith("/v1/ai/usage")) return json(200, { enabled: true, model: "m", used_today: 0, daily_limit: 30, available: true });
      if (u.endsWith("/ai/jobs")) return json(202, { id: "job1", status: "queued", used_today: 1, daily_limit: 30 });
      if (u.endsWith("/v1/ai/jobs/job1")) return json(200, { id: "job1", status: "done", kind: "restyle", project_id: "p1", result: proposal(d) });
      return json(404, { error: { code: "not_found", message: "?" } });
    }) as unknown as typeof fetch;
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    await screen.findByText(/Design valide/);
    tab(/IA/);
    await screen.findByText(/0 \/ 30/);
    fireEvent.change(screen.getByLabelText(/Votre demande/), { target: { value: "Plus court" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Demander à l'IA" })));

    await screen.findByText(/2 changements à relire/, {}, { timeout: 5000 });
    expect(screen.getByRole("tab", { name: "Relire (2)" }).getAttribute("aria-selected")).toBe("true");
    tab(/IA/);
    const send = () => screen.getByRole("button", { name: "Demander à l'IA" }) as HTMLButtonElement;
    expect(send().disabled).toBe(true);
    tab(/^Relire/);
    fireEvent.click(screen.getByRole("button", { name: "Tout accepter" }));
    expect(el("promo-cta")).toBeNull();
    tab(/IA/);
    expect(send().disabled).toBe(false);
    expect(screen.getByText("Relecture terminée.")).toBeTruthy();
  });
});
