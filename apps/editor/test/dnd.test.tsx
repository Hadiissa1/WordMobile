import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { dropPlacement, findById, isInside, moveElementTo, zoneAt } from "../src/model/tree";
import type { Element } from "../src/model/types";
import { App } from "../src/ui/App";
import { startBlank } from "./helpers";

const tree = (): Element => ({
  id: "page",
  type: "column",
  children: [
    { id: "a", type: "text", content: "A" },
    { id: "box", type: "card", children: [{ id: "b", type: "text", content: "B" }, { id: "inner", type: "row", children: [] }] },
    { id: "c", type: "text", content: "C" },
  ],
});
const ids = (el: Element | null): string[] => (el && "children" in el ? el.children.map((c) => c.id) : []);

describe("placement du glisser-déposer", () => {
  it("avant, après, dedans", () => {
    const t = tree();
    expect(dropPlacement(t, "a", "before")).toEqual({ parentId: "page", index: 0 });
    expect(dropPlacement(t, "c", "after")).toEqual({ parentId: "page", index: 3 });
    expect(dropPlacement(t, "box", "inside")).toEqual({ parentId: "box", index: 2 });
    expect(dropPlacement(t, "page", "before")).toEqual({ parentId: "page", index: 3 }); // la racine : toujours dedans
    expect(dropPlacement(t, "a", "inside")).toBeNull(); // un texte n'a pas d'enfants
    expect(dropPlacement(t, "inconnu", "after")).toBeNull();
  });

  it("déplace en tenant compte du décalage dans le même parent", () => {
    expect(ids(moveElementTo(tree(), "a", "page", 3))).toEqual(["box", "c", "a"]);
    expect(ids(moveElementTo(tree(), "c", "page", 0))).toEqual(["c", "a", "box"]);
    // Lâcher un élément juste avant ou après lui-même ne change rien.
    const t = tree();
    expect(moveElementTo(t, "a", "page", 0)).toBe(t);
    expect(moveElementTo(t, "a", "page", 1)).toBe(t);
  });

  it("déplace d'un conteneur à l'autre", () => {
    const t = moveElementTo(tree(), "c", "inner", 0);
    expect(ids(t)).toEqual(["a", "box"]);
    expect(ids(findById(t, "inner"))).toEqual(["c"]);
    const back = moveElementTo(t, "b", "page", 0);
    expect(ids(back)).toEqual(["b", "a", "box"]);
  });

  it("refuse de ranger un conteneur dans lui-même ou ses enfants", () => {
    const t = tree();
    expect(isInside(t, "box", "inner")).toBe(true);
    expect(isInside(t, "inner", "box")).toBe(false);
    expect(moveElementTo(t, "box", "inner", 0)).toBe(t);
    expect(moveElementTo(t, "box", "box", 0)).toBe(t);
    expect(moveElementTo(t, "page", "box", 0)).toBe(t); // la racine ne bouge pas
    expect(moveElementTo(t, "a", "c", 0)).toBe(t); // pas dans un texte
  });

  it("choisit la zone selon la position du pointeur", () => {
    const r = { left: 0, top: 100, width: 200, height: 100 };
    expect(zoneAt(r, 50, 110, false, "column")).toBe("before");
    expect(zoneAt(r, 50, 190, false, "column")).toBe("after");
    expect(zoneAt(r, 50, 110, true, "column")).toBe("before");
    expect(zoneAt(r, 50, 150, true, "column")).toBe("inside");
    expect(zoneAt(r, 50, 190, true, "column")).toBe("after");
    // Dans une ligne : gauche / droite.
    expect(zoneAt(r, 20, 190, false, "row")).toBe("before");
    expect(zoneAt(r, 180, 110, false, "row")).toBe("after");
    // Taille inconnue : dedans pour un conteneur, après sinon.
    const empty = { left: 0, top: 0, width: 0, height: 0 };
    expect(zoneAt(empty, 0, 0, true, "column")).toBe("inside");
    expect(zoneAt(empty, 0, 0, false, "column")).toBe("after");
  });
});

// jsdom n'a pas de DataTransfer : un faux suffit (les données restent dans l'éditeur).
const dataTransfer = () => ({ setData: () => undefined, getData: () => "", effectAllowed: "", dropEffect: "" });
const phone = () => document.querySelector(".phone") as HTMLElement;

describe("glisser-déposer dans l'éditeur", () => {
  function setup() {
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    startBlank();
  }

  it("glisse un élément de la palette dans le téléphone", async () => {
    setup();
    await screen.findByText(/Design valide/);
    const dt = dataTransfer();
    fireEvent.dragStart(screen.getByRole("button", { name: /^Carte produit/ }), { dataTransfer: dt });
    const content = phone().querySelector('[data-wm-id="content"]')!;
    fireEvent.dragOver(content, { dataTransfer: dt });
    expect(content.className).toContain("wm-drop-inside");
    fireEvent.drop(content, { dataTransfer: dt });
    expect(ids2("content")).toEqual(["product"]);
    expect(phone().querySelector(".wm-drop-inside")).toBeNull();
    expect(await screen.findByText(/Design valide/)).toBeTruthy();
  });

  it("déplace un élément du téléphone dans une carte, puis annule", async () => {
    setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Titre\s*Heading/ }));
    fireEvent.click(phone()); // désélectionne (clic sur le canevas)
    fireEvent.click(screen.getByRole("button", { name: /^Carte\s*Card/ }));
    expect(ids2("content")).toEqual(["title", "card"]);
    const dt = dataTransfer();
    fireEvent.dragStart(phone().querySelector('[data-wm-id="title"]')!, { dataTransfer: dt });
    expect(phone().querySelector('[data-wm-id="title"]')!.className).toContain("wm-dragging");
    const card = phone().querySelector('[data-wm-id="card"]')!;
    fireEvent.dragOver(card, { dataTransfer: dt });
    fireEvent.drop(card, { dataTransfer: dt });
    expect(ids2("content")).toEqual(["card"]);
    expect(ids2("card")).toEqual(["title"]);
    fireEvent.click(screen.getByRole("button", { name: /Annuler/ }));
    expect(ids2("content")).toEqual(["title", "card"]);
  });

  it("ne range pas une carte dans elle-même", async () => {
    setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Carte\s*Card/ }));
    const card = phone().querySelector('[data-wm-id="card"]')!;
    const dt = dataTransfer();
    fireEvent.dragStart(card, { dataTransfer: dt });
    fireEvent.dragOver(card, { dataTransfer: dt });
    expect(card.className).not.toContain("wm-drop");
    fireEvent.drop(card, { dataTransfer: dt });
    expect(ids2("content")).toEqual(["card"]);
  });

  it("déplace par les calques", async () => {
    setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Titre\s*Heading/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Paragraphe/ }));
    expect(ids2("content")).toEqual(["title", "text"]);
    fireEvent.click(screen.getByRole("tab", { name: "Calques" }));
    const dt = dataTransfer();
    fireEvent.dragStart(document.querySelector('[data-layer="text"]')!, { dataTransfer: dt });
    // Lâché sur le titre : taille inconnue dans jsdom → après lui. On vise donc le conteneur.
    fireEvent.dragOver(document.querySelector('[data-layer="page"]')!, { dataTransfer: dt });
    fireEvent.drop(document.querySelector('[data-layer="page"]')!, { dataTransfer: dt });
    expect(ids2("page")).toEqual(["content", "text"]);
    expect(ids2("content")).toEqual(["title"]);
  });
});

function ids2(id: string): string[] {
  const el = phone().querySelector(`[data-wm-id="${id}"]`)!;
  return [...el.children].filter((c) => c.hasAttribute("data-wm-id")).map((c) => c.getAttribute("data-wm-id")!);
}
