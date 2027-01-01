import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { generateProject } from "../src/codegen";
import { articlesOf, sheetFor } from "../src/model/article";
import { TEMPLATES } from "../src/model/templates";
import { walk } from "../src/model/tree";
import type { Design } from "../src/model/types";
import { App } from "../src/ui/App";

const make = (id: string) => TEMPLATES.find((t) => t.id === id)!.make();

describe("articlesOf", () => {
  it("relie chaque carte à la fiche de son article", () => {
    const { all, sheets, links } = articlesOf(make("ecommerce"));
    expect(sheets.get("product")!.drawn.title).toBe("Sac en toile");
    expect(all.size).toBe(11);
    expect([...links.get("catalog")!.values()]).toEqual(["lampe-de-bureau", "coussin-en-lin", "halteres-en-fonte", "tapis-de-sport", "veste-legere", "sac-en-toile"]);
  });

  it("trouve les fiches de chaque modèle, avec ou sans prix", () => {
    const sheets = (id: string) => [...articlesOf(make(id)).sheets.keys()];
    expect(TEMPLATES.filter((t) => [...articlesOf(t.make()).all.values()].some((a) => a.price)).map((t) => t.id).sort()).toEqual(["banking", "ecommerce", "real-estate", "saas", "travel"]);
    expect(sheets("messaging")).toEqual(["chat", "contact", "call"]);
    expect(sheets("music")).toEqual(["player", "playlist", "genre"]);
    expect(sheets("social")).toEqual(["person"]);
    // Une page de réglages n'est pas la fiche des lignes qui y mènent.
    expect(sheets("banking")).toEqual(["operation", "category"]);
  });

  it("lit une grille de deux colonnes comme une seule liste", () => {
    const { links } = articlesOf(make("music"));
    expect([...links.get("search")!.values()]).toEqual(["jazz", "pop", "classique", "rap", "podcasts", "rock"]);
  });

  it("ouvre la fiche et la discussion de la personne touchée", () => {
    const d = make("messaging");
    const { sheets, links, all } = articlesOf(d);
    expect([...links.get("contacts")!.values()]).toEqual(["ines-moreau", "paul-girard", "zoe-lambert"]);
    expect([...links.get("calls")!.values()]).toEqual(["zoe-lambert", "paul-girard"]);
    // La légende est celle des contacts, que dit la fiche, pas celle des appels.
    expect(all.get("paul-girard")).toEqual({ id: "paul-girard", title: "Paul Girard", price: "", initials: "PG", detail: "Vu à 10 h 30" });
    expect([...sheets.get("contact")!.carries]).toEqual(["ecrire", "appeler"]);
    const at = (id: string) => d.screens.find((s) => s.id === id)!;
    const contact = JSON.stringify(sheetFor(d, at("contact"), "paul-girard"));
    for (const t of ['"Contact"', '"Paul Girard"', '"PG"', '"Vu à 10 h 30"', '"6 photos"']) expect(contact).toContain(t);
    for (const t of ['"Zoé Lambert"', '"ZL"', '"En ligne"']) expect(contact).not.toContain(t);
    expect(JSON.stringify(sheetFor(d, at("chat"), "famille"))).toContain('"title":"Famille"');
  });

  it("garde les montants d'une fiche qui n'a pas de prix à elle", () => {
    const d = make("saas");
    const text = JSON.stringify(sheetFor(d, d.screens.find((s) => s.id === "customer")!, "studio-lune"));
    expect(text).toContain("Studio Lune");
    expect(text).toMatch(/149\s€/);
  });

  it("garde la barre de titre liée à l'article quand son titre est réécrit", () => {
    const d = JSON.parse(JSON.stringify(make("travel"))) as Design;
    const stay = d.screens.find((s) => s.id === "stay")!;
    walk(stay.root, (e) => {
      if (e.type === "header") e.title = "Votre séjour";
    });
    expect(generateProject(d, "react-native").files.find((f) => f.screenId === "stay")!.content).toContain("title={article.show('Votre séjour')}");
    expect(JSON.stringify(sheetFor(d, stay, "chalet-des-pins"))).toContain("Votre séjour");
  });

  it("donne à la fiche le nom, le prix et la photo de l'article, et rien d'autre", () => {
    const d = make("travel");
    const stay = d.screens.find((s) => s.id === "stay")!;
    const text = JSON.stringify(sheetFor(d, stay, "chalet-des-pins"));
    for (const t of ["Chalet des pins", "Annecy, 6 voyageurs", "Photo : Chalet des pins"]) expect(text).toContain(t);
    expect(text).toMatch(/Réserver, 165\s€ \/ nuit/);
    expect(text).not.toContain('"Maison du port"');
    expect(text).toContain("Wi-Fi rapide");
    expect(sheetFor(d, stay, "maison-du-port")).toBe(stay);
    expect(sheetFor(d, stay, "inconnu")).toBe(stay);
    expect(sheetFor(d, stay, undefined)).toBe(stay);
  });
});

describe("code écrit", () => {
  it.each([
    ["react-native", "nav.go('chat', 'push', article.id)", "useSaved<string[]>(article.saved('chat/content'), [])"],
    ["flutter", "ChatScreen(article: sheet.id)", "saved.texts(sheet.saved('chat/content'))"],
    ["swiftui", "nav.open(.chat, article: sheet.id)", 'saved.texts(sheet.saved("chat/content"))'],
    ["jetpack-compose", "nav.open(Route.Chat, article = sheet.id)", 'Saved.texts(sheet.saved("chat/content"))'],
  ] as const)("« Écrire » mène à la discussion de la même personne (%s)", (target, open, messages) => {
    const files = generateProject(make("messaging"), target).files;
    const code = (id: string) => files.find((f) => f.screenId === id)!.content;
    expect(code("contact")).toContain(open);
    expect(code("chat")).toContain(messages);
    if (target === "swiftui") expect(code("chat")).toContain("private var sheet: ArticleSheet {");
  });

  it.each(["react-native", "flutter", "swiftui", "jetpack-compose"] as const)("garde un titre hostile dans une chaîne (%s)", (target) => {
    const evil = "'; boum(); //${x} $y \\\\(x)";
    const d = JSON.parse(JSON.stringify(make("ecommerce")).replaceAll("Veste légère", evil).replaceAll("Sac en toile", `${evil} sac`)) as Design;
    const files = generateProject(d, target).files;
    expect(files.some((f) => /articles\./i.test(f.path))).toBe(true);
    for (const f of files.filter((x) => /articles?\./i.test(x.path) || x.screenId)) {
      const code = f.content.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\/\/.*/g, "''");
      expect(code).not.toContain("boum");
      if (target === "swiftui") expect(f.content.replaceAll("\\\\", "")).not.toContain("\\(x");
      if (target === "jetpack-compose") expect(f.content.replaceAll("\\$", "")).not.toMatch(/\$(y|\{x)/);
    }
  });
});

describe("éditeur", () => {
  beforeEach(() => localStorage.clear());
  it("ouvre la discussion touchée, avec ses propres messages", async () => {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: make("messaging"), link: null }));
    const { container } = render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Parcours" }));
    const view = () => within(container.querySelector<HTMLElement>("[data-flow-screen]")!);
    fireEvent.click(view().getByText("Zoé Lambert"));
    fireEvent.change(view().getByPlaceholderText("Message"), { target: { value: "J'arrive !" } });
    fireEvent.click(view().getByLabelText("Envoyer"));
    expect(view().getByText("J'arrive !")).toBeTruthy();
    fireEvent.click(view().getByLabelText("Retour"));
    fireEvent.click(view().getByText("Paul Girard"));
    expect(view().getByText("Paul Girard")).toBeTruthy();
    expect(view().queryByText("Zoé Lambert")).toBeNull();
    expect(view().queryByText("J'arrive !")).toBeNull();
  });
  it("ouvre la fiche de la carte touchée, avec son propre cœur", async () => {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: make("ecommerce"), link: null }));
    const { container } = render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Parcours" }));
    const view = () => within(container.querySelector<HTMLElement>("[data-flow-screen]")!);
    const heart = () => view().getByRole("button", { name: "heart" });
    fireEvent.click(view().getByText("Montre fine"));
    expect(view().getByText("Montre fine")).toBeTruthy();
    expect(view().getByText("119,00 €")).toBeTruthy();
    fireEvent.click(heart());
    fireEvent.click(view().getByLabelText("Retour"));
    fireEvent.click(view().getByText("Pull en laine"));
    expect(view().getByText("59,90 €")).toBeTruthy();
    expect(heart().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(view().getByLabelText("Retour"));
    fireEvent.click(view().getByText("Montre fine"));
    expect(heart().getAttribute("aria-pressed")).toBe("true");
  });
});
