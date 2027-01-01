import { render } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CODE_TARGETS, generateProject } from "../src/codegen";
import { TEMPLATES } from "../src/model/templates";
import type { Element } from "../src/model/types";
import { PHOTOS, sampleFor, samplesIn, sampleUrl } from "../src/model/photos";
import { ScreenView } from "../src/render/Renderer";
import { shownColors } from "../src/ui/fields";

const alts = (el: Element): string[] => (el.type === "image" ? [el.alt] : "children" in el ? el.children.flatMap(alts) : []);

describe("photos d'exemple", () => {
  it("presque toutes les images des modèles ont une photo", () => {
    const all = TEMPLATES.flatMap((t) => t.make("iphone-15").screens.flatMap((s) => alts(s.root)));
    expect([...new Set(all.filter((a) => !sampleFor(a)))]).toEqual(["Choisir une photo", "Aperçu du document"]);
  });

  it("la photo garde la description ; une image inconnue garde son cadre", () => {
    const tokens = TEMPLATES[0].make("iphone-15").tokens;
    const show = (alt: string) => render(<ScreenView root={{ id: "i", type: "image", alt }} tokens={tokens} theme="light" />);
    expect(show("Photo : Sac en toile").getByRole("img", { name: "Photo : Sac en toile" })).toBeTruthy();
    expect(show("Quelque chose").getByText("Quelque chose")).toBeTruthy();
    // Un mot entier : « sacré » n'est pas un sac.
    expect(sampleFor("Sacré-Cœur")).toBeNull();
  });

  it("chaque photo existe en deux tailles, avec son auteur et sa licence", () => {
    const credits = JSON.parse(readFileSync("public/exemples/credits.json", "utf8")) as { fichier: string; page: string; auteur: string; licence: string }[];
    for (const { file } of PHOTOS) {
      for (const small of [true, false]) expect(existsSync(`public${sampleUrl(file, small)}`), file).toBe(true);
      const credit = credits.find((c) => sampleUrl(file).endsWith(`/${c.fichier}`));
      expect(credit?.page, file).toMatch(/^https:\/\//);
      expect(credit?.auteur && credit.licence, file).toBeTruthy();
    }
    expect(credits).toHaveLength(PHOTOS.length);
  });

  it("l'application écrite emporte les photos que ses textes appellent, et elles seules", () => {
    const shop = TEMPLATES.find((t) => t.id === "ecommerce")!.make("iphone-15");
    const mine = samplesIn(shop).map((p) => p.file);
    expect(mine).toContain("exemple-sac.jpg");
    expect(mine).not.toContain("exemple-pizza.jpg");
    for (const { id } of CODE_TARGETS) {
      const { files } = generateProject(shop, id);
      const list = files.find((f) => /photos\.\w+$/i.test(f.path))!.content;
      for (const name of mine) expect(list, id).toContain(`photos/${name}`);
      expect(files.filter((f) => f.sample).map((f) => f.photo), id).toEqual(mine);
    }
  });

  it("sans image, rien n'est ajouté à l'application", () => {
    const bank = TEMPLATES.find((t) => t.id === "banking")!.make("iphone-15");
    for (const { id } of CODE_TARGETS) expect(generateProject(bank, id).files.filter((f) => /photos\.\w+$/i.test(f.path) || f.photo)).toEqual([]);
  });

  it("deux couleurs qui se voient pareilles ne se montrent qu'une fois, la choisie d'abord", () => {
    const hex = (r: string) => ({ a: "#fff", b: "#FFF", c: "#000" })[r];
    expect(shownColors(["a", "b", "c"], hex)).toEqual(["a", "c"]);
    expect(shownColors(["a", "b", "c"], hex, "b")).toEqual(["b", "c"]);
  });
});
