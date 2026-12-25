import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { VISUAL_LIMITS as REFERENCE } from "../../../packages/schema/src/elements";
import { describe, expect, it } from "vitest";
import type { AiProposal } from "../src/api/client";
import { Auth, readAuthConfig } from "../src/auth/session";
import { applyProposal, buildRequest } from "../src/model/ai";
import { blankDesign } from "../src/model/blank";
import { CATALOG, makeElement } from "../src/model/catalog";
import { layoutDiagram, wrap } from "../src/model/diagram";
import { VISUAL_LIMITS } from "../src/model/limits";
import { buildWorld, renderWorld } from "../src/model/scene3d";
import { findById, insertElement } from "../src/model/tree";
import type { ContainerType, Design, Element, ElementOf } from "../src/model/types";
import { fitTo, placeIn, placeIndex, placeNear, zoneOf, type Box } from "../src/model/zone";
import { App } from "../src/ui/App";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

// jsdom ne dessine pas : la scène 3D reste vide, sans planter.
HTMLCanvasElement.prototype.getContext = () => null;

const box = (id: string, parent: string | null, [left, top, width, height]: number[], container = false, row = false): Box => ({ id, parent, container, row, rect: { left, top, width, height } });
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });

/** Une page : un titre, une ligne de deux images, une carte vide, puis du vide. */
const PAGE: Box[] = [
  box("page", null, [0, 0, 400, 800], true),
  box("title", "page", [20, 20, 360, 40]),
  box("pair", "page", [20, 80, 360, 100], true, true),
  box("a", "pair", [20, 80, 100, 100]),
  box("b", "pair", [130, 80, 100, 100]),
  box("empty", "page", [20, 200, 360, 60], true),
];

describe("zone choisie", () => {
  it("un clic sur le vide donne la place voisine, dans le sens du conteneur", () => {
    expect(placeIn(PAGE, "page", 200, 500)).toEqual({ parentId: "page", afterId: "empty" });
    expect(placeIn(PAGE, "page", 200, 70)).toEqual({ parentId: "page", afterId: "title" });
    expect(placeIn(PAGE, "page", 200, 5)).toEqual({ parentId: "page", afterId: null });
    expect(placeIn(PAGE, "pair", 125, 100)).toEqual({ parentId: "pair", afterId: "a" });
  });

  it("entourer un élément le choisit, en entourer plusieurs choisit leur conteneur", () => {
    expect(zoneOf(PAGE, rect(15, 15, 370, 50))).toEqual({ kind: "element", id: "title" });
    expect(zoneOf(PAGE, rect(15, 75, 110, 110))).toEqual({ kind: "element", id: "a" });
    expect(zoneOf(PAGE, rect(10, 10, 380, 180))).toEqual({ kind: "element", id: "page" });
    // Un tracé à l'intérieur d'un élément simple désigne cet élément.
    expect(zoneOf(PAGE, rect(140, 100, 40, 40))).toEqual({ kind: "element", id: "b" });
    expect(zoneOf([], rect(0, 0, 10, 10))).toBeNull();
  });

  it("entourer du vide donne une place avec sa taille", () => {
    expect(zoneOf(PAGE, rect(20, 400, 360, 200))).toEqual({ kind: "place", place: { parentId: "page", afterId: "empty", height: 200 } });
    expect(zoneOf(PAGE, rect(20, 400, 150, 100))).toEqual({ kind: "place", place: { parentId: "page", afterId: "empty", width: 150, height: 100 } });
    expect(zoneOf(PAGE, rect(240, 90, 120, 80))).toEqual({ kind: "place", place: { parentId: "pair", afterId: "b", width: 120, height: 80 } });
    // Un conteneur encore vide est une place vide.
    expect(zoneOf(PAGE, rect(15, 195, 370, 70))).toEqual({ kind: "place", place: { parentId: "empty", afterId: null, width: 370, height: 70 } });
  });

  it("retrouve la place dans un design qui a bougé", () => {
    const root = shopyline().screens[0].root as ElementOf<ContainerType>;
    const [first, second] = root.children;
    expect(placeIndex(root, { parentId: root.id, afterId: null })).toBe(0);
    expect(placeIndex(root, { parentId: root.id, afterId: second.id })).toBe(2);
    expect(placeIndex(root, { parentId: root.id, afterId: "parti" })).toBe(root.children.length);
    expect(placeIndex(root, { parentId: "parti", afterId: null })).toBeNull();
    expect(placeNear(root, root.id)).toEqual({ parentId: root.id, afterId: root.children.at(-1)!.id });
    expect(placeNear(root, first.id)?.parentId).toBeDefined();
    expect(placeNear(root, "parti")).toBeNull();
  });

  it("donne la taille de la zone aux images et aux dessins, pas aux textes", () => {
    const image = { id: "i", type: "image", alt: "x", style: { radius: 8 } } as Element;
    expect(fitTo(image, { parentId: "p", afterId: null, width: 10, height: 200 }).style).toEqual({ radius: 8, width: 40, height: 200 });
    const text = { id: "t", type: "text", content: "x" } as Element;
    expect(fitTo(text, { parentId: "p", afterId: null, height: 200 })).toBe(text);
  });
});

describe("éléments visuels", () => {
  it("l'éditeur a les mêmes bornes que le format", () => {
    expect(VISUAL_LIMITS).toEqual(REFERENCE);
    const rust = readFileSync(resolve(__dirname, "../../../crates/validator/src/lib.rs"), "utf8");
    const names = { coord: "COORD", shapes: "SHAPES", polyPoints: "POLY_POINTS", pathChars: "PATH_CHARS", objects: "SCENE_OBJECTS", points: "CHART_POINTS", columns: "TABLE_COLUMNS", rows: "TABLE_ROWS", nodes: "DIAGRAM_NODES", links: "DIAGRAM_LINKS" };
    for (const [key, name] of Object.entries(names)) {
      const value = new RegExp(`MAX_${name}: \\w+ = ([\\d_]+)`).exec(rust)?.[1];
      expect(Number(value?.replaceAll("_", "")), name).toBe(VISUAL_LIMITS[key as keyof typeof VISUAL_LIMITS]);
    }
  });

  const diagram = (nodes: string[], links: [string, string][], direction?: "right") =>
    layoutDiagram({ id: "d", type: "diagram", alt: "x", nodes: nodes.map((id) => ({ id, label: id })), links: links.map(([from, to]) => ({ from, to })), ...(direction ? { direction } : {}) });
  const at = (l: ReturnType<typeof layoutDiagram>, id: string) => l.nodes.find((n) => n.node.id === id)!;

  it("place chaque étape après celles qui y mènent, sans chevauchement", () => {
    const l = diagram(["a", "b", "c", "d"], [["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"]]);
    expect(at(l, "a").y).toBeLessThan(at(l, "b").y);
    expect(at(l, "b").y).toBe(at(l, "c").y);
    expect(at(l, "d").y).toBeGreaterThan(at(l, "c").y);
    expect(at(l, "c").x - at(l, "b").x).toBeGreaterThan(at(l, "b").w);
    const r = diagram(["a", "b"], [["a", "b"]], "right");
    expect(at(r, "a").x).toBeLessThan(at(r, "b").x);
    expect(at(r, "a").y).toBe(at(r, "b").y);
  });

  it("supporte les boucles et les nœuds seuls", () => {
    const l = diagram(["a", "b", "c", "seul"], [["a", "b"], ["b", "c"], ["c", "a"], ["b", "b"]]);
    expect(at(l, "c").y).toBeGreaterThan(at(l, "b").y);
    expect(l.links).toHaveLength(4);
    for (const n of l.nodes) {
      expect(n.x - n.w / 2).toBeGreaterThanOrEqual(0);
      expect(n.x + n.w / 2).toBeLessThanOrEqual(l.width);
      expect(n.y + n.h / 2).toBeLessThanOrEqual(l.height);
    }
    expect(l.links.map((x) => x.d).join()).not.toContain("NaN");
  });

  it("coupe un long texte en trois lignes au plus", () => {
    expect(wrap("Prévenir le client par e-mail", 18)).toEqual(["Prévenir le client", "par e-mail"]);
    expect(wrap("un deux trois quatre cinq six sept huit neuf dix onze", 10)).toHaveLength(3);
    expect(wrap("", 10)).toEqual([""]);
  });

  it("dessine une boule 3D au centre, et cache ce qui est derrière", () => {
    const W = 60;
    const pixel = (px: Uint8ClampedArray, x: number, y: number) => [...px.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
    const ball = renderWorld(buildWorld([{ object: { shape: "sphere", size: [2, 2, 2] }, color: "#FF0000" }]), { yaw: 0, pitch: 0 }, W, W);
    expect(pixel(ball, 30, 30)[3]).toBe(255);
    expect(pixel(ball, 30, 30)[0]).toBeGreaterThan(120);
    expect(pixel(ball, 1, 1)[3]).toBe(0);
    const two = buildWorld([
      { object: { shape: "box", size: [2, 2, 2], position: [0, 0, 3] }, color: "#0000FF" },
      { object: { shape: "box", size: [2, 2, 2] }, color: "#FF0000" },
    ]);
    const front = pixel(renderWorld(two, { yaw: 0, pitch: 0 }, W, W), 30, 30);
    const back = pixel(renderWorld(two, { yaw: 180, pitch: 0 }, W, W), 30, 30);
    expect(front[2]).toBeGreaterThan(front[0]);
    expect(back[0]).toBeGreaterThan(back[2]);
  });

  it("montre chaque volume de face, sous tous les angles", () => {
    for (const shape of ["box", "sphere", "cylinder", "cone", "torus"] as const)
      for (const pitch of [-90, 0, 40, 90]) {
        const px = renderWorld(buildWorld([{ object: { shape, size: [2, 1, 2] }, color: "#808080" }]), { yaw: 25, pitch }, 40, 40);
        let n = 0;
        for (let i = 3; i < px.length; i += 4) if (px[i]) n++;
        expect(n, `${shape} ${pitch}`).toBeGreaterThan(200);
      }
  });
});

describe("IA sur une zone", () => {
  const place = { parentId: "content", afterId: null, height: 200.4, width: 9999 };
  const chart = (id: string) => ({ id, type: "chart", kind: "bar", alt: "Ventes", data: [{ label: "A", value: 1 }] }) as Element;
  const base = (): Design => {
    const d = blankDesign();
    d.screens[0].root = insertElement(d.screens[0].root, "content", { id: "title", type: "text", content: "Bonjour", notes: [{ text: "plus gros" }] } as Element);
    return d;
  };
  const ask = (d: Design, p: Partial<AiProposal>): ReturnType<typeof applyProposal> => applyProposal(d, { tokens: {}, screen_id: d.screens[0].id, changes: [], ...p });

  it("envoie la place, ou l'élément à modifier, racine comprise", () => {
    const d = base();
    const r = buildRequest(d, 0, "insert", "x", null, place);
    expect(r.place).toEqual({ parent_id: "content", height: 200, width: 2000 });
    expect(r.element_id).toBeUndefined();
    expect(buildRequest(d, 0, "insert", "x", null, { parentId: "content", afterId: "title" }).place).toEqual({ parent_id: "content", after_id: "title" });
    expect(buildRequest(d, 0, "edit", "x", "page").element_id).toBe("page");
    expect(buildRequest(d, 0, "edit", "x", "title").place).toBeUndefined();
  });

  it("pose l'ajout à sa place, avec un identifiant libre et la taille entourée", () => {
    const r = ask(base(), { element: chart("title"), place: { parent_id: "content", height: 240 } });
    if (!r.ok) throw new Error(r.reason);
    expect(r.select).toBe("title-2");
    const content = findById(r.design.screens[0].root, "content") as ElementOf<ContainerType>;
    expect(content.children.map((c) => c.id)).toEqual(["title-2", "title"]);
    expect(content.children[0].style).toEqual({ height: 240 });
    expect(validateDesign(r.design).issues).toEqual([]);
    expect(ask(base(), { element: chart("c"), place: { parent_id: "parti" } }).ok).toBe(false);
  });

  it("remplace la zone modifiée, et dit ce qui part avec", () => {
    const r = ask(base(), { element: { id: "content", type: "column", children: [chart("page")] } as Element });
    if (!r.ok) throw new Error(r.reason);
    expect(r.lost).toBe(1);
    expect(findById(r.design.screens[0].root, "page-2")?.type).toBe("chart");
    const same = ask(base(), { element: { id: "title", type: "text", content: "Salut" } as Element });
    expect(same.ok && same.lost).toBeUndefined();
    expect(same.ok && findById(same.design.screens[0].root, "title")?.notes).toEqual([{ text: "plus gros" }]);
  });

  it("retire le lien d'un élément qui ne se touche plus", () => {
    const d = base();
    d.screens[0].root = insertElement(d.screens[0].root, "content", { id: "pic", type: "image", alt: "x", action: { navigate: "screen-1" } } as Element);
    const r = ask(d, { element: chart("pic") });
    if (!r.ok) throw new Error(r.reason);
    expect(r.lost).toBe(1);
    expect(validateDesign(r.design).issues).toEqual([]);
  });
});

describe("éditeur", () => {
  const el = (id: string) => document.querySelector<HTMLElement>(`.phone [data-wm-id="${id}"]`);
  const bar = () => within(screen.getByRole("toolbar", { name: "Zone choisie" }));
  const start = async (...keys: string[]) => {
    const d = blankDesign();
    let root = d.screens[0].root;
    for (const k of keys) root = insertElement(root, "content", makeElement(CATALOG.find((e) => e.key === k)!, root, d.tokens));
    d.screens[0].root = root;
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: d, link: null }));
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
  };

  it("ajoute à la place choisie, à la main", async () => {
    await start("title", "body");
    fireEvent.click(el("title")!);
    fireEvent.click(bar().getByRole("button", { name: "+ Ajouter après" }));
    expect(bar().getByText(/après « [^»]+ »/)).toBeTruthy();
    expect(screen.getByTestId("place-marker")).toBeTruthy();
    fireEvent.click(bar().getByRole("button", { name: "Tableau" }));
    expect([...el("content")!.children].map((c) => (c as HTMLElement).dataset.wmId)).toEqual(["title", "table", "text"]);
    // La place est oubliée une fois l'ajout fait.
    expect(screen.queryByTestId("place-marker")).toBeNull();
    expect(await screen.findByText(/Design valide/)).toBeTruthy();
  });

  it("Échap arrête le tracé, puis oublie la place", async () => {
    await start("title");
    fireEvent.click(screen.getByRole("button", { name: /Entourer une zone/ }));
    expect(screen.getByTestId("zone-overlay")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("zone-overlay")).toBeNull();
    fireEvent.click(el("content")!);
    expect(screen.getByTestId("place-marker")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("place-marker")).toBeNull();
  });

  it("règle un tableau, un graphique, un diagramme, un dessin et une scène, toujours valides", async () => {
    await start("table", "chart-bar", "diagram", "drawing", "scene");
    const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.click(el("table")!);
    press("+ Colonne");
    press("+ Ligne");
    fireEvent.change(screen.getByLabelText("Ligne 4, colonne 4"), { target: { value: "neuf" } });
    press("Colonne 1 : retirer");
    expect(el("table")!.textContent).toContain("neuf");
    expect(el("table")!.textContent).not.toContain("T-shirt");

    fireEvent.click(el("chart")!);
    fireEvent.change(screen.getByLabelText("Valeur 1 : nombre"), { target: { value: "-5" } });
    fireEvent.change(screen.getByLabelText("Sorte de graphique"), { target: { value: "donut" } });
    press("Valeur 6 : retirer");
    expect(el("chart")!.textContent).toContain("Ven");

    fireEvent.click(el("diagram")!);
    // L'étape retirée emporte ses flèches.
    press("Étape 2 : retirer");
    expect(el("diagram")!.querySelectorAll("[data-node]")).toHaveLength(3);
    expect(screen.queryByText(/Commande reçue →/)).toBeNull();
    press("+ Étape");
    press("+ Flèche");

    fireEvent.click(el("drawing")!);
    for (const s of ["Rectangle", "Ovale", "Ligne", "Polygone", "Tracé libre", "Texte"]) press(`+ ${s}`);
    press("Forme 1 : retirer");
    fireEvent.change(screen.getAllByLabelText("Largeur")[0], { target: { value: "0" } });

    fireEvent.click(el("scene")!);
    for (const s of ["Cube", "Boule", "Cylindre", "Cône", "Anneau"]) press(`+ ${s}`);
    fireEvent.click(screen.getByLabelText("Tourne lentement sur elle-même"));
    const saved = await screen.findByText(/Design valide/);
    expect(saved).toBeTruthy();
  }, 20_000);
});
