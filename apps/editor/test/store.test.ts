import { describe, expect, it } from "vitest";
import { blankDesign } from "../src/model/blank";
import { HISTORY_LIMIT, initialState, reducer } from "../src/model/store";
import type { Design } from "../src/model/types";

const named = (d: Design, project: string): Design => ({ ...d, project });

describe("annuler / rétablir", () => {
  it("annule et rétablit chaque modification", () => {
    const d0 = blankDesign();
    let s = initialState(d0);
    s = reducer(s, { type: "edit", design: named(d0, "un") });
    s = reducer(s, { type: "edit", design: named(s.design, "deux") });
    expect(s.past).toHaveLength(2);
    s = reducer(s, { type: "undo" });
    expect(s.design.project).toBe("un");
    s = reducer(s, { type: "undo" });
    expect(s.design).toBe(d0);
    expect(reducer(s, { type: "undo" })).toBe(s);
    s = reducer(s, { type: "redo" });
    s = reducer(s, { type: "redo" });
    expect(s.design.project).toBe("deux");
    expect(reducer(s, { type: "redo" })).toBe(s);
  });

  it("une nouvelle modification efface ce qui pouvait être rétabli", () => {
    let s = initialState(blankDesign());
    s = reducer(s, { type: "edit", design: named(s.design, "un") });
    s = reducer(s, { type: "undo" });
    s = reducer(s, { type: "edit", design: named(s.design, "autre") });
    expect(s.future).toHaveLength(0);
  });

  it("regroupe les frappes dans le même champ en une seule étape", () => {
    let s = initialState(blankDesign());
    for (const p of ["B", "Bo", "Bon", "Bonj"]) s = reducer(s, { type: "edit", design: named(s.design, p), mergeKey: "project" });
    expect(s.past).toHaveLength(1);
    // Changer de champ ou sélectionner ferme le regroupement.
    s = reducer(s, { type: "select", id: null });
    s = reducer(s, { type: "edit", design: named(s.design, "Bonjour"), mergeKey: "project" });
    expect(s.past).toHaveLength(2);
    s = reducer(s, { type: "undo" });
    expect(s.design.project).toBe("Bonj");
  });

  it("limite la taille de l'historique", () => {
    let s = initialState(blankDesign());
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) s = reducer(s, { type: "edit", design: named(s.design, `v${i}`) });
    expect(s.past).toHaveLength(HISTORY_LIMIT);
  });

  it("garde l'écran courant dans les limites", () => {
    const d = blankDesign();
    const two: Design = { ...d, screens: [...d.screens, { ...d.screens[0], id: "screen-2" }] };
    let s = reducer(initialState(d), { type: "edit", design: two, screen: 1 });
    expect(s.screen).toBe(1);
    s = reducer(s, { type: "undo" });
    expect(s.screen).toBe(0);
    s = reducer(s, { type: "screen", index: 99 });
    expect(s.screen).toBe(0);
  });

  it("ouvrir un design efface l'historique", () => {
    let s = reducer(initialState(blankDesign()), { type: "edit", design: named(blankDesign(), "x") });
    s = reducer(s, { type: "load", design: blankDesign("autre") });
    expect(s.past).toHaveLength(0);
    expect(s.design.project).toBe("autre");
  });
});
