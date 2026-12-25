import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

// jsdom ne lit pas d'image : le texte du fichier dit quel écran peindre.
vi.mock("../src/compare/raster", async (original) => ({
  ...(await original<typeof import("../src/compare/raster")>()),
  decodeImage: async (blob: Blob) => {
    const [width, height] = [393, 852];
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    if ((await blob.text()) === "changed") for (let y = 100; y < 130; y++) data.fill(0, (y * width + 40) * 4, (y * width + 90) * 4);
    return { width, height, data };
  },
}));

const FIRST = "2026-12-24T09:00:00Z";
const LATER = "2026-12-24T10:00:00Z";
const capture = (at: string) => ({ screen_id: "home", theme: "light", width: 393, height: 852, size_bytes: 3, design_revision: 3, uploaded_at: at });
const contract = (over = {}) => ({ screen_id: "home", theme: "light", file: "home.light.png", sha256: "ab", width: 393, height: 852, ignore: [], capture_at: FIRST, validated_at: FIRST, design_changed: false, ...over });

function setup({ items = [] as unknown[], captures = [] as unknown[], current = "changed", signedIn = true }) {
  const db = { items, captures };
  localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: signedIn ? { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 3 } : null }));
  const sent: { method: string; body: unknown }[] = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url).replace("http://api.test/v1/projects/p1", "");
    if (path === "/captures") return new Response(JSON.stringify({ items: db.captures }));
    if (path === "/contract") return new Response(JSON.stringify({ items: db.items }));
    if (path === "/captures/home/light") return new Response(current);
    if (path === "/contract/home/light") {
      if (init?.method === "GET") return new Response("reference");
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      sent.push({ method: init!.method!, body });
      if (init?.method === "PUT") db.items = [contract({ capture_at: body.capture_at, sha256: "cd" })];
      if (init?.method === "PATCH") db.items = [contract({ ignore: body.ignore })];
      if (init?.method === "DELETE") db.items = [];
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ error: { code: "not_found", message: "?" } }), { status: 404 });
  });
  const auth = new Auth(readAuthConfig({}));
  if (signedIn) auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
  render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl as unknown as typeof fetch} />);
  return { sent, fetchImpl };
}
const open = async () => {
  await screen.findByText(/Design valide/);
  fireEvent.click(screen.getByRole("tab", { name: "Contrat" }));
};
const button = (name: string) => screen.getByRole("button", { name });

describe("outil Contrat", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("wordmobile.tools", "all");
  });

  it("demande un projet en ligne, puis une capture", async () => {
    const { fetchImpl } = setup({ signedIn: false });
    await open();
    expect(screen.getByText(/Il faut un projet en ligne/)).toBeTruthy();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("valide la capture regardée, sans confirmation la première fois", async () => {
    const { sent } = setup({ captures: [capture(FIRST)] });
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Valider cet écran" }));
    expect(await screen.findByText("Contrat respecté.")).toBeTruthy();
    expect(sent).toEqual([{ method: "PUT", body: { capture_at: FIRST } }]);
    expect(screen.getByText("Écrans validés (1)")).toBeTruthy();
  });

  it("montre ce qui a changé, et laisse ignorer la zone", async () => {
    const { sent } = setup({ items: [contract({ design_changed: true })], captures: [capture(LATER)] });
    await open();
    expect(await screen.findByText("Cet écran a changé.")).toBeTruthy();
    expect(screen.getByText(/design enregistré de cet écran a changé/)).toBeTruthy();
    expect(screen.getByText("design changé, nouvelle capture")).toBeTruthy();
    // Encadré sur les deux images.
    expect(screen.getAllByRole("button", { name: "Changement 1" })).toHaveLength(3);
    const zones = within(screen.getByRole("list", { name: "Zones qui ont changé" }));
    expect(zones.getByText("64 × 48 pt, à 96 pt du haut et 32 pt du bord gauche")).toBeTruthy();
    // Sans presse-papiers, la demande s'affiche.
    fireEvent.click(button("Copier la demande de réparation"));
    const text = ((await screen.findByRole("textbox", { name: "Copier la demande de réparation" })) as HTMLTextAreaElement).value;
    expect(text).toContain("screen_id home, thème clair, project_id p1");
    expect(text).toContain("sans toucher à la référence");

    fireEvent.click(button("Toujours ignorer cette zone"));
    expect(await screen.findByText("Contrat respecté.")).toBeTruthy();
    expect(sent).toEqual([{ method: "PATCH", body: { ignore: [{ x: 32, y: 96, w: 64, h: 48 }] } }]);
    fireEvent.click(button("Comparer de nouveau"));
    expect(await screen.findByText("Cet écran a changé.")).toBeTruthy();
  });

  it("garde la demande quand on clique dès que le bouton apparaît", async () => {
    setup({ items: [contract()], captures: [capture(LATER)] });
    await open();
    const name = "Copier la demande de réparation";
    // Le clic part juste après l'affichage, avant que React ait lancé les effets du bouton.
    const clicked = new Promise<void>((done) => {
      const seen = new MutationObserver(() => {
        const target = [...document.querySelectorAll("button")].find((b) => b.textContent === name);
        if (!target) return;
        seen.disconnect();
        target.click();
        done();
      });
      seen.observe(document.body, { childList: true, subtree: true });
    });
    expect(await screen.findByRole("textbox", { name })).toBeTruthy();
    await clicked;
  });

  it("une capture identique respecte le contrat", async () => {
    setup({ items: [contract()], captures: [capture(LATER)], current: "reference" });
    await open();
    expect(await screen.findByText(/dernière capture est identique à la référence/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Valider ce nouveau rendu" })).toBeNull();
  });

  it("demande avant de remplacer ou de retirer une référence", async () => {
    const { sent } = setup({ items: [contract()], captures: [capture(LATER)] });
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Valider ce nouveau rendu" }));
    expect(sent).toEqual([]);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Valider ce nouveau rendu" }));
    await waitFor(() => expect(sent).toEqual([{ method: "PUT", body: { capture_at: LATER } }]));
    await screen.findByText("Contrat respecté.");
    fireEvent.click(button("Retirer"));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Retirer la validation" }));
    await waitFor(() => expect(sent[1]?.method).toBe("DELETE"));
  });
});
