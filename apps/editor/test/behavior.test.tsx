import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { matches as kitMatches, search } from "../kits/react-native/src/search";
import { readAuthConfig, Auth } from "../src/auth/session";
import { generateProject } from "../src/codegen";
import { behaviorOf, elsewhere, findItems, headerToggle, matches, withMarks } from "../src/model/behavior";
import { missingLinks } from "../src/model/pages";
import { TEMPLATES } from "../src/model/templates";
import { findById } from "../src/model/tree";
import type { Design, Element, ElementOf, Screen } from "../src/model/types";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

/** Retire le lien d'un élément. */
const unlink = (root: Element, id: string) => void delete (findById(root, id) as ElementOf<"button">).action;
const make = (id: string): Design => TEMPLATES.find((t) => t.id === id)!.make();
const at = (d: Design, id: string): Screen => d.screens.find((s) => s.id === id)!;
const page = (...children: unknown[]): Screen => ({ id: "s", name: "S", device: "iphone-15", root: { id: "root", type: "column", children } as Element });
const text = (id: string, content: string) => ({ id, type: "text", content });
const button = (id: string, label: string, variant = "secondary", more = {}) => ({ id, type: "button", label, variant, ...more });
const find = { id: "q", type: "input", kind: "search" };

describe("chercher", () => {
  it("ignore accents, majuscules et pluriels, et demande chaque mot", () => {
    expect(matches("Veste légère 89,00 €", "LEGERE veste")).toBe(true);
    expect(matches("Pizza, 20 à 30 min", "Pizzas")).toBe(true);
    expect(matches("L'été à Lyon", "ete")).toBe(true);
    expect(matches("Sac en toile", "sac cuir")).toBe(false);
    // Le début d'un mot, pas son milieu.
    expect(matches("Commerce", "mer")).toBe(false);
    expect(matches("Sac", "  ")).toBe(true);
  });

  it("suit la même règle dans l'application générée", () => {
    for (const t of ["Veste légère 89,00 €", "L'été à Lyon", "« Sac » (bleu)", "Œuvre ÉTÉ", ""])
      for (const q of ["leger", "ÉTÉS", "sac bleu", "89", "", "x"]) expect(kitMatches(t, q), `${t} / ${q}`).toBe(matches(t, q));
    const found = search(["sac", ""], { a: "Sac", b: "Lampe" });
    expect([found.shows("a"), found.shows("b"), found.shows("b", "a"), found.none]).toEqual([true, false, true, false]);
    expect(search(["zzz"], { a: "Sac" }).none).toBe(true);
    // Les accents écrits en Dart couvrent ceux des textes français.
    const dart = readFileSync(resolve(__dirname, "../kits/flutter/lib/search.dart"), "utf8");
    for (const c of "àâäçéèêëîïôöùûüÿ") expect(dart).toContain(`'${c}': '${c.normalize("NFD")[0]}'`);
  });
});

describe("ce qui vit dans un écran", () => {
  it("trouve les cartes d'une boutique, et les rangées à cacher avec elles", () => {
    const d = make("ecommerce");
    const { finder, choices } = behaviorOf(at(d, "catalog"));
    expect(finder!.items.map((i) => i.title)).toEqual(["Lampe de bureau", "Coussin en lin", "Haltères en fonte", "Tapis de sport", "Veste légère", "Sac en toile"]);
    expect(finder!.items[0]).toMatchObject({ to: "product", text: "Lampe de bureau Maison 45,00 €" });
    expect([...finder!.zones]).toEqual([["produits", ["carte-produit", "carte-produit-2"]], ["produits-2", ["carte-produit-3", "carte-produit-4"]], ["produits-3", ["carte-produit-5", "carte-produit-6"]]]);
    expect(finder!.before).toBe("produits");
    expect(choices[0]).toMatchObject({ initial: 0, off: "secondary", words: ["", "Mode", "Maison", "Sport"] });
    // La bannière n'est pas un article.
    expect(behaviorOf(at(d, "home")).finder!.items).toHaveLength(4);
  });

  it("chaque filtre des modèles trouve quelque chose", () => {
    for (const t of TEMPLATES)
      for (const s of t.make().screens) {
        const b = behaviorOf(s);
        for (const c of b.choices) for (const w of c.words ?? []) expect(b.finder!.items.some((i) => matches(i.text, w)), `${t.id} ${s.id} ${w}`).toBe(true);
      }
  });

  it("cherche aussi dans les autres pages, un titre une seule fois", () => {
    const d = make("ecommerce");
    const others = elsewhere(d, at(d, "home"));
    const titles = others.map((o) => o.title);
    expect(titles).toContain("Lampe de bureau");
    expect(titles).not.toContain("Sac en toile");
    expect(titles).not.toContain("Sous-total");
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("distingue un choix, un filtre et deux boutons d'action", () => {
    const only = (...b: unknown[]) => behaviorOf(page({ id: "r", type: "row", children: b }, { id: "l", type: "list", children: [text("a", "Pizza"), text("b", "Sushi")] })).choices;
    expect(only(button("1", "Annuler"), button("2", "Enregistrer", "primary"))).toEqual([]);
    expect(only(button("1", "Sable", "primary"), button("2", "Noir"), button("3", "Olive"))[0].words).toBeNull();
    expect(only(button("1", "Tout", "primary"), button("2", "Pizza"), button("3", "Sushi"))[0].words).toEqual(["", "Pizza", "Sushi"]);
    // L'écran s'ouvre comme il est dessiné : pas de filtre déjà posé.
    expect(only(button("1", "Pizza", "primary"), button("2", "Sushi"), button("3", "Burger"))[0].words).toBeNull();
    expect(only(button("1", "Tout", "primary", { action: { navigate: "x" } }), button("2", "Pizza"), button("3", "Sushi"))).toEqual([]);
    expect(only(button("1", "Pizza", "secondary", { role: "puce (chip) de filtre" }))[0]).toMatchObject({ initial: -1, words: ["Pizza"] });
  });

  it("fait suivre « Choisi » à la ligne touchée", () => {
    const row = (id: string, ...more: unknown[]) => ({ id, type: "row", children: [text(`${id}-nom`, `Moyen ${id}`), ...more] });
    const list = (...children: unknown[]) => page({ id: "l", type: "list", children });
    const s = list(row("a"), row("b", text("m", "Choisi")), row("c"));
    const [choice] = behaviorOf(s).choices;
    expect(choice).toMatchObject({ id: "l", buttons: ["a", "b", "c"], initial: 1, words: null, marks: ["m.a", "m", "m.c"] });
    expect(JSON.stringify(withMarks(s.root, [choice])).match(/"Choisi"/g)).toHaveLength(3);
    // Deux lignes choisies, une ligne qui mène ailleurs, ou un autre mot : la liste reste telle quelle.
    expect(behaviorOf(list(row("a", text("n", "Choisi")), row("b", text("m", "Choisi")))).choices).toEqual([]);
    expect(behaviorOf(list({ ...row("a"), action: { navigate: "x" } }, row("b", text("m", "Choisi")))).choices).toEqual([]);
    expect(behaviorOf(list(row("a"), row("b", text("m", "Payé")))).choices).toEqual([]);
    for (const [id, screen, labels] of [["ecommerce", "checkout", ["Carte bancaire", "Paiement à la livraison"]], ["banking", "transfer", ["Paul Girard", "Zoé Lambert"]]] as const) expect(behaviorOf(at(make(id), screen)).choices.map((c) => c.labels)).toEqual([labels]);
  });

  it("place les résultats après le champ quand l'écran n'a rien à filtrer", () => {
    const f = behaviorOf(page({ id: "bar", type: "row", children: [find, { id: "i", type: "icon", name: "filter" }] }, text("t", "Tapez un mot"))).finder!;
    expect(f).toMatchObject({ items: [], after: "bar" });
    expect(f.before).toBeUndefined();
  });

  it("allume un cœur, pas l'icône d'une ligne de menu", () => {
    const d = make("ecommerce");
    expect(behaviorOf(at(d, "account")).toggles.size).toBe(0);
    expect(behaviorOf(at(make("social"), "home")).toggles.get("icon-heart")).toBe("heart");
    const header = (back: boolean) => ({ id: "h", type: "header", title: "T", back, actions: ["heart", "share"] }) as ElementOf<"header">;
    expect([headerToggle(header(true), 0), headerToggle(header(true), 1), headerToggle(header(false), 0)]).toEqual(["heart", undefined, undefined]);
  });

  it("ne demande plus de page à un filtre ni au cœur d'une fiche", () => {
    const d = make("ecommerce");
    unlink(at(d, "account").root, "se-deconnecter");
    expect(missingLinks(d).map((m) => m.label)).toEqual(["Se déconnecter"]);
    // Une ligne sans lien porte le nom de la personne, pas ses initiales.
    const team = make("saas");
    unlink(at(team, "team").root, "ines-moreau-2");
    expect(missingLinks(team).map((m) => m.label)).toEqual(["Inès Moreau"]);
  });

  it("ne trouve jamais un élément dans un autre", () => {
    for (const d of [...TEMPLATES.map((t) => t.make()), shopyline()])
      for (const s of d.screens) {
        const ids = findItems(s.root).map((i) => i.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
  });
});

describe("code écrit", () => {
  const evil = "'; \"; boum(); \\(boum()) //${x} $y </Text>{boum()}";
  it.each(["react-native", "flutter", "swiftui", "jetpack-compose"] as const)("garde un texte hostile dans une chaîne de recherche (%s)", (target) => {
    const d = shopyline();
    const s = { ...page(find, { id: "r", type: "row", children: [button("1", "Tout", "primary"), button("2", evil), button("3", "B")] }, { id: "l", type: "list", children: [text("a", evil), text("b", "B")] }), id: d.screens[0].id };
    const code = generateProject({ ...d, screens: [s, { ...s, id: "autre", name: evil }] }, target).files.find((f) => f.screenId === s.id)!.content;
    const strings = code.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''");
    expect(strings).not.toContain("boum");
    // Une chaîne Swift n'exécute que `\\(...)` : la barre doit y être doublée.
    if (target === "swiftui") expect(code.replaceAll("\\\\", "")).not.toContain("\\(");
    if (target === "jetpack-compose") expect(code.replaceAll("\\$", "")).not.toContain("$");
    if (target === "flutter") expect(code.replaceAll("\\$", "")).not.toContain("$");
  });

  it.each([["react-native", /src\/search\.ts$/], ["swiftui", /\/Search\.swift$/], ["jetpack-compose", /\/Search\.kt$/]] as const)("n'écrit la recherche que dans un projet qui cherche (%s)", (target, file) => {
    const has = (d: Design) => generateProject(d, target).files.some((f) => file.test(f.path));
    expect(has(make("ecommerce"))).toBe(true);
    expect(has(make("banking"))).toBe(false);
  });

  it.each([["swiftui", "HomeScreen.swift", "if found.shows(\"carte-produit\") {"], ["jetpack-compose", "HomeScreen.kt", "if (found.shows(\"carte-produit\")) {"]] as const)("cherche, filtre, aime et envoie (%s)", (target, name, shows) => {
    const code = (id: string, file: string) => generateProject(make(id), target).files.find((f) => f.path.endsWith(`/${file}`))!.content;
    expect(code("ecommerce", name)).toContain(shows);
    expect(code("ecommerce", name.replace("Home", "Catalog"))).toContain("filtres = 3");
    expect(code("social", name)).toContain("AppToggle(");
    expect(code("messaging", name.replace("Home", "Chat"))).toContain("Sent(messages)");
  });
});

describe("lignes dont une est choisie", () => {
  it.each([
    ["react-native", "() => setMoyensDePaiement(1)", "moyensDePaiement === 1 && ("],
    ["flutter", "setState(() => moyensDePaiement = 1)", "if (moyensDePaiement == 1)"],
    ["swiftui", ".tap { moyensDePaiement = 1 }", "if moyensDePaiement == 1 {"],
    ["jetpack-compose", ".tap { moyensDePaiement = 1 }", "if (moyensDePaiement == 1) {"],
  ] as const)("s'écrivent en %s", (target, tap, shown) => {
    const f = generateProject(make("ecommerce"), target).files.find((x) => x.screenId === "checkout")!;
    expect(f.content).toContain(tap);
    expect(f.content).toContain(shown);
    // Chaque ligne du code appartient à un élément du design.
    expect(f.owners!.filter((o) => o?.includes("."))).toEqual([]);
  });
});

describe("éditeur", () => {
  beforeEach(() => localStorage.clear());
  async function open(design: Design) {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design, link: null }));
    const { container } = render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Parcours" }));
    return () => container.querySelector<HTMLElement>("[data-flow-screen]")!;
  }

  it("cherche, filtre et garde tout au retour d'un autre écran", async () => {
    const shown = await open(make("ecommerce"));
    const view = () => within(shown());
    fireEvent.change(view().getByLabelText("Chercher un article"), { target: { value: "basket" } });
    expect(view().queryByText("Pull en laine")).toBeNull();
    fireEvent.click(view().getByText("Baskets blanches"));
    expect(shown().dataset.flowScreen).toBe("product");
    const heart = view().getByRole("button", { name: "heart" });
    fireEvent.click(heart);
    expect(heart.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(view().getByLabelText("Retour"));
    expect(view().queryByText("Pull en laine")).toBeNull();
    fireEvent.change(view().getByLabelText("Chercher un article"), { target: { value: "zzz" } });
    expect(view().getByText("Aucun résultat ici pour « zzz ».")).toBeTruthy();
  });

  it("dit qu'un bouton n'a pas de page, et ne tape pas dans l'écran qu'on dessine", async () => {
    const d = make("ecommerce");
    unlink(at(d, "account").root, "se-deconnecter");
    const shown = await open(d);
    fireEvent.click(within(shown()).getByText("Compte"));
    fireEvent.click(within(shown()).getByText("Se déconnecter"));
    expect(screen.getByText("« Se déconnecter » n'a pas encore de page.")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Style" }));
    expect(document.querySelector(".phone input")).toBeNull();
  });
});
