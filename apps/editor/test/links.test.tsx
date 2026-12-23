import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { applyProposal } from "../src/model/ai";
import { diffScreens, restoreScreen } from "../src/model/history";
import { flowIssues, goBack, keepExisting, linksTo, MAX_STACK, openScreen, openTab, pruneLinks, renameTarget, screenLinks, startFlow } from "../src/model/links";
import { findById, updateElement } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import { App } from "../src/ui/App";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

/** Accueil → Connexion par la bannière (du bas) et l'onglet Profil ; Connexion → retour. */
function linked(): Design {
  const d = shopyline();
  const [home, login] = d.screens;
  home.root = updateElement(home.root, "promo-cta", { action: { navigate: "login", transition: "modal" } });
  const tabs = findById(home.root, "tabs") as Extract<Element, { type: "tabbar" }>;
  home.root = updateElement(home.root, "tabs", { tabs: tabs.tabs.map((t, i) => (i === 3 ? { ...t, action: { navigate: "login" } } : t)) });
  login.root = updateElement(login.root, "signup", { action: { back: true } });
  return d;
}

describe("liens entre écrans", () => {
  it("se lisent dans l'ordre, bouton retour compris", () => {
    const d = linked();
    d.screens[0].root = updateElement(d.screens[0].root, "top", { back: true });
    expect(validateDesign(d).ok).toBe(true);
    expect(screenLinks(d.screens[0].root).map((l) => [l.el.id, l.to, l.transition, l.tab])).toEqual([
      ["top", null, "push", undefined],
      ["promo-cta", "login", "modal", undefined],
      ["tabs", "login", "none", 3],
    ]);
    expect(linksTo(d, "login")).toBe(2);
  });

  it("suivent un écran renommé et partent avec un écran supprimé", () => {
    const d = linked();
    const renamed = renameTarget({ ...d, screens: d.screens.map((s) => (s.id === "login" ? { ...s, id: "connexion" } : s)) }, "login", "connexion");
    expect(validateDesign(renamed).ok).toBe(true);
    expect(linksTo(renamed, "connexion")).toBe(2);
    const r = pruneLinks({ ...d, screens: [d.screens[0]] });
    expect(r.cut).toBe(2);
    expect(r.design.screens[0].root).toEqual(shopyline().screens[0].root);
    // Rien à retirer : le même objet, donc aucune modification.
    expect(pruneLinks(d)).toEqual({ design: d, cut: 0 });
    expect(pruneLinks(d).design).toBe(d);
  });

  it("restent en place quand l'IA restyle l'écran", () => {
    const d = linked();
    const element = structuredClone(shopyline().screens[0].root);
    const r = applyProposal(d, { tokens: {}, screen_id: "home", element, changes: [] });
    if (!r.ok) throw new Error(r.reason);
    expect(r.design.screens[0].root).toEqual(d.screens[0].root);
  });

  it("apparaissent dans l'historique ; un ancien écran perd ses liens morts", () => {
    const d = linked();
    const old = { screen: shopyline().screens[0], tokens: d.tokens };
    const now = { screen: d.screens[0], tokens: d.tokens };
    expect(diffScreens(old, now).elements.find((c) => c.id === "promo-cta")!.texts).toEqual(["au toucher : rien → ouvre login (monte depuis le bas)"]);
    const alone = { ...shopyline(), screens: [shopyline().screens[0]] };
    const r = restoreScreen(alone, 0, now);
    expect(r.cut).toBe(2);
    expect(validateDesign(r.design).ok).toBe(true);
  });

  it("signalent les écrans perdus et sans issue", () => {
    expect(flowIssues(shopyline())).toEqual([]);
    const d = linked();
    expect(flowIssues(d)).toEqual([]);
    d.screens[1].root = updateElement(d.screens[1].root, "signup", { action: undefined });
    d.screens.push({ ...shopyline().screens[1], id: "seul", name: "Seul" });
    expect(flowIssues(d).map((i) => [i.screen.id, i.kind])).toEqual([
      ["login", "stuck"],
      ["seul", "unreachable"],
    ]);
  });
});

describe("navigation simulée", () => {
  const path = (f: ReturnType<typeof startFlow>) => f.stack.map((s) => s.screenId);
  it("empile, revient, et un onglet repart de zéro", () => {
    let f = openScreen(startFlow("home"), "login", "modal");
    expect([path(f), f.arriving]).toEqual([["home", "login"], f.stack[1].key]);
    f = goBack(f);
    expect([path(f), f.leaving?.screenId, f.arriving]).toEqual([["home"], "login", null]);
    expect(goBack(f)).toBe(f);
    f = openTab(openScreen(f, "login", "push"), "login");
    expect(path(f)).toEqual(["login"]);
    expect(openTab(f, "login")).toBe(f);
  });

  it("reste bornée et oublie les écrans supprimés", () => {
    let f = startFlow("home");
    for (let i = 0; i < MAX_STACK + 10; i++) f = openScreen(f, i % 2 ? "home" : "login", "push");
    expect(f.stack).toHaveLength(MAX_STACK);
    expect(new Set(f.stack.map((s) => s.key)).size).toBe(MAX_STACK);
    const d = shopyline();
    expect(keepExisting(f, d)).toBe(f);
    expect(new Set(path(keepExisting(f, { ...d, screens: [d.screens[0]] })))).toEqual(new Set(["home"]));
    expect(path(keepExisting(startFlow("login"), { ...d, screens: [d.screens[0]] }))).toEqual(["home"]);
  });
});

describe("éditeur", () => {
  beforeEach(() => localStorage.clear());
  async function open(design: Design) {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design, link: null }));
    const { container } = render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
    return container;
  }
  const el = (c: Element | HTMLElement, id: string) => (c as HTMLElement).querySelector(`[data-wm-id="${id}"]`)!;
  const shown = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-flow-screen]")!;
  const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
  const path = () => within(screen.getByRole("list", { name: "Chemin suivi" })).getAllByRole("listitem").map((n) => n.textContent);

  it("relie un bouton et un onglet, puis parcourt les écrans", async () => {
    const c = await open(shopyline());
    fireEvent.click(el(c, "promo-cta"));
    fireEvent.change(screen.getByLabelText("Ouvrir l'écran"), { target: { value: "login" } });
    fireEvent.change(screen.getByLabelText("Transition"), { target: { value: "fade" } });
    fireEvent.click(el(c, "tabs"));
    fireEvent.change(screen.getByLabelText("Onglet « Accueil » : ouvrir"), { target: { value: "home" } });
    expect(screen.getByText(/Design valide/)).toBeTruthy();

    tab("Parcours");
    expect(screen.getByRole("list", { name: "À vérifier" }).textContent).toContain("Connexion : on ne peut pas en repartir");
    fireEvent.click(el(shown(c), "promo-cta"));
    expect(shown(c).dataset.flowScreen).toBe("login");
    expect(shown(c).className).toContain("flow-enter-fade");
    expect(path()).toEqual(["Accueil", "Connexion"]);

    // Une zone sans lien : les zones reliées s'éclairent, on reste là.
    fireEvent.click(el(shown(c), "title"));
    expect(c.querySelector(".flow-hint")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "← Écran précédent" }));
    expect(path()).toEqual(["Accueil"]);
    expect(c.querySelector(".flow-leave-fade")).toBeTruthy();
    await act(() => new Promise((r) => setTimeout(r, 350)));
    expect(c.querySelector(".flow-leave-fade")).toBeNull();
    // L'écran retrouvé ne rejoue pas son arrivée.
    expect(shown(c).className).not.toContain("flow-enter");
  });

  it("revient au clavier, et dit quand il n'y a rien avant", async () => {
    const c = await open(linked());
    tab("Parcours");
    fireEvent.keyDown(el(shown(c), "promo-cta"), { key: "Enter" });
    expect(path()).toEqual(["Accueil", "Connexion"]);
    fireEvent.keyDown(el(shown(c), "signup"), { key: "Enter" });
    expect(path()).toEqual(["Accueil"]);
    fireEvent.click(within(shown(c)).getByText("Profil"));
    expect(path()).toEqual(["Connexion"]);
    fireEvent.click(el(shown(c), "signup"));
    expect(screen.getByText(/Rien avant cet écran/)).toBeTruthy();
    // Suppr n'efface rien pendant le parcours.
    fireEvent.keyDown(window, { key: "Delete" });
    expect(el(shown(c), "signup")).toBeTruthy();
  });

  it("annonce les liens perdus avec un écran supprimé, et les retrouve en annulant", async () => {
    const c = await open(linked());
    fireEvent.click(screen.getByRole("button", { name: "Connexion" }));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer cet écran" }));
    expect(screen.getByText(/2 liens vers cet écran seront retirés/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Supprimer l'écran" }));
    expect(screen.getByText(/Design valide/)).toBeTruthy();
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: "Accueil" }));
    fireEvent.click(el(c, "promo-cta"));
    expect((screen.getByLabelText("Ouvrir l'écran") as HTMLSelectElement).value).toBe("login");
  });

  it("garde les liens quand l'écran change d'identifiant, et refuse un identifiant pris", async () => {
    const c = await open(linked());
    fireEvent.click(screen.getByRole("button", { name: "Connexion" }));
    const id = () => screen.getByLabelText("Identifiant") as HTMLInputElement;
    fireEvent.change(id(), { target: { value: "home" } });
    fireEvent.blur(id());
    expect(id().value).toBe("login");
    fireEvent.change(id(), { target: { value: "connexion" } });
    fireEvent.blur(id());
    expect(screen.getByText(/Design valide/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accueil" }));
    fireEvent.click(el(c, "promo-cta"));
    expect((screen.getByLabelText("Ouvrir l'écran") as HTMLSelectElement).value).toBe("connexion");
  });
});
