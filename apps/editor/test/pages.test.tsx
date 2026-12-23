import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { applyProposal } from "../src/model/ai";
import { blankDesign } from "../src/model/blank";
import { CATALOG, makeElement } from "../src/model/catalog";
import { diffScreens } from "../src/model/history";
import { flowIssues, goBack, openScreen, openTab, placeFlow, pruneLinks, renameTarget, screenLinks, startFlow } from "../src/model/links";
import { createPages, MAX_TITLED, missingLinks } from "../src/model/pages";
import { buildScenario, scenarioText } from "../src/model/scenario";
import { findById, insertElement, updateElement } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import { App } from "../src/ui/App";
import { STEP_MS } from "../src/ui/useScenario";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

/** Un écran vide avec ces éléments dans son contenu. */
function withElements(...els: object[]): Design {
  const d = blankDesign();
  for (const el of els) d.screens[0].root = insertElement(d.screens[0].root, "content", el as Element);
  return d;
}
const button = (id: string, label: string, more: object = {}) => ({ id, type: "button", label, ...more });
/** Où mène un élément : nom de l'écran, ou « retour ». */
function leads(d: Design, id: string, screenIndex = 0): string | undefined {
  const l = screenLinks(d.screens[screenIndex].root).find((x) => x.el.id === id);
  return l && (l.to === null ? "retour" : d.screens.find((s) => s.id === l.to)!.name);
}

describe("créer les pages", () => {
  it("donne une page à chaque bouton, onglet, carte et icône, sans impasse", () => {
    const before = shopyline();
    const d = shopyline();
    const r = createPages(d);
    expect(d).toEqual(before);
    expect(validateDesign(r.design)).toMatchObject({ ok: true });
    // Barre de titre (2), bannière, 2 cartes, 4 onglets, 2 boutons de connexion.
    expect(r.linked).toBe(11);
    expect(missingLinks(r.design)).toEqual([]);
    expect(flowIssues(r.design)).toEqual([]);
    expect(leads(r.design, "promo-cta")).toBe("Offres");
    expect(leads(r.design, "product-1")).toBe("Sneakers Urban");
    expect(leads(r.design, "submit", 1)).toBe("Accueil");
    expect(leads(r.design, "signup", 1)).toBe("Créer un compte");
    // L'icône du panier et l'onglet « Panier » ouvrent la même page.
    const links = screenLinks(r.design.screens[0].root);
    expect(links.find((l) => l.icon === 1)!.to).toBe(links.find((l) => l.tab === 2)!.to);
    expect(links.find((l) => l.tab === 0)!.to).toBe("home");
    // La fiche reprend le nom et le prix de la carte.
    expect(JSON.stringify(r.design.screens.find((s) => s.name === "Sneakers Urban"))).toContain("59,90 €");
    // Rien d'autre ne change dans les écrans d'origine.
    const unlinked = pruneLinks({ ...r.design, screens: r.design.screens.slice(0, 2) }).design;
    expect(unlinked.screens[0].root).toEqual({ ...before.screens[0].root, children: expect.anything() });
    expect(diffScreens({ screen: before.screens[0], tokens: d.tokens }, { screen: r.design.screens[0], tokens: d.tokens }).elements.map((c) => c.id).sort()).toEqual(["product-1", "product-2", "promo-cta", "tabs", "top"]);
  });

  it("ne refait rien la deuxième fois", () => {
    const { design } = createPages(shopyline());
    expect(createPages(design)).toEqual({ design, added: [], linked: 0 });
    expect(createPages(design).design).toBe(design);
  });

  it("met la barre d'onglets sur les pages des onglets, avec le bon onglet actif", () => {
    const { design } = createPages(shopyline());
    const profile = design.screens.find((s) => s.name === "Profil")!;
    const tabs = findById(profile.root, "tabs") as Extract<Element, { type: "tabbar" }>;
    expect(tabs.active).toBe(3);
    expect(tabs.tabs.every((t) => t.action)).toBe(true);
    expect((findById(profile.root, "top") as Extract<Element, { type: "header" }>).back).toBeUndefined();
  });

  it("fonctionne avec tous les éléments de la palette et un design sans tokens usuels", () => {
    const d = blankDesign();
    for (const entry of CATALOG) d.screens[0].root = insertElement(d.screens[0].root, entry.key === "tabbar" || entry.key === "header" ? "page" : "content", makeElement(entry, d.screens[0].root, d.tokens));
    const bare: Design = {
      ...withElements(button("a", "Voir les offres"), button("b", "Générer un plan"), button("c", "Paramètres")),
      tokens: { color: { x: "#123456" }, space: [0], radius: {}, font: { family: "Inter", variants: {} } },
    };
    bare.screens[0].root = { id: "page", type: "column", children: (findById(bare.screens[0].root, "content") as Element & { children: Element[] }).children };
    for (const x of [d, bare]) {
      expect(validateDesign(x).issues).toEqual([]);
      const r = createPages(x);
      expect(validateDesign(r.design).issues).toEqual([]);
      expect(missingLinks(r.design)).toEqual([]);
      expect(flowIssues(r.design)).toEqual([]);
    }
  });

  it("reprend les écrans déjà dessinés", () => {
    const d = shopyline();
    d.screens.push({ ...shopyline().screens[1], id: "mon-panier", name: "Mon panier" }, { ...shopyline().screens[1], id: "fiche", name: "Fiche produit" });
    const r = createPages(d);
    expect(leads(r.design, "product-1")).toBe("Fiche produit");
    expect(leads(r.design, "product-2")).toBe("Fiche produit");
    expect(screenLinks(r.design.screens[0].root).find((l) => l.icon === 1)!.to).toBe("mon-panier");
  });

  it("comprend les libellés, en français et en anglais", () => {
    const d = withElements(button("login", "Log in"), button("next", "Commencer"), button("plan", "Générer un plan"), button("price", "Voir les tarifs"), button("add", "+ Nouveau projet"), button("stats", "Dashboard"));
    d.screens.push({ ...shopyline().screens[1], id: "deux", name: "Présentation" });
    d.screens[1].root = insertElement(d.screens[1].root, "page", button("cancel", "Annuler", { variant: "ghost" }) as Element);
    const r = createPages(d);
    expect(["login", "next", "plan", "price", "add", "stats"].map((id) => leads(r.design, id))).toEqual(["Connexion", "Présentation", "Générer un plan", "Abonnements", "Nouveau projet", "Tableau de bord"]);
    expect(leads(r.design, "cancel", 1)).toBe("retour");
  });

  it("se limite à un élément, mais ne laisse pas d'impasse dans sa page", () => {
    const d = shopyline();
    const r = createPages(d, { screenId: "home", elementId: "promo-cta" });
    expect(r.linked).toBe(1);
    const before = missingLinks(d).length;
    expect(missingLinks(r.design)).toHaveLength(before - 1);
    expect(missingLinks(r.design).every((m) => m.screen.id === "home" || m.screen.id === "login")).toBe(true);
  });

  it("partage les pages quand il y a trop de boutons, et accepte les libellés piégés", () => {
    const many = Array.from({ length: 300 }, (_, i) => button(`b${i}`, `Sujet ${i}`));
    const r = createPages(withElements(...many, button("vide", ""), button("emoji", "🎉"), button("long", "a".repeat(500)), button("proto", "constructor", { icon: "constructor" })));
    expect(r.added.length).toBeLessThan(MAX_TITLED + 30);
    expect(validateDesign(r.design).issues).toEqual([]);
    expect(missingLinks(r.design)).toEqual([]);
  });
});

describe("icônes de barre de titre reliées", () => {
  it("suivent un écran renommé, perdent un lien mort et survivent à l'IA", () => {
    const d = shopyline();
    d.screens[0].root = updateElement(d.screens[0].root, "top", { actions: ["search", { icon: "cart", action: { navigate: "login" } }] });
    expect(validateDesign(d).ok).toBe(true);
    const renamed = renameTarget({ ...d, screens: d.screens.map((s) => (s.id === "login" ? { ...s, id: "connexion" } : s)) }, "login", "connexion");
    expect(validateDesign(renamed).ok).toBe(true);
    const cut = pruneLinks({ ...d, screens: [d.screens[0]] });
    expect(cut.cut).toBe(1);
    expect(cut.design.screens[0].root).toEqual(shopyline().screens[0].root);
    const r = applyProposal(d, { tokens: {}, screen_id: "home", element: structuredClone(shopyline().screens[0].root), changes: [] });
    if (!r.ok) throw new Error(r.reason);
    expect(r.design.screens[0].root).toEqual(d.screens[0].root);
  });
});

describe("scénario d'utilisation", () => {
  it("va de l'accueil au paiement, puis revient", () => {
    const { design } = createPages(shopyline());
    const steps = buildScenario(design, "essential");
    const names = steps.map((s) => design.screens.find((x) => x.id === s.to)!.name);
    expect(names).toEqual(["Recherche", "Résultats", "Sneakers Urban", "Panier", "Paiement", "Paiement confirmé", "Accueil"]);
    expect(steps[5].text).toBe("Remplir « Nom », « Adresse », « Numéro de carte » et « Expiration », puis toucher « Payer » : « Paiement confirmé » s'ouvre.");
    const text = scenarioText(design, "essential", steps);
    expect(text).toContain("# ShopyLine (exemple) : scénario principal");
    expect(text).toContain("1. Sur « Accueil » : Toucher l'icône « search » en haut : « Recherche » s'ouvre.");
  });

  it("la visite complète passe par tous les écrans, et chaque étape se joue vraiment", () => {
    const { design } = createPages(shopyline());
    const steps = buildScenario(design, "full");
    expect(new Set([design.screens[0].id, ...steps.map((s) => s.to)]).size).toBe(design.screens.length);
    let f = startFlow(design.screens[0].id);
    for (const s of steps) {
      expect(f.stack.map((x) => x.screenId)).toEqual(s.stack.map((x) => x.screenId));
      expect(placeFlow(f, s.stack).stack.map((x) => x.screenId)).toEqual(s.stack.map((x) => x.screenId));
      f = s.link.to === null ? goBack(f) : s.link.tab !== undefined ? openTab(f, s.link.to) : openScreen(f, s.link.to, s.link.transition);
      expect(f.stack.at(-1)!.screenId).toBe(s.to);
    }
  });

  it("n'invente rien sans lien", () => {
    expect(buildScenario(shopyline(), "essential")).toEqual([]);
    expect(buildScenario(blankDesign(), "full")).toEqual([]);
  });
});

describe("éditeur", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.useRealTimers());
  async function open(design: Design) {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design, link: null }));
    const { container } = render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
    return container;
  }
  const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
  const shown = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-flow-screen]")!.dataset.flowScreen;

  it("crée les pages d'un clic, joue le scénario, et tout s'annule d'un coup", async () => {
    const c = await open(shopyline());
    tab("Parcours");
    expect(screen.getByText("11 boutons sans page")).toBeTruthy();
    expect(screen.getByText(/le scénario suit les liens/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "＋ Créer les pages et les relier" }));
    expect(screen.getByText(/pages créées, 11 liens posés/)).toBeTruthy();
    expect(screen.getByText(/Design valide/)).toBeTruthy();
    expect(screen.queryByText(/sans page/)).toBeNull();

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "▶ Jouer le scénario" }));
    expect(c.querySelector(".flow-top .wm-spot")!.getAttribute("aria-label")).toBe("search");
    act(() => void vi.advanceTimersByTime(STEP_MS));
    expect(shown(c)).toBe("recherche");
    fireEvent.click(screen.getByRole("button", { name: "⏸ Pause" }));
    act(() => void vi.advanceTimersByTime(STEP_MS * 2));
    expect(shown(c)).toBe("recherche");
    fireEvent.click(screen.getByRole("button", { name: "▶ Reprendre" }));
    for (let i = 0; i < 6; i++) act(() => void vi.advanceTimersByTime(STEP_MS));
    expect(screen.getByText("Scénario terminé.")).toBeTruthy();
    expect(shown(c)).toBe("home");

    // Une étape s'ouvre d'un clic ; toucher l'aperçu rend la main.
    fireEvent.click(within(screen.getByRole("list", { name: "Étapes du scénario" })).getAllByRole("button")[4]);
    expect(shown(c)).toBe("panier");
    expect(c.querySelector(".wm-spot")).toBeTruthy();
    fireEvent.click(c.querySelector("[data-flow-screen] [data-wm-id='top']")!);
    expect(c.querySelector(".wm-spot")).toBeNull();
    vi.useRealTimers();

    fireEvent.click(screen.getByRole("button", { name: "Visite complète" }));
    expect(within(screen.getByRole("list", { name: "Étapes du scénario" })).getAllByRole("listitem").length).toBeGreaterThan(30);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(screen.getByText("11 boutons sans page")).toBeTruthy();
  });

  it("crée la page d'un seul bouton, et relie une icône de barre de titre", async () => {
    const c = await open(shopyline());
    fireEvent.click(c.querySelector('[data-wm-id="promo-cta"]')!);
    fireEvent.click(screen.getByRole("button", { name: "＋ Créer sa page" }));
    expect((screen.getByLabelText("Ouvrir l'écran") as HTMLSelectElement).value).toBe("offres");
    expect(screen.queryByRole("button", { name: "＋ Créer sa page" })).toBeNull();

    fireEvent.click(c.querySelector('[data-wm-id="top"]')!);
    fireEvent.change(screen.getByLabelText("Icône « cart » : ouvrir"), { target: { value: "login" } });
    expect(screen.getByText(/Design valide/)).toBeTruthy();
    // Changer la liste des icônes garde le lien de celle qui reste.
    fireEvent.change(screen.getByLabelText(/Actions \(noms d'icônes/), { target: { value: "cart, bell" } });
    expect((screen.getByLabelText("Icône « cart » : ouvrir") as HTMLSelectElement).value).toBe("login");
    tab("Parcours");
    fireEvent.click(c.querySelector("[data-flow-screen]")!.querySelector('[aria-label="cart"]')!);
    expect(shown(c)).toBe("login");
  });
});
