import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contrast, darkColors, missingDark, parseColor, readable, toHex } from "../src/check/color";
import { applyFix } from "../src/check/fix";
import { inspect, type Box, type Probe } from "../src/check/inspect";
import { checkScreen, checkTheme, enlarged, setupsOf, SIZES, type Fix } from "../src/check/rules";
import { TEMPLATES } from "../src/model/templates";
import { findById } from "../src/model/tree";
import type { Design, Element, Tokens } from "../src/model/types";
import { ScreenView } from "../src/render/Renderer";
import { App } from "../src/ui/App";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

const ratio = (a: string, b: string) => contrast(parseColor(a)!, parseColor(b)!);
const page = (...children: unknown[]): Element => ({ id: "page", type: "column", children }) as unknown as Element;

/** Un design d'un seul écran, avec le thème de l'exemple. */
function designOf(root: Element, tokens: Tokens = shopyline().tokens): Design {
  return { ...shopyline(), tokens, screens: [{ id: "s", name: "Essai", device: "iphone-15", root }] };
}
const box = (id: string, parent: string | null, [x, y, w, h]: number[], spills = false): Box => ({ id, parent, x, y, w, h, spills });
/** Vérifie avec des boîtes données : jsdom ne met rien en page. */
function check(design: Design, boxes: (size: { width: number; height: number }, large: boolean) => Box[] = () => []) {
  const [s] = design.screens;
  return checkScreen(
    s,
    design.tokens,
    setupsOf(s, design.tokens).map((setup) => {
      const { container, unmount } = render(<ScreenView root={s.root} tokens={setup.large ? enlarged(design.tokens) : design.tokens} theme={setup.theme} />);
      const probe: Probe = { inks: inspect(container.querySelector<HTMLElement>(".wm-screen")!).inks, boxes: boxes(SIZES.find((x) => x.id === setup.size)!, setup.large) };
      unmount();
      return { setup, probe };
    }),
  );
}
const colorFixes = (d: Design) => check(d).flatMap((f) => (f.fix?.do === "color" ? [f.fix] : []));

describe("couleurs", () => {
  it("calcule le contraste comme WCAG", () => {
    expect(ratio("#000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(ratio("#767676", "#FFFFFF")).toBeCloseTo(4.54, 2);
    expect(parseColor("rgba(255, 0, 0, 0.5)")).toEqual([255, 0, 0, 0.5]);
    expect(parseColor("#11223380")![3]).toBeCloseTo(0.5, 2);
    expect(parseColor("rouge")).toBeNull();
  });

  it("trouve la couleur lisible la plus proche, de la même teinte", () => {
    const next = readable("#FF6B00", "#FFFFFF", 4.5)!;
    expect(ratio(next, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(ratio(next, "#FFFFFF")).toBeLessThan(5);
    expect(readable("#111827", "#FFFFFF", 4.5)).toBe("#111827");
    // Rien n'atteint 21 sur un gris moyen.
    expect(readable("#FF6B00", "#808080", 21)).toBeNull();
  });

  it("complète un mode sombre sans toucher à ce qui est déjà choisi", () => {
    const { tokens } = shopyline();
    expect(missingDark(tokens)).toEqual(["border"]);
    const colors = darkColors(tokens);
    expect(Object.keys(colors).sort()).toEqual(["border", "muted"]);
    expect(ratio(colors.muted, "#1F2937")).toBeGreaterThanOrEqual(4.5);
    // Une bordure se devine sans trancher.
    expect(ratio(colors.border, "#1F2937")).toBeGreaterThan(1.2);
    expect(ratio(colors.border, "#1F2937")).toBeLessThan(3);
  });

  it.each(TEMPLATES.map((t) => [t.name, t] as const))("crée un mode sombre lisible pour « %s »", (_n, t) => {
    const { dark: _, ...light } = t.make().tokens;
    const c = { ...light.color, ...darkColors(light) };
    for (const [ink, under] of [["text", "surface"], ["text", "background"], ["muted", "surface"], ["onPrimary", "primary"]]) expect(ratio(c[ink], c[under]), `${ink} sur ${under}`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(c.surface, "#000000")).toBeGreaterThan(ratio(c.background, "#000000"));
    expect(ratio(c.surface, "#FFFFFF")).toBeGreaterThan(10);
  });
});

describe("contraste d'un écran", () => {
  it("lit les vraies couleurs, y compris celles par défaut, dans les deux thèmes", () => {
    const d = designOf(page({ id: "ok", type: "button", label: "Payer" }, { id: "t", type: "text", content: "Bonjour" }));
    expect(check(d).map((f) => [f.kind, f.theme, f.ids])).toEqual([
      ["contrast", "light", ["ok"]],
      ["contrast", "dark", ["ok"]],
    ]);
  });

  it("tient compte des transparences, sans proposer de changer un token pour elles", () => {
    const [f, ...rest] = check(designOf(page({ id: "t", type: "text", content: "Pâle", style: { opacity: 0.4 } })));
    expect(f).toMatchObject({ kind: "contrast", theme: "light", ids: ["t"] });
    expect(f.fix).toBeUndefined();
    expect(rest.every((x) => !x.fix)).toBe(true);
  });

  it("demande moins à un grand titre, et regroupe ce qui a la même cause", () => {
    const gray = { ...shopyline().tokens, dark: undefined, color: { ...shopyline().tokens.color, muted: "#8A8A8A" } } as Tokens;
    const text = (id: string, variant: string) => ({ id, type: "text", content: "Abc", variant, style: { color: "color.muted" } });
    const found = check(designOf(page(text("grand", "font.title"), text("a", "font.body"), text("b", "font.body")), gray));
    expect(found.map((f) => f.ids)).toEqual([["a", "b"]]);
    expect(found[0].fix).toMatchObject({ do: "color", token: "muted", theme: "light" });
  });

  it("ne propose pas une couleur écrite en dur comme token", () => {
    const d = designOf(page({ id: "t", type: "text", content: "Fixe", style: { color: "#6B7280", bg: "#666666" } }));
    expect(colorFixes(d)).toEqual([]);
  });

  it("ne déplace pas le problème : en sombre, l'orange sert aussi aux prix", () => {
    const d = designOf(page({ id: "ok", type: "button", label: "Payer" }, { id: "prix", type: "text", content: "59 €", style: { color: "color.primary" } }));
    expect(colorFixes(d)).toContainEqual(expect.objectContaining({ theme: "dark", token: "onPrimary" }));
  });

  it("les corrections proposées suffisent, et le design reste valide", { timeout: 20_000 }, () => {
    let d = shopyline();
    for (let turn = 0; turn < 12; turn++) {
      const fixes = d.screens.flatMap((s) => colorFixes({ ...d, screens: [s] }));
      if (!fixes.length) break;
      d = applyFix(d, 0, fixes[0]);
    }
    expect(d.screens.flatMap((s) => check({ ...d, screens: [s] }).filter((f) => f.kind === "contrast"))).toEqual([]);
    expect(validateDesign(d)).toEqual({ ok: true, issues: [] });
  });

  it("corriger le clair ne change pas le sombre", () => {
    const d = applyFix(shopyline(), 0, { do: "color", theme: "light", token: "primary", from: "#FF6B00", to: "#C75300" });
    expect(d.tokens.color.primary).toBe("#C75300");
    expect(d.tokens.dark!.color.primary).toBe("#FF6B00");
  });
});

describe("tailles d'écran", () => {
  const wide = page({ id: "photo", type: "image", alt: "Photo", style: { width: 370 } }, { id: "bas", type: "text", content: "Bas" });
  const layout = (size: { width: number; height: number }) => [box("page", null, [0, 0, size.width, size.height]), box("photo", "page", [0, 0, 370, 600]), box("bas", "page", [0, 640, 200, 20])];
  const cuts = (d: Design, l = layout as Parameters<typeof check>[1]) => check(d, l).filter((f) => f.kind === "cut");

  it("dit ce qui dépasse et sur quels téléphones", () => {
    const [x, y] = cuts(designOf(wide));
    expect(x).toMatchObject({ ids: ["photo"], fix: { do: "fill", id: "photo" } });
    expect(x.text).toBe("Dépasse à droite de son conteneur, sur Petit Android.");
    expect(y).toMatchObject({ ids: ["bas"], fix: { do: "scroll", id: "page" } });
    expect(y.setups!.filter((s) => !s.large).map((s) => s.size)).toEqual(["small"]);
  });

  it("ne dit rien de ce qui défile, ni ne propose de faire défiler une barre d'onglets", () => {
    expect(cuts(designOf({ ...wide, scroll: true } as Element)).map((f) => f.ids)).toEqual([["photo"]]);
    const tabs = { id: "tabs", type: "tabbar", tabs: [{ label: "A", icon: "home" }, { label: "B", icon: "user" }] };
    const d = designOf(page(...(wide as Element & { children: Element[] }).children, tabs));
    expect(cuts(d).find((f) => f.ids[0] === "bas")!.fix).toBeUndefined();
  });

  it("signale à part ce qui ne casse qu'avec le texte agrandi", () => {
    const found = cuts(designOf(page({ id: "t", type: "text", content: "Titre" })), (s, large) => [box("page", null, [0, 0, s.width, s.height]), box("t", "page", [0, 0, 100, 20], large)]);
    expect(found.map((f) => f.text)).toEqual(["Texte trop grand pour sa place, avec le texte agrandi."]);
  });
});

describe("toucher et lecteur d'écran", () => {
  const root = page(
    { id: "mini", type: "button", label: "Ok", variant: "secondary", style: { height: 30 } },
    { id: "coeur", type: "icon", name: "heart", action: { back: true } },
    { id: "decor", type: "icon", name: "star" },
    { id: "champ", type: "input", placeholder: "Votre nom" },
    { id: "photo", type: "image", alt: " " },
  );
  const boxes = () => [box("page", null, [0, 0, 393, 800]), box("mini", "page", [0, 0, 100, 44]), box("coeur", "page", [0, 50, 24, 24]), box("decor", "page", [0, 80, 24, 24]), box("champ", "page", [0, 110, 300, 44])];

  it("mesure les zones à toucher, puis les agrandit", () => {
    const d = designOf(root);
    const touch = check(d, boxes).filter((f) => f.kind === "touch");
    expect(touch.map((f) => f.ids[0])).toEqual(["mini", "coeur"]);
    const next = touch.reduce((x, f) => applyFix(x, 0, f.fix as Fix), d);
    expect(findById(next.screens[0].root, "mini")!.style).toEqual({ height: 44 });
    expect(findById(next.screens[0].root, "coeur")!.style).toEqual({ padding: 10 });
    expect(validateDesign(next)).toEqual({ ok: true, issues: [] });
  });

  it("conseille un nom à ce qu'un lecteur d'écran ne saurait pas dire", () => {
    const hints = check(designOf(root), boxes).filter((f) => f.kind === "reader");
    expect(hints.map((f) => [f.ids[0], f.level])).toEqual([["coeur", "hint"], ["champ", "hint"], ["photo", "hint"]]);
  });
});

describe("thème", () => {
  it("propose un mode sombre à un design qui n'en a pas, et rien à un thème complet", () => {
    const { dark: _, ...light } = shopyline().tokens;
    const [f] = checkTheme(light);
    expect(f.fix?.do).toBe("dark");
    const next = applyFix(designOf(page(), light), 0, f.fix!);
    expect(checkTheme(next.tokens)).toEqual([]);
    expect(validateDesign(next).ok).toBe(true);
    expect(toHex(parseColor(next.tokens.color.surface)!)).toBe("#FFFFFF");
  });
});

describe("onglet Vérifier", () => {
  beforeEach(() => localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: null })));
  afterEach(() => localStorage.clear());

  // jsdom affiche et mesure les écrans trois fois : long sur une machine chargée.
  it("montre cinq téléphones, trouve les problèmes et les corrige ; tout s'annule", { timeout: 40_000 }, async () => {
    const error = vi.spyOn(console, "error");
    render(<App />);
    fireEvent.click(screen.getByRole("tab", { name: "Vérifier" }));
    expect(document.querySelectorAll("[data-check]")).toHaveLength(5);
    await screen.findByText("4 problèmes à corriger sur cet écran.", undefined, { timeout: 12_000 });
    await screen.findByRole("button", { name: /5 problèmes/ }, { timeout: 12_000 });

    fireEvent.click(screen.getByRole("button", { name: "product-1-price, product-2-price, tabs" }));
    expect([...document.querySelectorAll("[data-check]")].map((e) => e.getAttribute("data-check"))).toEqual(["iphone-15 light", "iphone-15 dark"]);
    const [light, dark] = document.querySelectorAll<HTMLElement>("[data-check]");
    expect(light.querySelector('[data-wm-id="product-2-price"]')!.className).toContain("wm-flagged");
    expect(dark.querySelector('[data-wm-id="product-2-price"]')!.className).not.toContain("wm-flagged");

    const theme = within(document.querySelector<HTMLElement>(".check-panel")!);
    fireEvent.click(theme.getByRole("button", { name: "Créer les couleurs sombres" }));
    await screen.findByText("3 problèmes à corriger sur cet écran.", undefined, { timeout: 12_000 });
    expect(screen.queryByRole("button", { name: "Créer les couleurs sombres" })).toBeNull();
    fireEvent.click(screen.getByTitle("Annuler (Ctrl+Z)"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Créer les couleurs sombres" })).toBeTruthy(), { timeout: 12_000 });
    // Les écrans mesurés ont été retirés de la page.
    fireEvent.click(screen.getByRole("tab", { name: "Propriétés" }));
    await waitFor(() => expect(document.querySelector(".check-source")).toBeNull());
    expect(error).not.toHaveBeenCalled();
  });
});
