import { describe, expect, it } from "vitest";
import { blankDesign } from "../src/model/blank";
import { CATALOG, CATEGORIES, TokenPicker, makeElement, searchCatalog } from "../src/model/catalog";
import { PRESETS, applyPreset } from "../src/model/presets";
import { allIds, insertElement, insertionPoint } from "../src/model/tree";
import type { Design } from "../src/model/types";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

function addAll(d: Design): Design {
  let root = d.screens[0].root;
  for (const entry of CATALOG) {
    const el = makeElement(entry, root, d.tokens);
    const at = insertionPoint(root, null, el.type);
    root = insertElement(root, at.parentId, el, at.index);
  }
  return { ...d, screens: [{ ...d.screens[0], root }] };
}

describe("palette d'éléments", () => {
  it("un design vierge est valide pour le validateur Rust", () => {
    expect(validateDesign(blankDesign())).toEqual({ ok: true, issues: [] });
  });

  it("chaque élément de la palette donne un design valide, même ajouté deux fois", () => {
    const d = addAll(addAll(blankDesign()));
    const report = validateDesign(d);
    expect(report.issues).toEqual([]);
    expect(allIds(d.screens[0].root).size).toBeGreaterThan(CATALOG.length * 2);
  });

  it("reste valide avec des tokens qui n'ont pas les noms habituels", () => {
    const d = blankDesign();
    d.tokens = { color: { brand: "#123456" }, space: [0, 4], radius: { r: 4 }, font: { family: "Inter", variants: { big: { size: 30, weight: 700 } } } };
    d.screens[0].root = { id: "page", type: "column", children: [] };
    expect(validateDesign(addAll(d)).issues).toEqual([]);
  });

  it("chaque entrée a une catégorie connue, un nom et une clé unique", () => {
    const keys = new Set(CATALOG.map((e) => e.key));
    expect(keys.size).toBe(CATALOG.length);
    const cats = new Set(CATEGORIES.map((c) => c.id));
    for (const e of CATALOG) {
      expect(cats.has(e.category)).toBe(true);
      expect(e.name.length).toBeGreaterThan(0);
      expect(e.term.length).toBeGreaterThan(0);
    }
  });

  it("trouve un élément à partir d'une description", () => {
    expect(searchCatalog("le menu du bas avec les icônes")[0].key).toBe("tabbar");
    expect(searchCatalog("petite étiquette de filtre")[0].key).toBe("chip");
    expect(searchCatalog("photo de profil ronde")[0].key).toBe("avatar");
    expect(searchCatalog("chercher")[0].key).toBe("search");
    expect(searchCatalog("Bottom navigation")[0].key).toBe("tabbar");
    expect(searchCatalog("zzzz")).toEqual([]);
    expect(searchCatalog("")).toHaveLength(CATALOG.length);
  });

  it("ne référence que des tokens existants", () => {
    const t = new TokenPicker(blankDesign().tokens);
    expect(t.color("primary", "#000")).toBe("color.primary");
    expect(t.color("absente", "#000")).toBe("#000");
    expect(t.space(99)).toBe(396);
    expect(t.font("nope")).toBeUndefined();
  });
});

describe("préréglages de style", () => {
  it("chaque préréglage donne un design valide", () => {
    for (const p of PRESETS) {
      const d = addAll(blankDesign());
      d.tokens = applyPreset(d.tokens, p);
      expect(validateDesign(d).issues, p.id).toEqual([]);
    }
  });

  it("garde les tokens propres au design (rien de posé ne casse)", () => {
    const d = shopyline();
    for (const p of PRESETS) {
      const next = { ...d, tokens: applyPreset(d.tokens, p) };
      expect(validateDesign(next).issues, p.id).toEqual([]);
      expect(next.tokens.color.primary).toBe(p.tokens.color.primary);
    }
  });

  it("retire les couleurs sombres d'un préréglage qui n'en a pas", () => {
    const minimal = applyPreset(blankDesign().tokens, PRESETS[0]);
    expect(minimal.dark).toBeDefined();
    const dark = applyPreset(minimal, PRESETS.find((p) => p.id === "dark-premium")!);
    expect(dark.dark).toBeUndefined();
  });
});
