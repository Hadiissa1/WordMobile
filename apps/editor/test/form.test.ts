import { describe, expect, it } from "vitest";
import { generateProject } from "../src/codegen";
import { formsOf, lineOf, quoteIn, sayAnswer } from "../src/model/form";
import { sheetFor } from "../src/model/article";
import { TEMPLATES } from "../src/model/templates";
import type { Design } from "../src/model/types";

const model = (id: string) => TEMPLATES.find((t) => t.id === id)!.make();
const TARGETS = ["react-native", "flutter", "swiftui", "jetpack-compose"] as const;

describe("les réponses dans un texte", () => {
  it("cite un mot entier, quels que soient les espaces", () => {
    expect(quoteIn("Jeudi 12 juin à 9\u00a0h 15", "9 h 15")).toBe("9\u00a0h 15");
    expect(quoteIn("À 19 h 15", "9 h 15")).toBeNull();
    expect(quoteIn("Le parisien", "Paris")).toBeNull();
    expect(quoteIn("Total (hors frais)", "(hors")).toBe("(hors");
  });
  it("remplace la réponse dessinée, et garde le texte sans réponse", () => {
    expect(sayAnswer("Jeudi à 9 h 15", "9 h 15", "11 h 40")).toBe("Jeudi à 11 h 40");
    expect(sayAnswer("Jeudi à 9 h 15", "9 h 15", " ")).toBe("Jeudi à 9 h 15");
    expect(sayAnswer("Paul", "Paul", "$& $1")).toBe("$& $1");
  });
  it("écrit un montant comme dans le dessin", () => {
    expect(sayAnswer("Paul recevra 50,00 €.", "50,00 €", "1080,5")).toBe("Paul recevra 1\u00a0080,50 €.");
    expect(sayAnswer("50,00 €", "50,00 €", "80 €")).toBe("80,00 €");
    expect(sayAnswer("50,00 €", "50,00 €", "beaucoup")).toBe("50,00 €");
  });
});

describe("la ligne ajoutée", () => {
  it("a un titre, puis le reste", () => {
    expect(lineOf([" Camille  Durand ", "", "06 12 34 56 78"])).toBe("Camille Durand\n06 12 34 56 78");
    expect(lineOf(["  ", "Lyon"])).toBeNull();
    expect(lineOf([])).toBeNull();
  });
  it("ne garde jamais un numéro de carte entier", () => {
    expect(lineOf(["4242 4242 4242 1881", "09/28"])).toBe("•••• 1881\n09/28");
  });
});

describe("formsOf", () => {
  it("trouve la liste de chaque formulaire", () => {
    const found = TEMPLATES.flatMap((t) => [...formsOf(t.make())].flatMap(([id, f]) => f.receivers.map((r) => `${t.id} : ${r.form} > ${id}/${r.into}`)));
    expect(found).toEqual([
      "ecommerce : new-address > addresses/adresses", "ecommerce : new-card > cards/cartes", "ai-agent : new-tool > tools/outils", "saas : new-customer > customers/clients", "saas : invite > team/membres-2",
      "messaging : new-contact > contacts/contacts", "food : new-address > addresses/adresses", "food : new-card > cards/cartes", "tasks : new > home/taches-a-faire", "tasks : new-project > projects/content",
      "health : new-document > records/documents", "music : new-list > library/ma-musique",
    ]);
  });
  it("ouvre la fiche d'une ligne ajoutée, sauf si les lignes dessinées n'en ouvrent pas", () => {
    const opens = TEMPLATES.flatMap((t) => [...formsOf(t.make()).values()].flatMap((f) => f.receivers.map((r) => `${r.form} > ${r.opens?.navigate ?? "rien"}`)));
    expect(opens).toEqual([
      "new-address > rien", "new-card > rien", "new-tool > tool", "new-customer > customer", "invite > member", "new-contact > contact",
      "new-address > rien", "new-card > rien", "new > task", "new-project > rien", "new-document > document", "new-list > playlist",
    ]);
    const d = model("messaging");
    const sheet = JSON.stringify(sheetFor(d, d.screens.find((s) => s.id === "contact")!, "+Camille Durand\n06 12 34 56 78"));
    for (const said of ["Camille Durand", "06 12 34 56 78", '"CD"']) expect(sheet).toContain(said);
    expect(sheet).not.toContain("Zoé Lambert");
  });
  it("suit l'heure et le soignant jusqu'au rappel de l'accueil, sans toucher à la liste", () => {
    const forms = formsOf(model("health"));
    expect([...forms.get("doctor")!.keeps.get("prendre-rendez-vous")!.map((a) => a.name)]).toEqual(["doctor/creneaux", "doctor/title"]);
    for (const id of ["home", "confirm", "appointments"]) expect([...forms.get(id)!.quotes.values()].flat().map((q) => q.name)).toEqual(expect.arrayContaining(["doctor/creneaux", "doctor/title"]));
    expect(forms.get("home")!.quotes.size).toBe(2);
  });
  it("un réglage enregistré change la page, sans ajouter de ligne", () => {
    const forms = formsOf(model("social"));
    expect(forms.get("edit-profile")!.adds.size).toBe(0);
    expect(forms.get("profile")!.quotes.get("adam-morel")).toEqual([{ name: "edit-profile/champ-nom", drawn: "Adam Morel" }]);
  });
  it("ne garde jamais un mot de passe, et laisse le panier au panier", () => {
    const forms = formsOf(model("ecommerce"));
    expect(forms.get("login")!.keeps.size + forms.get("login")!.adds.size).toBe(0);
    expect(forms.get("product")!.keeps.size).toBe(0);
    expect(forms.get("cart")!.quotes.size).toBe(0);
  });
});

describe.each(TARGETS)("code %s", (target) => {
  const said = (d: Design, screen: string) => generateProject(d, target).files.find((f) => f.screenId === screen)!.content.replace(/\s+/g, " ");
  it("ajoute la ligne, la montre et la cherche", () => {
    const d = model("messaging");
    expect(said(d, "new-contact")).toMatch(/dded(NewContact|\(['"]new-contact['"]\))\.add\(\[?champNom, champTelephone/);
    expect(said(d, "contacts")).toMatch(/AddedLines/);
    expect(generateProject(d, target).files.some((f) => /added_?article/i.test(f.path))).toBe(true);
    expect(said(d, "contacts")).toMatch(/on_?open/i);
    expect(said(d, "contacts")).toMatch(/found(\.|::)fits/);
  });
  it("garde la réponse et la redit", () => {
    const d = model("health");
    expect(said(d, "doctor")).toMatch(/nswers\.keep\(.*creneaux\]/);
    expect(said(d, "appointments")).toMatch(/nswers\.say\( ?['"]Jeudi 12 juin à 9 h 15['"], ['"]doctor\/creneaux['"], ['"]9 h 15['"]/);
  });
  it("n'écrit ces fichiers que s'ils servent", () => {
    const paths = generateProject(model("fitness"), target).files.map((f) => f.path).join("\n");
    expect(paths).not.toMatch(/answers|added/i);
  });
  it("écrit un écran seul comme avec tous les autres", () => {
    const d = model("health");
    for (const f of generateProject(d, target).files.filter((x) => x.screenId)) expect(generateProject(d, target, f.screenId).files.find((x) => x.path === f.path)!.content).toBe(f.content);
  });
  it("garde les textes hostiles dans des chaînes", () => {
    const evil = "'; boum(); //${x} $y \\\\(x)";
    const d = JSON.parse(JSON.stringify(model("health")).replaceAll("Visite de contrôle", evil)) as Design;
    for (const f of generateProject(d, target).files.filter((x) => x.screenId)) expect(f.content.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\/\/.*/g, "''")).not.toContain("boum");
  });
});
