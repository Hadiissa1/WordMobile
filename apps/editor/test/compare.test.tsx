import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { compareScreens, deltaE, type Box, type Raster, type Rect } from "../src/compare/diff";
import { correctionRequest, describe as explainResult, summary } from "../src/compare/report";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

/* Un petit écran dessiné à la main, 200 × 400 points, 2 pixels par point. */
const SCALE = 2;
const W = 200;
const H = 400;

class Paint implements Raster {
  width = W * SCALE;
  height = H * SCALE;
  data = new Uint8ClampedArray(W * H * SCALE * SCALE * 4).fill(255);
  rect(r: Rect, hex: string) {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (let y = r.y * SCALE; y < (r.y + r.h) * SCALE; y++)
      for (let x = r.x * SCALE; x < (r.x + r.w) * SCALE; x++) if (x >= 0 && y >= 0 && x < this.width && y < this.height) this.data.set(c, (y * this.width + x) * 4);
  }
  /** Un faux mot : des bâtons dont la suite dépend de `word`. */
  word(r: Rect, hex: string, word: number) {
    for (let x = 0, n = word; x < r.w - 6; n = (n * 7 + 3) % 31) {
      const w = 1 + (n % 3);
      this.rect({ x: r.x + x, y: r.y + (n % 4), w, h: r.h - (n % 5) - 3 }, hex);
      x += w + 2 + (n % 4);
    }
  }
}

interface Look {
  bar?: number;
  title?: { hex?: string; word?: number; dy?: number } | null;
  card?: { hex?: string; dy?: number; dh?: number } | null;
  photo?: string;
  background?: string;
}

const TITLE = { x: 10, y: 60, w: 120, h: 20 };
const CARD = { x: 10, y: 100, w: 180, h: 100 };
const PHOTO = { x: 20, y: 110, w: 60, h: 60 };
const LABEL = { x: 90, y: 120, w: 90, h: 16 };

function paint(look: Look = {}): Paint {
  const p = new Paint();
  const top = look.bar ?? 0;
  const at = (r: Rect, dy = 0): Rect => ({ ...r, y: r.y + top + dy });
  p.rect({ x: 0, y: 0, w: W, h: H }, look.background ?? "#F5F5F7");
  p.word(at({ x: 10, y: 14, w: 80, h: 18 }), "#111827", 5);
  if (look.title !== null) p.word(at(TITLE, look.title?.dy), look.title?.hex ?? "#111827", look.title?.word ?? 11);
  if (look.card !== null) {
    const dy = look.card?.dy ?? 0;
    p.rect({ ...at(CARD, dy), h: CARD.h + (look.card?.dh ?? 0) }, look.card?.hex ?? "#FF6B00");
    p.rect(at(PHOTO, dy), look.photo ?? "#CCCCCC");
    p.word(at(LABEL, dy), "#FFFFFF", 17);
  }
  return p;
}

const box = (id: string, r: Rect, more: Partial<Box> = {}): Box => ({ id, type: "text", parent: "page", container: false, hasBackground: false, singleInk: false, text: false, ignored: false, ...r, ...more });
const BOXES: Box[] = [
  box("page", { x: 0, y: 0, w: W, h: H }, { type: "column", parent: null, container: true, hasBackground: true }),
  box("brand", { x: 10, y: 14, w: 80, h: 18 }, { text: true, singleInk: true }),
  box("hello", TITLE, { text: true, singleInk: true }),
  box("promo", CARD, { type: "card", container: true, hasBackground: true }),
  box("photo", PHOTO, { type: "image", parent: "promo", ignored: true }),
  box("promo-title", LABEL, { parent: "promo", text: true, singleInk: true }),
  box("below", { x: 10, y: 500, w: 100, h: 20 }, { text: true }),
];

const compare = (look: Look, exactFont = true) => compareScreens(paint(), paint(look), BOXES, { scale: SCALE, exactFont });
const found = (look: Look, exactFont?: boolean) => Object.fromEntries(compare(look, exactFont).differences.map((d) => [d.id, d.findings]));

describe("comparer une capture au design", () => {
  it("ne signale rien quand l'écran est fidèle, même avec d'autres photos", () => {
    const r = compare({ photo: "#336699" });
    expect(r).toMatchObject({ differences: [], compared: 5, ignored: 1, offscreen: 1, statusBar: 0 });
    expect(summary(r)).toBe("Aucun écart relevé sur 5 éléments comparés.");
  });

  it("reconnaît la barre d'état du téléphone et l'ignore", () => {
    expect(compare({ bar: 44 })).toMatchObject({ differences: [], statusBar: 44 });
  });

  it("donne les couleurs qui diffèrent, fond et texte", () => {
    expect(found({ card: { hex: "#0F766E" } })).toEqual({ promo: [{ kind: "background", expected: "#FF6B00", seen: "#0F766E" }] });
    expect(found({ background: "#FFFFFF" }).page).toEqual([{ kind: "background", expected: "#F5F5F7", seen: "#FFFFFF" }]);
    expect(found({ title: { hex: "#C026D3" } })).toEqual({ hello: [{ kind: "ink", expected: "#111827", seen: "#C026D3" }] });
    expect(deltaE([255, 107, 0], [255, 107, 0])).toBe(0);
  });

  it("signale un décalage une seule fois, sur le premier élément qui bouge", () => {
    expect(found({ title: { dy: 12 }, card: { dy: 12 } })).toEqual({ hello: [{ kind: "moved", dx: 0, dy: 12 }] });
    expect(found({ card: { dy: 9 } })).toEqual({ promo: [{ kind: "moved", dx: 0, dy: 9 }] });
  });

  it("mesure une carte plus haute", () => {
    expect(found({ card: { dh: 14 } })).toEqual({ promo: [{ kind: "resized", dw: 0, dh: 14 }] });
  });

  it("dit ce qui manque, sans répéter pour chaque enfant", () => {
    expect(found({ title: null })).toEqual({ hello: [{ kind: "missing" }] });
    const r = compare({ card: null });
    expect(r.differences).toEqual([{ id: "promo", findings: [{ kind: "missing" }] }]);
  });

  it("voit un autre texte, sauf si la police du design n'est pas installée", () => {
    expect(found({ title: { word: 23 } }).hello?.[0].kind).toMatch(/content|missing/);
    expect(found({ title: { word: 11 } }, false)).toEqual({});
  });

  it("refuse deux images de largeurs différentes", () => {
    const narrow = { width: 10, height: 10, data: new Uint8ClampedArray(400) };
    expect(() => compareScreens(paint(), narrow, BOXES, { scale: SCALE })).toThrow(/même largeur/);
  });
});

describe("demande de correction", () => {
  it("nomme les éléments, les tokens et l'écran", () => {
    const d = shopyline();
    const boxes = [
      box("promo", CARD, { type: "card" }),
      box("top", CARD, { type: "header" }),
      box("top#3", CARD, { type: "part", parent: "top", part: "search" }),
    ];
    const c = { screen: d.screens[0], tokens: d.tokens, theme: "light" as const, boxes };
    const lines = [
      explainResult({ id: "promo", findings: [{ kind: "background", expected: "#FE6B00", seen: "#0F766E" }, { kind: "resized", dw: 0, dh: -8 }] }, c),
      explainResult({ id: "top#3", findings: [{ kind: "moved", dx: -9, dy: 0 }] }, c),
    ];
    expect(lines[1]).toMatchObject({ elementId: "top", part: "search" });
    const text = correctionRequest(lines, c, { id: "p1", name: "Shopy\nLine" });
    expect(text).toContain("- `promo` : fond #0F766E au lieu de color.primary (#FF6B00) ; taille différente : 8 pt de moins en hauteur");
    expect(text).toContain("- `top`, partie « search » : 9 pt trop à gauche");
    expect(text).toContain("screen_id home, projet WordMobile « Shopy Line », project_id p1");
    expect(text).toContain("push_implementation_screenshot");
  });
});

describe("onglet Comparer", () => {
  function setup(captures: unknown[], signedIn = true) {
    const draft = { design: shopyline(), link: signedIn ? { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 3 } : null };
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify(draft));
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = String(url).replace("http://api.test", "");
      if (path === "/v1/projects/p1/captures") return new Response(JSON.stringify({ items: captures }));
      if (path === "/v1/projects/p1/captures/home/light") return init?.method === "DELETE" ? new Response(null, { status: 204 }) : new Response(new Blob(["png"]));
      return new Response(JSON.stringify({ error: { code: "not_found", message: "?" } }), { status: 404 });
    });
    const auth = new Auth(readAuthConfig({}));
    if (signedIn) auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl as unknown as typeof fetch} />);
    return fetchImpl;
  }
  const open = async () => {
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Comparer" }));
  };

  it("explique quoi demander à Claude Code quand il n'y a pas de capture", async () => {
    setup([]);
    await open();
    expect(await screen.findByText(/Applique l'écran Accueil de WordMobile/)).toBeTruthy();
    expect(screen.getByText("Pas encore de capture de l'écran réel.")).toBeTruthy();
  });

  it("marche sans compte, avec une image choisie, sans rien envoyer", async () => {
    const calls = setup([], false);
    await open();
    expect(screen.getByText(/sans être envoyée/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Capture d'écran"), { target: { files: [new File(["x"], "ecran.png", { type: "image/png" })] } });
    expect(await screen.findByText(/« ecran.png », lue dans ce navigateur seulement/)).toBeTruthy();
    // jsdom ne dessine pas : l'erreur est dite, l'éditeur ne casse pas.
    expect((await screen.findByRole("alert")).textContent).toMatch(/navigateur/);
    expect(calls).not.toHaveBeenCalled();
  });

  it("lit la capture reçue, prévient si le design a changé, puis la supprime", async () => {
    const info = { screen_id: "home", theme: "light", width: 786, height: 1704, size_bytes: 3, design_revision: 2, uploaded_at: "2026-12-22T10:00:00Z" };
    const calls = setup([info]);
    await open();
    expect(await screen.findByText(/Capture envoyée par Claude Code/)).toBeTruthy();
    expect(screen.getByText(/révision 2, puis 3/)).toBeTruthy();
    // Suppr ne touche pas au design pendant la comparaison.
    fireEvent.keyDown(window, { key: "Delete" });
    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    await waitFor(() => expect(screen.queryByText(/Capture envoyée/)).toBeNull());
    expect(calls.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
  });
});
