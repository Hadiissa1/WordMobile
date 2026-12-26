import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { contrast, parseColor } from "../src/check/color";
import { CODE_TARGETS, generateProject } from "../src/codegen";
import { applyPageRecipe, applyRecipe, PAGE_RECIPES, RECIPES, suits } from "../src/model/library";
import { applyPreset, PRESETS } from "../src/model/presets";
import { TEMPLATES } from "../src/model/templates";
import { findById, walk } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import { Auth, readAuthConfig } from "../src/auth/session";
import { App } from "../src/ui/App";
import { loadValidator, validateDesign } from "../src/validator";
import { startBlank } from "./helpers";

beforeAll(async () => {
  await loadValidator();
});

const shop = () => TEMPLATES.find((t) => t.id === "ecommerce")!.make("iphone-15");
const all = (root: Element) => {
  const list: Element[] = [];
  walk(root, (el) => void list.push(el));
  return list;
};
const motionOf = (d: Design, id: string) => findById(d.screens[0].root, id)?.motion as Record<string, unknown> | undefined;

describe("bibliothèque", () => {
  it("chaque animation de page donne un design valide, pour les 14 modèles", () => {
    for (const t of TEMPLATES) for (const r of PAGE_RECIPES) {
      const next = applyPageRecipe(t.make("iphone-15"), r);
      expect(validateDesign(next).issues, `${t.id} ${r.id}`).toEqual([]);
    }
  });

  it("chaque animation d'élément est valide partout où elle est proposée", () => {
    for (const r of RECIPES) {
      let used = 0;
      const design = shop();
      for (const el of all(design.screens[0].root)) {
        if (!suits(r, el)) continue;
        used++;
        expect(validateDesign(applyRecipe(design, 0, el.id, r)).issues, `${r.id} ${el.id}`).toEqual([]);
      }
      expect(used, r.id).toBeGreaterThan(0);
    }
  });

  it("anime les parties de la page, pas la barre du haut ni le menu, et « Sans animation » retire tout", () => {
    const [calm, none] = [PAGE_RECIPES[0], PAGE_RECIPES.at(-1)!];
    const next = applyPageRecipe(shop(), calm, 0);
    const els = all(next.screens[0].root);
    expect(els.filter((e) => e.motion?.enter).length).toBeGreaterThan(3);
    expect(els.filter((e) => (e.type === "header" || e.type === "tabbar") && e.motion)).toEqual([]);
    expect(next.screens[1]).toEqual(shop().screens[1]);
    // Deux fois la même : rien ne s'accumule.
    expect(applyPageRecipe(next, calm, 0)).toEqual(next);
    expect(all(applyPageRecipe(next, none, 0).screens[0].root).some((e) => e.motion)).toBe(false);
  });

  it("le code des quatre langages joue les nouvelles animations", () => {
    const id = "30-sur-la-rentree";
    const flip = applyRecipe(shop(), 0, id, RECIPES.find((r) => r.id === "bascule")!);
    const card = all(shop().screens[0].root).find((e) => e.type === "card")!.id;
    const design = applyRecipe(flip, 0, card, RECIPES.find((r) => r.id === "flotte")!);
    expect(motionOf(design, card)?.loop).toEqual({ effect: "float", timing: "motion.breath" });
    for (const { id: target } of CODE_TARGETS) {
      const code = generateProject(design, target).files.filter((f) => f.screenId).map((f) => f.content).join("\n");
      expect(code, target).toMatch(/flipIn|FlipIn/);
      expect(code, target).toMatch(/<Floating|Floating\(|\.floating\(/);
    }
  });

  it("tous les styles se lisent bien, en clair et en sombre, même sur un modèle déjà coloré", () => {
    for (const p of PRESETS.slice(4)) {
      const { color, dark } = applyPreset(shop().tokens, p);
      for (const c of [color, { ...color, ...dark?.color }])
        for (const [ink, paper] of [["onPrimary", "primary"], ["text", "background"], ["text", "surface"], ["muted", "background"], ["muted", "surface"], ["primary", "surface"], ["primary", "tint"], ["text", "tint"]])
          expect(contrast(parseColor(c[ink])!, parseColor(c[paper])!), `${p.name} : ${ink} sur ${paper}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("s'ouvre à gauche, s'applique d'un clic et s'annule", async () => {
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    startBlank();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Idées" }));
    fireEvent.click(screen.getByRole("tab", { name: "Styles" }));
    fireEvent.click(screen.getByRole("button", { name: /Forêt/ }));
    const saved = () => (JSON.parse(localStorage.getItem("wordmobile.draft.v1") ?? "null") as { design: Design } | null)?.design.tokens.color.primary;
    await waitFor(() => expect(saved()).toBe("#2F6B3C"));
    fireEvent.click(screen.getByRole("button", { name: /^Annuler/ }));
    await waitFor(() => expect(saved()).toBe("#2563EB"));
  });
});
