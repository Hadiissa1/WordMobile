import { describe, expect, it } from "vitest";
import { blankDesign } from "../src/model/blank";
import { flowIssues, iconOf, screenLinks } from "../src/model/links";
import { missingLinks } from "../src/model/pages";
import { TARGETS } from "../src/model/targets";
import { TEMPLATES } from "../src/model/templates";
import { walk } from "../src/model/tree";
import type { Tokens } from "../src/model/types";
import { ICON_NAMES } from "../src/render/icons";
import { validateDesign } from "../src/validator";

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
/** Couples texte / fond qu'utilisent les modèles. */
const PAIRS = [
  ["text", "surface"], ["text", "background"], ["text", "tint"], ["muted", "surface"], ["muted", "background"],
  ["primary", "surface"], ["primary", "background"], ["primary", "tint"], ["onPrimary", "primary"], ["success", "surface"], ["success", "background"],
];
const palette = (t: Tokens, dark: boolean) => (dark ? { ...t.color, ...t.dark?.color } : t.color);

describe("modèles de départ", () => {
  it("ont chacun un id, un nom et un thème différents", () => {
    for (const pick of [(t: (typeof TEMPLATES)[number]) => t.id, (t: (typeof TEMPLATES)[number]) => t.name, (t: (typeof TEMPLATES)[number]) => t.make().tokens.color.primary]) {
      expect(new Set(TEMPLATES.map(pick)).size).toBe(TEMPLATES.length);
    }
  });

  describe.each(TEMPLATES.map((t) => [t.name, t] as const))("%s", (_name, t) => {
    const design = t.make("pixel-8");

    it("est valide, sur l'appareil demandé, avec au moins quatre écrans", () => {
      expect(validateDesign(design)).toEqual({ ok: true, issues: [] });
      expect(design.screens.length).toBeGreaterThanOrEqual(4);
      expect(new Set(design.screens.map((s) => s.device))).toEqual(new Set(["pixel-8"]));
    });

    it("se parcourt en entier : tout écran est atteint, aucun n'est une impasse", () => {
      expect(flowIssues(design).map((i) => `${i.screen.id} ${i.kind}`)).toEqual([]);
      for (const s of design.screens) for (const l of screenLinks(s.root)) if (l.tab === undefined) expect(l.to, `${s.id}/${l.el.id}`).not.toBe(s.id);
    });

    it("n'a rien qui se touche sans effet", () => {
      expect(missingLinks(design).map((m) => `${m.screen.id} ${m.label}`)).toEqual([]);
    });

    it("n'utilise que des icônes dessinées", () => {
      const unknown = new Set<string>();
      for (const s of design.screens)
        walk(s.root, (el) => {
          const names = el.type === "icon" ? [el.name] : el.type === "button" && el.icon ? [el.icon] : el.type === "tabbar" ? el.tabs.map((x) => x.icon) : el.type === "header" ? (el.actions ?? []) : [];
          for (const x of names) {
            const n = typeof x === "string" ? x : x && iconOf(x);
            if (n && !ICON_NAMES.includes(n) && n !== "bag") unknown.add(n);
          }
        });
      expect([...unknown]).toEqual([]);
    });

    it.each([false, true])("reste lisible (contraste 4,5 au moins, sombre : %s)", (dark) => {
      const c = palette(design.tokens, dark);
      const bad = PAIRS.map(([a, b]) => [`${a} sur ${b}`, contrast(c[a], c[b])] as const).filter(([, r]) => r < 4.5);
      expect(bad).toEqual([]);
    });
  });
});

describe("langages du projet", () => {
  it.each(TARGETS.map((t) => [t.id]))("%s est accepté par le validateur", (target) => {
    expect(validateDesign({ ...blankDesign(), target }).ok).toBe(true);
  });
});
