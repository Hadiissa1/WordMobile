import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { applyProposal } from "../src/model/ai";
import { briefText } from "../src/model/brief";
import { restoreScreen } from "../src/model/history";
import { flowIssues, pruneLinks, renameTarget, screenLinks } from "../src/model/links";
import { createPages, missingLinks } from "../src/model/pages";
import { buildScenario } from "../src/model/scenario";
import { createStates, expectedStates, isListed, neededStates, statesOf, withoutScreen, type StateKind } from "../src/model/states";
import { TEMPLATES } from "../src/model/templates";
import { findById, walk } from "../src/model/tree";
import type { Design, Element, Screen } from "../src/model/types";
import { countAt } from "../src/render/CountUp";
import { App } from "../src/ui/App";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

const all = (d: Design) => createStates(d, neededStates(d).map((n) => ({ screenId: n.screen.id, kind: n.kind })));
/** La boutique d'exemple avec toutes ses pages (panier, paiement, catalogue...). */
const shop = () => createPages(shopyline()).design;
const named = (d: Design, name: string) => d.screens.find((s) => s.name === name)!;
const texts = (el: Element) => {
  const out: string[] = [];
  walk(el, (e) => void (e.type === "text" && out.push(e.content)));
  return out;
};
const make = (d: Design, s: Screen, kind: StateKind) => {
  const r = createStates(d, [{ screenId: s.id, kind }]);
  expect(validateDesign(r.design)).toMatchObject({ ok: true });
  return { ...r, state: r.added[0] };
};

describe("repérer les états manquants", () => {
  const kinds = (d: Design, name: string) => Object.keys(expectedStates(named(d, name)));
  it("selon ce que montre l'écran", () => {
    const d = shop();
    expect(kinds(d, "Panier")).toEqual(["loading", "empty", "error"]);
    expect(kinds(d, "Sneakers Urban")).toEqual(["loading", "error"]);
    expect(kinds(d, "Accueil")).toEqual(["loading", "error"]);
    expect(kinds(d, "Connexion")).toEqual(["error"]);
    expect(kinds(d, "Paramètres")).toEqual([]);
    expect(kinds(d, "Paiement confirmé")).toEqual([]);
  });

  it("n'en redemande pas une fois créés, et un état n'a pas d'états", () => {
    const r = all(shop());
    expect(r.added.length).toBeGreaterThan(20);
    expect(neededStates(r.design)).toEqual([]);
    expect(all(r.design).design).toBe(r.design);
  });
});

describe("créer les états", () => {
  it.each([["ShopyLine", shop], ...TEMPLATES.map((t) => [t.name, () => t.make()] as const)] as [string, () => Design][])("%s : valides, rangés après leur écran, sans rien changer d'autre", (_, build) => {
    const d = build();
    const before = structuredClone(d);
    const r = all(d);
    expect(d).toEqual(before);
    expect(r.added.length).toBeGreaterThan(0);
    expect(validateDesign(r.design)).toMatchObject({ ok: true });
    expect(r.design.screens.filter((s) => !s.state)).toEqual(before.screens);
    r.design.screens.forEach((s, i) => s.state && expect([s.state.of, r.design.screens[i - 1].state?.of]).toContain(r.design.screens[i - 1].state?.of ?? r.design.screens[i - 1].id));
    // Les états ne changent ni le parcours, ni le scénario, ni les pages à créer.
    expect(flowIssues(r.design)).toEqual(flowIssues(d));
    expect(buildScenario(r.design, "essential").map((s) => s.to)).toEqual(buildScenario(d, "essential").map((s) => s.to));
    // Les autres couleurs et rythmes ne bougent pas.
    expect(r.design.tokens).toMatchObject(before.tokens);
  });

  it("chargement : la même mise en page, sans texte ni donnée, qui pulse", () => {
    const d = shop();
    const base = named(d, "Panier");
    const { state, design } = make(d, base, "loading");
    expect(state).toMatchObject({ id: `${base.id}-loading`, name: "Panier · chargement", state: { of: base.id, kind: "loading" } });
    expect(texts(state.root)).toEqual([]);
    const ids = (root: Element) => {
      const out: string[] = [];
      walk(root, (e) => void out.push(e.id));
      return out;
    };
    expect(ids(state.root)).toEqual(ids(base.root));
    expect(findById(state.root, "top")).toMatchObject({ type: "header", title: "Panier" });
    expect(design.tokens.motion!.pulse).toEqual({ duration: 800, easing: "ease-in-out" });
    expect(findById(state.root, "content")!.motion).toEqual({ loop: { effect: "pulse", timing: "motion.pulse" } });
  });

  it("vide : un message et une sortie, sans total ni paiement", () => {
    const d = shop();
    const { state } = make(d, named(d, "Panier"), "empty");
    expect(texts(state.root)).toEqual(["Votre panier est vide", "Ajoutez un produit pour commencer."]);
    expect(JSON.stringify(state.root)).not.toMatch(/Payer|Passer commande|€/);
    expect(screenLinks(state.root).some((l) => l.el.id === "empty-cta" && l.to !== null)).toBe(true);
    expect(missingLinks({ ...d, screens: [state] })).toEqual([]);
  });

  it("erreur de chargement : « Réessayer » ramène à l'écran", () => {
    const d = shop();
    const base = named(d, "Panier");
    const { state } = make(d, base, "error");
    expect(texts(state.root)[0]).toBe("Chargement impossible");
    expect(findById(state.root, "retry")).toMatchObject({ action: { navigate: base.id, transition: "none" } });
  });

  it("erreur d'un formulaire : les champs restent, un message lisible s'ajoute", () => {
    const d = shop();
    const login = named(d, "Connexion");
    const { state, design } = make(d, login, "error");
    expect(texts(state.root)).toEqual(expect.arrayContaining([...texts(login.root), "E-mail ou mot de passe incorrect."]));
    expect(design.tokens.color.danger).toMatch(/^#/);
    expect(design.tokens.dark!.color.danger).toMatch(/^#/);
  });
});

describe("le design garde ses états justes", () => {
  const setup = () => {
    const d = shop();
    const cart = named(d, "Panier");
    return { cart, d: createStates(d, [{ screenId: cart.id, kind: "empty" }]).design };
  };

  it("quand leur écran change d'id ou disparaît", () => {
    const { d, cart } = setup();
    const renamed = renameTarget({ ...d, screens: d.screens.map((s) => (s.id === cart.id ? { ...s, id: "basket" } : s)) }, cart.id, "basket");
    expect(statesOf(renamed, "basket").empty).toBeDefined();
    expect(validateDesign(renamed)).toMatchObject({ ok: true });
    const without = pruneLinks(withoutScreen(d, cart.id)).design;
    expect(without.screens).toHaveLength(d.screens.length - 2);
    expect(validateDesign(without)).toMatchObject({ ok: true });
    // Retiré autrement (reprise d'une vieille version) : l'état devient un écran ordinaire.
    const alone = pruneLinks({ ...d, screens: d.screens.filter((s) => s.id !== cart.id) }).design;
    expect(alone.screens.find((s) => s.id === `${cart.id}-empty`)).not.toHaveProperty("state");
    expect(validateDesign(alone)).toMatchObject({ ok: true });
  });

  it("quand on reprend un ancien écran", () => {
    const { d, cart } = setup();
    const at = (id: string) => d.screens.findIndex((s) => s.id === id);
    const empty = d.screens[at(`${cart.id}-empty`)];
    expect(restoreScreen(d, at(empty.id), { screen: cart, tokens: d.tokens }).design.screens[at(empty.id)].state).toEqual(empty.state);
    expect(restoreScreen(d, at(cart.id), { screen: empty, tokens: d.tokens }).design.screens[at(cart.id)]).not.toHaveProperty("state");
  });

  it("dans les listes d'écrans et le message à Claude Code", () => {
    const { d, cart } = setup();
    const empty = statesOf(d, cart.id).empty!;
    expect(isListed(d.screens[0], empty)).toBe(false);
    expect(isListed(cart, empty)).toBe(true);
    expect(isListed(empty, empty)).toBe(true);
    expect(briefText(d, null)).toContain(`  - état vide de \`${cart.id}\` : \`${empty.id}\``);
  });

  it("quand l'IA le dessine : rangé avec son écran, ou à part si la place est prise", () => {
    const { d, cart } = setup();
    const p = { tokens: {}, changes: [], screen: { ...cart, id: "nouveau", name: "Nouveau" } };
    const r = applyProposal(d, p as never, { of: cart.id, kind: "loading" });
    if (!r.ok) throw new Error(r.reason);
    expect(r.design.screens[r.screen]).toMatchObject({ id: `${cart.id}-loading`, name: "Panier · chargement", state: { of: cart.id, kind: "loading" } });
    const taken = applyProposal(d, p as never, { of: cart.id, kind: "empty" });
    if (!taken.ok) throw new Error(taken.reason);
    expect(taken.design.screens.at(-1)).toMatchObject({ id: "nouveau" });
    expect(taken.design.screens.at(-1)).not.toHaveProperty("state");
  });

  it("un « Réessayer » dessiné à la main dans un état ramène à son écran", () => {
    const { d, cart } = setup();
    const empty = statesOf(d, cart.id).empty!;
    empty.root = { id: "page", type: "column", children: [{ id: "again", type: "button", label: "Réessayer" }] };
    expect(createPages(d, { screenId: empty.id, elementId: "again" }).design.screens.find((s) => s.id === empty.id)!.root).toMatchObject({ children: [{ action: { navigate: cart.id } }] });
  });
});

describe("nombre qui défile", () => {
  it("garde le format du texte", () => {
    expect(countAt("59,90 €", 0)).toBe("0,00 €");
    expect(countAt("59,90 €", 0.5)).toBe("29,95 €");
    expect(countAt("1 280 visites", 0.5)).toBe("640 visites");
    expect(countAt("1 280 visites", 0.9)).toBe("1 152 visites");
    expect(countAt("$1,299.00", 0.1)).toBe("$129.90");
    expect(countAt("1 280 visites", 1)).toBe("1 280 visites");
    expect(countAt("Bonjour", 0)).toBe("Bonjour");
  });
});

describe("outil États", () => {
  beforeEach(() => localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shop(), link: null })));
  const open = async () => {
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "États" }));
  };
  const nav = () => within(screen.getByLabelText("Écrans")).getAllByRole("button").map((b) => b.textContent);

  it("crée un état, l'affiche, revient, et s'annule", async () => {
    await open();
    const before = nav();
    fireEvent.click(screen.getByRole("button", { name: "Créer l'état chargement" }));
    expect(nav()).toEqual([before[0], "Accueil · chargement", ...before.slice(1)]);
    expect(document.querySelector(".wm-loop-pulse")).not.toBeNull();
    expect(document.querySelector(".wm-empty-container")).toBeNull();
    fireEvent.click(within(screen.getByLabelText("États de l'écran")).getAllByRole("button", { name: "Voir" })[0]);
    expect(document.querySelector(".wm-loop-pulse")).toBeNull();
    fireEvent.click(within(screen.getByLabelText("Écrans")).getByRole("button", { name: "Connexion" }));
    expect(nav()).toEqual(before);
    act(() => void fireEvent.keyDown(window, { key: "z", ctrlKey: true }));
    expect(screen.getByRole("button", { name: "Créer l'état chargement" })).toBeTruthy();
  });

  it("crée tous les états manquants d'un coup", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Créer tous les états manquants/ }));
    expect(screen.getByText("Aucun état ne manque.")).toBeTruthy();
    await screen.findByText(/Design valide/);
    act(() => void fireEvent.keyDown(window, { key: "z", ctrlKey: true }));
    expect(screen.getByRole("button", { name: /Créer tous les états manquants/ })).toBeTruthy();
  });

  it("annonce les états supprimés avec leur écran", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Créer l'état chargement" }));
    fireEvent.click(within(screen.getByLabelText("États de l'écran")).getAllByRole("button", { name: "Voir" })[0]);
    fireEvent.click(screen.getByRole("tab", { name: "Style" }));
    fireEvent.click(screen.getByRole("button", { name: /Supprimer cet écran|Supprimer l'écran/ }));
    expect(screen.getByRole("alertdialog").textContent).toContain("Son état sera supprimé aussi.");
  });
});
