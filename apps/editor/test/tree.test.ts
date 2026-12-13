import { describe, expect, it } from "vitest";
import { blankDesign } from "../src/model/blank";
import {
  contentArea,
  countElements,
  duplicateElement,
  findById,
  findParent,
  indentElement,
  insertElement,
  insertionPoint,
  locateIssue,
  moveElement,
  outdentElement,
  removeElement,
  renameElement,
  uniqueId,
  updateElement,
  updateStyle,
} from "../src/model/tree";
import type { Element } from "../src/model/types";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

const tree = (): Element => ({
  id: "page",
  type: "column",
  children: [
    { id: "a", type: "text", content: "A" },
    { id: "box", type: "card", children: [{ id: "b", type: "text", content: "B" }] },
    { id: "c", type: "text", content: "C" },
  ],
});

const ids = (el: Element): string[] => ("children" in el ? el.children.map((c) => c.id) : []);

describe("arbre d'un écran", () => {
  it("trouve un élément et son parent", () => {
    const t = tree();
    expect(findById(t, "b")?.type).toBe("text");
    expect(findParent(t, "b")).toMatchObject({ parent: { id: "box" }, index: 0 });
    expect(findParent(t, "page")).toBeNull();
    expect(countElements(t)).toBe(5);
  });

  it("donne des ids libres et lisibles", () => {
    const t = tree();
    expect(uniqueId(t, "title")).toBe("title");
    expect(uniqueId(t, "a")).toBe("a-2");
    expect(uniqueId(t, "Mon titre !")).toBe("Mon-titre");
  });

  it("ne modifie jamais l'arbre reçu", () => {
    const t = tree();
    const snapshot = JSON.stringify(t);
    insertElement(t, "box", { id: "x", type: "text", content: "X" });
    removeElement(t, "a");
    moveElement(t, "c", -1);
    updateElement(t, "a", { content: "Z" });
    updateStyle(t, "a", { bg: "color.primary" });
    duplicateElement(t, "box");
    expect(JSON.stringify(t)).toBe(snapshot);
  });

  it("garde intactes les branches non touchées", () => {
    const t = tree();
    const next = updateElement(t, "a", { content: "Z" });
    expect(next).not.toBe(t);
    expect((next as { children: Element[] }).children[1]).toBe((t as { children: Element[] }).children[1]);
  });

  it("insère, retire, déplace", () => {
    let t = insertElement(tree(), "box", { id: "x", type: "text", content: "X" }, 0);
    expect(ids(findById(t, "box")!)).toEqual(["x", "b"]);
    t = removeElement(t, "a");
    expect(ids(t)).toEqual(["box", "c"]);
    t = moveElement(t, "c", -1);
    expect(ids(t)).toEqual(["c", "box"]);
    expect(moveElement(t, "c", -1)).toBe(t); // déjà en haut
    expect(removeElement(t, "page")).toBe(t); // la racine reste
  });

  it("range dans le conteneur précédent et en ressort", () => {
    let t = indentElement(tree(), "c");
    expect(ids(findById(t, "box")!)).toEqual(["b", "c"]);
    t = outdentElement(t, "c");
    expect(ids(t)).toEqual(["a", "box", "c"]);
    expect(indentElement(tree(), "a")).toEqual(tree()); // rien avant
  });

  it("change des champs, retire les champs vides et le style vide", () => {
    let t = updateElement(tree(), "a", { content: "Z", role: undefined });
    expect(findById(t, "a")).toEqual({ id: "a", type: "text", content: "Z" });
    t = updateStyle(t, "a", { bg: "color.primary", radius: 4 });
    expect(findById(t, "a")?.style).toEqual({ bg: "color.primary", radius: 4 });
    t = updateStyle(t, "a", { bg: undefined, radius: "" });
    expect(findById(t, "a")).not.toHaveProperty("style");
    // Le type et les enfants ne se changent pas par ce chemin.
    t = updateElement(t, "box", { type: "text", children: [] });
    expect(findById(t, "box")?.type).toBe("card");
  });

  it("renomme seulement vers un id libre et bien formé", () => {
    expect(renameElement(tree(), "a", "c")).toBeNull();
    expect(renameElement(tree(), "a", "mauvais id")).toBeNull();
    expect(findById(renameElement(tree(), "a", "intro")!, "intro")).not.toBeNull();
  });

  it("duplique avec de nouveaux ids, juste après l'original", () => {
    const r = duplicateElement(tree(), "box")!;
    expect(ids(r.root)).toEqual(["a", "box", r.newId, "c"]);
    expect(r.newId).toBe("box-2");
    expect(ids(findById(r.root, "box-2")!)).toEqual(["b-2"]);
  });

  it("ajoute dans la zone de contenu, la barre de titre en haut, les onglets en bas", () => {
    const root = blankDesign().screens[0].root;
    expect(contentArea(root).id).toBe("content");
    expect(insertionPoint(root, null, "text")).toEqual({ parentId: "content" });
    expect(insertionPoint(root, null, "header")).toEqual({ parentId: "page", index: 0 });
    expect(insertionPoint(root, null, "tabbar")).toEqual({ parentId: "page" });
    const t = tree();
    expect(insertionPoint(t, "box")).toEqual({ parentId: "box" });
    expect(insertionPoint(t, "a")).toEqual({ parentId: "page", index: 1 });
    expect(insertionPoint(t, "disparu")).toEqual({ parentId: "page" });
  });

  it("retrouve l'élément désigné par un chemin du validateur", () => {
    const d = shopyline();
    const root = d.screens[0].root as Extract<Element, { children: Element[] }>;
    root.children[1] = { ...root.children[1], style: { bg: "color.inexistante" } } as Element;
    const report = validateDesign(d);
    expect(report.ok).toBe(false);
    const issue = report.issues.find((i) => i.code === "unknown_token")!;
    expect(issue.path).toBe("screens[0].root.children[1].style.bg");
    expect(locateIssue(d, issue.path)).toEqual({ screen: 0, elementId: "content" });
    expect(locateIssue(d, "screens[1].name")).toEqual({ screen: 1, elementId: null });
    expect(locateIssue(d, "tokens.color.x")).toBeNull();
    expect(locateIssue(d, "screens[9].root")).toBeNull();
  });
});
