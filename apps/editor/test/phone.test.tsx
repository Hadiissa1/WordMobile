import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import jsQR from "jsqr";
import { encode } from "uqr";
import { describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import type { PreviewShown } from "../src/api/client";
import { findById, updateElement } from "../src/model/tree";
import type { Design } from "../src/model/types";
import { App } from "../src/ui/App";
import { isLocalOnly, QrCode } from "../src/ui/PhoneDialog";
import { PhonePage } from "../src/ui/PhonePage";
import { shopyline } from "./helpers";

const SECRET = `wmp_${"a".repeat(43)}`;
const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const ended = (status: number) => json(status, { error: { code: "preview_ended", message: "terminé" } });
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

describe("QR code", () => {
  it("se relit : l'adresse exacte, marge comprise", () => {
    const url = `https://editeur.exemple.app/telephone#${SECRET}`;
    const { container } = render(<QrCode text={url} />);
    // Le dessin SVG, remis en pixels (4 par module).
    const size = Number(container.querySelector("svg")!.getAttribute("viewBox")!.split(" ")[2]);
    expect(size).toBe(encode(url, { ecc: "M", border: 4 }).size);
    const side = size * 4;
    const px = new Uint8ClampedArray(side * side * 4).fill(255);
    for (const [, x, y] of container.querySelectorAll("path")[0].getAttribute("d")!.matchAll(/M(\d+) (\d+)h/g)) {
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) px.fill(0, ((+y * 4 + dy) * side + +x * 4 + dx) * 4, ((+y * 4 + dy) * side + +x * 4 + dx) * 4 + 3);
    }
    expect(jsQR(px, side, side)?.data).toBe(url);
  });

  it("prévient quand l'adresse n'existe que sur cet ordinateur", () => {
    for (const u of ["http://localhost:5173/", "http://127.0.0.1:8080", "http://[::1]:80"]) expect(isLocalOnly(u)).toBe(true);
    for (const u of ["https://editeur.exemple.app", "http://192.168.1.20:4173"]) expect(isLocalOnly(u)).toBe(false);
  });
});

describe("éditeur", () => {
  async function open({ status = () => json(200, { id: "v1", revision: 2, expires_at: "2099-01-01T00:00:00Z", watching: true }) } = {}) {
    const calls: { method: string; body?: PreviewShown }[] = [];
    const answers = { status, put: status };
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (!path.includes("/phone-preview")) return json(200, []);
      const method = init!.method!;
      calls.push({ method, body: init!.body ? JSON.parse(String(init!.body)) : undefined });
      if (method === "POST") return json(201, { secret: SECRET, preview: { id: "v1", revision: 1, expires_at: "2099-01-01T00:00:00Z", watching: false } });
      if (method === "DELETE") return json(204, null);
      return method === "PUT" ? answers.put() : answers.status();
    });
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken(`wm_${"b".repeat(43)}`);
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 1 } }));
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: "Sur téléphone" }));
    fireEvent.click(screen.getByRole("button", { name: "Afficher le QR code" }));
    await screen.findByRole("img", { name: "QR code de l'aperçu" });
    return { calls, answers };
  }
  const rename = (value: string) => fireEvent.change(screen.getByLabelText("Nom du design"), { target: { value } });

  it("envoie les changements sans enregistrer, regroupés, et dit que le téléphone regarde", async () => {
    const { calls } = await open();
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ screen_id: "home", theme: "light" });
    expect(screen.getByText("○ En attente du téléphone")).toBeTruthy();
    rename("Boutique");
    rename("Boutique 2");
    fireEvent.click(screen.getByRole("button", { name: "Connexion" }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toMatchObject({ method: "PUT", body: { screen_id: "login", document: { project: "Boutique 2" } } });
    expect(await within(screen.getByRole("dialog")).findByText("● Téléphone connecté")).toBeTruthy();
    // Rien n'a changé : rien ne part.
    await wait(600);
    expect(calls).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Arrêter l'aperçu" }));
    await waitFor(() => expect(calls.at(-1)!.method).toBe("DELETE"));
    expect(screen.getByRole("button", { name: "Afficher le QR code" })).toBeTruthy();
    rename("Boutique 3");
    await wait(600);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("réessaie après une coupure, et voit que le lien est fini", async () => {
    const { calls, answers } = await open();
    answers.put = () => {
      throw new TypeError("coupé");
    };
    rename("Boutique");
    expect((await screen.findByRole("alert")).textContent).toContain("injoignable");
    answers.put = () => ended(404);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("terminé"), { timeout: 4500 });
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Afficher le QR code" })).toBeTruthy();
  }, 10_000);
});

describe("page du téléphone", () => {
  function linked(): Design {
    const d = shopyline();
    d.screens[0].root = updateElement(d.screens[0].root, "promo-cta", { action: { navigate: "login" } });
    d.screens[1].root = updateElement(d.screens[1].root, "signup", { action: { back: true } });
    return d;
  }
  const shown = () => document.querySelector<HTMLElement>("[data-flow-screen]")!;
  const el = (id: string) => shown().querySelector(`[data-wm-id="${id}"]`)!;

  function open() {
    const server = { revision: 1, document: linked(), screen_id: "home", theme: "light", down: false, over: false };
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      seen.push(url.search);
      expect((init!.headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRET}`);
      if (server.down) throw new TypeError("coupé");
      if (server.over) return ended(401);
      const { revision, screen_id, theme } = server;
      const same = url.searchParams.get("known") === String(revision);
      return json(200, { revision, screen_id, theme, expires_at: "2099-01-01T00:00:00Z", ...(same ? {} : { document: server.document }) });
    });
    render(<PhonePage secret={SECRET} apiUrl="http://api.test" fetchImpl={fetchImpl} />);
    return { server, seen };
  }
  const push = (server: ReturnType<typeof open>["server"], change: Partial<ReturnType<typeof open>["server"]>) => Object.assign(server, change, { revision: server.revision + 1 });

  it("suit l'éditeur sans perdre l'écran où l'on est", async () => {
    const { server, seen } = open();
    await waitFor(() => expect(shown().dataset.flowScreen).toBe("home"));
    fireEvent.click(el("promo-cta"));
    expect(shown().dataset.flowScreen).toBe("login");

    // Un texte change : on reste sur Connexion.
    const next = structuredClone(server.document);
    const title = findById(next.screens[1].root, "title") as { content: string };
    title.content = "Bienvenue";
    push(server, { document: next });
    await waitFor(() => expect(el("title").textContent).toBe("Bienvenue"), { timeout: 2000 });
    expect(shown().dataset.flowScreen).toBe("login");
    fireEvent.click(el("signup"));
    expect(shown().dataset.flowScreen).toBe("home");

    // Un autre écran est ouvert dans l'éditeur : le téléphone y va.
    push(server, { screen_id: "login" });
    await waitFor(() => expect(shown().dataset.flowScreen).toBe("login"), { timeout: 2000 });
    expect(seen[0]).toBe("");
    expect(seen.at(-1)).toMatch(/known=\d/);
  }, 10_000);

  it("garde un toucher fait dès que l'écran apparaît", async () => {
    // Le design arrive par le réseau, hors de `act` : comme dans un navigateur, l'écran existe avant que ses effets différés soient passés.
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const before = env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT = false;
    let touched = false;
    const watch = new MutationObserver(() => {
      if (touched || !shown()) return;
      touched = true;
      (el("promo-cta") as HTMLElement).click();
    });
    watch.observe(document.body, { childList: true, subtree: true });
    try {
      open();
      await vi.waitFor(() => expect(touched).toBe(true));
      await new Promise((r) => setTimeout(r, 100));
      expect(shown().dataset.flowScreen).toBe("login");
    } finally {
      watch.disconnect();
      env.IS_REACT_ACT_ENVIRONMENT = before;
    }
  });

  it("choisit un écran dans le menu, signale une coupure, et dit quand c'est fini", async () => {
    const { server } = open();
    await waitFor(() => expect(shown()).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Menu de l'aperçu" }));
    expect((screen.getByRole("button", { name: "← Écran précédent" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Connexion" }));
    expect(shown().dataset.flowScreen).toBe("login");
    expect(screen.queryByRole("dialog")).toBeNull();

    server.down = true;
    expect(await screen.findByText(/Connexion perdue/, undefined, { timeout: 2000 })).toBeTruthy();
    expect(shown().dataset.flowScreen).toBe("login");
    Object.assign(server, { down: false, over: true });
    expect(await screen.findByText("Aperçu terminé", undefined, { timeout: 4000 })).toBeTruthy();
    expect(document.querySelector("[data-flow-screen]")).toBeNull();
  }, 10_000);
});
