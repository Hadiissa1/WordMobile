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
    expect(all.size).toBe(9);
    expect([...links.get("catalog")!.values()]).toEqual(["lampe-de-bureau", "coussin-en-lin", "gourde-isotherme", "tapis-de-sport", "veste-legere", "sac-en-toile"]);
  });

  it("ne touche qu'aux fiches d'articles qui ont un prix", () => {
    expect(TEMPLATES.filter((t) => articlesOf(t.make()).sheets.size).map((t) => t.id).sort()).toEqual(["ecommerce", "real-estate", "travel"]);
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
