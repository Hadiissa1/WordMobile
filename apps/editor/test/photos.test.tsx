import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CODE_TARGETS, generateProject } from "../src/codegen";
import { TEMPLATES } from "../src/model/templates";
import type { Element } from "../src/model/types";
import { drawingFor, photosIn } from "../src/model/photos";
import { ScreenView } from "../src/render/Renderer";
import { shownColors } from "../src/ui/fields";

const alts = (el: Element): string[] => (el.type === "image" ? [el.alt] : "children" in el ? el.children.flatMap(alts) : []);

describe("dessins d'exemple", () => {
  it("presque toutes les images des modèles ont un dessin", () => {
    const all = TEMPLATES.flatMap((t) => t.make("iphone-15").screens.flatMap((s) => alts(s.root)));
    expect([...new Set(all.filter((a) => !drawingFor(a)))]).toEqual(["Choisir une photo", "Aperçu du document"]);
  });

  it("le dessin garde la description ; une image inconnue garde son cadre", () => {
    const tokens = TEMPLATES[0].make("iphone-15").tokens;
    const show = (alt: string) => render(<ScreenView root={{ id: "i", type: "image", alt }} tokens={tokens} theme="light" />);
    expect(show("Photo : Sac en toile").getByRole("img", { name: "Photo : Sac en toile" })).toBeTruthy();
    expect(show("Quelque chose").getByText("Quelque chose")).toBeTruthy();
    // Un mot entier : « sacré » n'est pas un sac.
    expect(drawingFor("Sacré-Cœur")).toBeNull();
  });

  it("l'application écrite emporte les dessins que ses textes appellent, et eux seuls", () => {
    const shop = TEMPLATES.find((t) => t.id === "ecommerce")!.make("iphone-15");
    const mine = photosIn(shop).map((p) => p.words);
    expect(mine).toContain(drawingFor("Sac en toile")!.words);
    expect(mine).not.toContain(drawingFor("Pizza")!.words);
    for (const { id } of CODE_TARGETS) {
      const { files } = generateProject(shop, id);
      const photos = files.find((f) => /photos\.\w+$/i.test(f.path))!.content;
      // Chaque dessin y est, avec tous ses tracés.
      for (const p of photosIn(shop)) for (const s of p.shapes) expect(photos).toContain(s.path);
      expect(photos).not.toContain("pizza");
      expect(files.some((f) => /photo_?drawing\.\w+$/i.test(f.path))).toBe(true);
    }
  });

  it("sans image, rien n'est ajouté à l'application", () => {
    const bank = TEMPLATES.find((t) => t.id === "banking")!.make("iphone-15");
    for (const { id } of CODE_TARGETS) expect(generateProject(bank, id).files.filter((f) => /photos\.\w+$|photo_?drawing/i.test(f.path))).toEqual([]);
  });

  it("deux couleurs qui se voient pareilles ne se montrent qu'une fois, la choisie d'abord", () => {
    const hex = (r: string) => ({ a: "#fff", b: "#FFF", c: "#000" })[r];
    expect(shownColors(["a", "b", "c"], hex)).toEqual(["a", "c"]);
    expect(shownColors(["a", "b", "c"], hex, "b")).toEqual(["b", "c"]);
  });
});
