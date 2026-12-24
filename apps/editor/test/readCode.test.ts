import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CODE_TARGETS, generateProject, type CodeFile, type CodeTarget } from "../src/codegen";
import { diff } from "../src/codegen/diff";
import { editedCode, keepCode, mergeFile, mergeProject } from "../src/codegen/merge";
import { readCode } from "../src/codegen/read";
import { loose, words } from "../src/codegen/words";
import { initialState, reducer } from "../src/model/store";
import { TEMPLATES } from "../src/model/templates";
import { duplicateElement, findById, insertElement, moveElement, removeElement, updateElement, updateStyle } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

const tout = (): Design => JSON.parse(readFileSync(resolve(__dirname, "tout.wordmobile.json"), "utf8")) as Design;
const valid = (d: Design) => validateDesign(d).ok;
const screenFile = (d: Design, target: CodeTarget, i = 0) => generateProject(d, target).files.find((f) => f.screenId === d.screens[i].id)!;
const named = (d: Design, target: CodeTarget, name: RegExp) => generateProject(d, target).files.find((f) => name.test(f.path))!;

function type(design: Design, target: CodeTarget, base: CodeFile, change: (text: string) => string) {
  const text = change(base.content);
  expect(text, "le test doit changer le code").not.toBe(base.content);
  return readCode({ design, target, path: base.path, base, text, valid, budget: BUDGET });
}
/** Lignes de la recherche (document 44) : elles répètent le texte des éléments, sans être leur texte. */
const DERIVED = /^\s*(['"][\w-]+['"](:| to) |\w+\d: |\{ title: |(title|page|text): )|[\])]\[\w+\]/;
/** Ces essais disent si la lecture est juste ; une machine chargée ne doit pas la couper en route. */
const BUDGET = 10_000;
const rootOf = (d: Design, i = 0) => d.screens[i].root;

const DESIGN: Design = {
  ...shopyline(),
  screens: [
    {
      id: "home",
      name: "Accueil",
      device: "iphone-15",
      root: {
        id: "root",
        type: "column",
        gap: "space.3",
        style: { bg: "color.background", padding: "space.4" },
        children: [
          { id: "titre", type: "text", content: "Bonjour", variant: "font.title" },
          { id: "sous", type: "text", content: "Une phrase", style: { color: "color.muted" } },
          { id: "acheter", type: "button", label: "Acheter", variant: "primary" },
          { id: "photo", type: "image", alt: "Un sac", style: { height: 180, radius: "radius.md" } },
        ],
      },
    },
    { id: "fiche", name: "Fiche", device: "iphone-15", root: { id: "r2", type: "column", children: [{ id: "t2", type: "text", content: "Bonjour" }] } },
  ],
} as Design;

beforeAll(() => {
  expect(validateDesign(DESIGN).issues ?? []).toEqual([]);
});

describe.each(CODE_TARGETS.map((t) => t.id))("du code %s à l'écran", (target) => {
  // Ce que chaque techno écrit à sa façon.
  const own = {
    "react-native": { button: '<Button label="Partager" />', theme: /tokens\.ts$/, primary: /(primary: '#)[0-9A-Fa-f]{6}/, first: "import { StyleSheet", extra: "import { x } from './x';", cut: ["Bonjour</Text>", "Salut</Text"] },
    flutter: { button: "AppButton(label: 'Partager', onTap: () {}),", theme: /theme\.dart$/, primary: /(primary\b[^\n]*0xFF)[0-9A-F]{6}/, first: "import ", extra: "import 'dart:math';", cut: ["'Bonjour'", "'Salut"] },
    swiftui: { button: 'AppButton(label: "Partager", action: { print("ok") })', theme: /Theme\.swift$/, primary: /(primary: Color\(rgba: 0x)[0-9A-F]{6}/, first: "import ", extra: "import Charts", cut: ['"Bonjour"', '"Salut'] },
    "jetpack-compose": { button: 'AppButton(label = "Partager", onClick = { println("ok") })', theme: /Theme\.kt$/, primary: /(primary = Color\(0xFF)[0-9A-F]{6}/, first: "import ", extra: "import kotlin.math.PI", cut: ['"Bonjour"', '"Salut'] },
  }[target];
  const file = () => screenFile(DESIGN, target);

  it("un texte changé dans le code change sur l'écran, et là seulement", () => {
    const r = type(DESIGN, target, file(), (s) => s.replace("Bonjour", "Bienvenue"));
    expect(r).toMatchObject({ complete: true, unfinished: false });
    expect(findById(rootOf(r.design), "titre")).toMatchObject({ content: "Bienvenue" });
    expect(r.design.screens[1]).toEqual(DESIGN.screens[1]);
  });

  it("deux changements d'un coup", () => {
    const r = type(DESIGN, target, file(), (s) => s.replace("Acheter", "Ajouter au panier").replace("180", "240"));
    expect(r.complete).toBe(true);
    expect(findById(rootOf(r.design), "acheter")).toMatchObject({ label: "Ajouter au panier" });
    expect(findById(rootOf(r.design), "photo")).toMatchObject({ style: { height: 240 } });
  });

  it("un bouton tapé dans le code apparaît sur l'écran", () => {
    const line = own.button;
    const at = file().owners!.indexOf("sous");
    const r = type(DESIGN, target, file(), (s) => {
      const lines = s.split("\n");
      return [...lines.slice(0, at), line, ...lines.slice(at)].join("\n");
    });
    const kids = (rootOf(r.design) as { children: Element[] }).children;
    expect(kids.map((c) => c.type)).toEqual(["text", "button", "text", "button", "image"]);
    expect(kids[1]).toMatchObject({ label: "Partager" });
    expect(new Set(kids.map((c) => c.id)).size).toBe(5);
  });

  it("un bouton tapé sans rien de plus se retrouve en entier sur l'écran", () => {
    const line = own.button.replace(/, (action: |onClick = |onTap: )(\(\) )?\{.*\}\)/, ")");
    const at = file().owners!.indexOf("sous");
    const r = type(DESIGN, target, file(), (s) => s.split("\n").flatMap((l, i) => (i === at ? [line, l] : [l])).join("\n"));
    expect((rootOf(r.design) as { children: Element[] }).children[1]).toMatchObject({ type: "button", label: "Partager" });
    expect(r.complete).toBe(true);
  });

  it("les lignes d'un élément effacées l'enlèvent de l'écran", () => {
    const f = file();
    const kept = f.content.split("\n").filter((_, i) => f.owners![i] !== "acheter").join("\n");
    const r = readCode({ design: DESIGN, target, path: f.path, base: f, text: kept, valid, budget: BUDGET });
    expect(r.complete).toBe(true);
    expect(findById(rootOf(r.design), "acheter")).toBeNull();
    expect((rootOf(r.design) as { children: Element[] }).children).toHaveLength(3);
  });

  it("une couleur du thème changée dans le code change partout", () => {
    const f = named(DESIGN, target, own.theme);
    const r = type(DESIGN, target, f, (s) => s.replace(own.primary, "$1C2410C"));
    expect(r.complete).toBe(true);
    expect(r.design.tokens.color.primary).toBe("#C2410C");
  });

  it("ce que l'écran ne sait pas montrer est signalé, sans rien casser", () => {
    const r = type(DESIGN, target, file(), (s) => s.replace(own.first, `${own.extra}\n${own.first}`));
    expect(r).toMatchObject({ complete: false, unfinished: false });
    expect(r.design).toEqual(DESIGN);
  });

  it("un code en cours de frappe ne touche pas l'écran", () => {
    const r = type(DESIGN, target, file(), (s) => s.replace(own.cut[0], own.cut[1]));
    expect(r).toMatchObject({ unfinished: true, complete: false });
    expect(r.design).toBe(DESIGN);
  });

  // Aller-retour : le code d'un design voisin, tapé à la main, doit redonner ce design.
  const near: [string, (root: Element) => Element][] = [
    ["couleur de fond", (r) => updateStyle(r, "acheter", { bg: "color.text" })],
    ["taille du texte", (r) => updateElement(r, "sous", { variant: "font.title" })],
    ["variante du bouton", (r) => updateElement(r, "acheter", { variant: "secondary" })],
    ["écart", (r) => updateElement(r, "root", { gap: "space.5" })],
    ["rayon", (r) => updateStyle(r, "photo", { radius: "radius.lg" })],
    ["cadrage", (r) => updateElement(r, "photo", { fit: "contain" })],
    ["lien vers une page", (r) => updateElement(r, "acheter", { action: { navigate: "fiche" } })],
    ["alignement", (r) => updateElement(r, "root", { align: "center" })],
    ["ombre", (r) => updateStyle(r, "photo", { shadow: "md" })],
    ["déplacement", (r) => moveElement(r, "acheter", -1)],
    ["copie", (r) => duplicateElement(r, "titre")!.root],
    ["icône ajoutée", (r) => insertElement(r, "root", { id: "coeur", type: "icon", name: "heart" } as Element, 2)],
    ["champ ajouté", (r) => insertElement(r, "root", { id: "mail", type: "input", placeholder: "Votre e-mail" } as Element, 1)],
    ["retrait", (r) => removeElement(r, "photo")],
  ];
  it.each(near)("aller-retour : %s", (_, change) => {
    const wanted = { ...DESIGN, screens: [{ ...DESIGN.screens[0], root: change(rootOf(DESIGN)) }, DESIGN.screens[1]] } as Design;
    expect(valid(wanted)).toBe(true);
    const [from, to] = [screenFile(DESIGN, target), screenFile(wanted, target)];
    const r = readCode({ design: DESIGN, target, path: from.path, base: from, text: to.content, valid, budget: BUDGET });
    expect(words(screenFile(r.design, target).content)).toEqual(words(to.content));
    expect(r.complete).toBe(true);
  });

  it("suit un texte réécrit dans une fiche", () => {
    const d = TEMPLATES.find((t) => t.id === "messaging")!.make();
    const f = generateProject(d, target).files.find((x) => x.screenId === "contact")!;
    for (const said of ["Zoé Lambert", "En ligne"]) {
      const r = readCode({ design: d, target, path: f.path, base: f, text: f.content.replace(new RegExp(`(show\\(['"])${said}`), "$1Nouveau texte"), valid, budget: BUDGET });
      expect(r.complete, said).toBe(true);
      expect(JSON.stringify(r.design.screens.find((s) => s.id === "contact"))).toContain('"Nouveau texte"');
    }
  });

  it("finit une lecture qui avance, même sur une machine lente", () => {
    const f = file();
    // Trois textes changés d'un coup : ils se lisent l'un après l'autre.
    const text = f.content.replace("Bonjour", "Bonsoir").replace("Une phrase", "Deux phrases").replace("Acheter", "Payer");
    let now = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => (now += 1));
    const read = (budget: number) => ((now = 0), readCode({ design: DESIGN, target, path: f.path, base: f, text, valid, budget }));
    read(BUDGET);
    const all = now;
    const r = read(Math.ceil(all / 2));
    clock.mockRestore();
    expect(r.complete).toBe(true);
  });

  it("change les textes de chaque modèle, vite", () => {
    for (const d of [...TEMPLATES.map((t) => t.make()), tout()]) {
      for (const f of generateProject(d, target).files.filter((x) => x.screenId).slice(0, 2)) {
        const at = f.content.split("\n").findIndex((l, i) => f.owners![i] && /['">][A-ZÀ-Ü][a-zà-ü]{3,}/.test(l) && !/^\s*(\/\/|\{\/\*)/.test(l) && !DERIVED.test(l));
        if (at < 0) continue;
        const lines = f.content.split("\n");
        lines[at] = lines[at].replace(/(['">])([A-ZÀ-Ü][a-zà-ü]{3,})/, "$1Nouveau$2");
        const text = lines.join("\n");
        // Temps de calcul, pas temps d'horloge : les autres tests tournent en même
        // temps. Le meilleur de deux essais, pour ne pas mesurer le démarrage.
        const time = () => {
          const start = process.cpuUsage();
          const r = readCode({ design: d, target, path: f.path, base: f, text, valid, budget: BUDGET });
          const { user, system } = process.cpuUsage(start);
          expect(r.complete, `${d.project} ${f.path} ${lines[at]}`).toBe(true);
          return (user + system) / 1000;
        };
        const first = time();
        expect(first < 1500 ? first : time()).toBeLessThan(1500);
      }
    }
  }, 30_000);
});

describe("le code gardé", () => {
  const file = (content: string): CodeFile => ({ path: "a.ts", content, owners: content.trim().split("\n").map((l) => l[0]) });
  const base = "a1\nb1\nc1\nd1\n";
  it("garde la ligne ajoutée à la main quand l'écran change ailleurs", () => {
    const m = mergeFile({ base, mine: "a1\nb1\nmoi()\nc1\nd1\n" }, file("a1\nb1\nc1\nd2\n"));
    expect(m.file.content).toBe("a1\nb1\nmoi()\nc1\nd2\n");
    expect([...m.own]).toEqual([2]);
    expect(m.clashes).toBe(0);
    expect(m.file.owners).toHaveLength(5);
  });
  it("au même endroit, garde le code de la personne et le compte", () => {
    const m = mergeFile({ base, mine: "a1\nb1\nmoi\nd1\n" }, file("a1\nb1\nautre\nd1\n"));
    expect(m.file.content).toBe("a1\nb1\nmoi\nd1\n");
    expect(m.clashes).toBe(1);
  });
  it("ne garde rien de ce que l'écran dit déjà", () => {
    const m = mergeFile({ base, mine: "a1\nb1\n  c9\nd1\n" }, file("a1\nb1\nc9\nd1\n"));
    expect(m.own.size).toBe(0);
    expect(m.file.content).toBe("a1\nb1\nc9\nd1\n");
  });
});

describe("le code gardé avec le projet", () => {
  const project = generateProject(DESIGN, "flutter");
  const home = project.files.find((f) => f.screenId === "home")!;
  const kept = keepCode({}, "flutter", home, { base: home.content, mine: `// à moi\n${home.content}` });

  it("va dans le projet, et suit l'écran renommé", () => {
    const m = mergeProject(project, kept.flutter);
    expect(m.files.find((f) => f.path === home.path)!.content).toMatch(/^\/\/ à moi\n/);
    expect([...m.own.get(home.path)!.lines]).toEqual([0]);
    const moved = { ...project, files: project.files.map((f) => (f === home ? { ...f, path: "lib/screens/autre.dart" } : f)) };
    expect(mergeProject(moved, kept.flutter).files.find((f) => f.path === "lib/screens/autre.dart")!.content).toMatch(/^\/\/ à moi/);
  });
  it("reste retrouvable quand l'écran est supprimé, hors du projet", () => {
    const m = mergeProject({ ...project, files: project.files.filter((f) => f !== home) }, kept.flutter);
    expect(m.orphans.map((o) => o.path)).toEqual([home.path]);
    expect(m.files.some((f) => f.content.includes("à moi"))).toBe(false);
  });
  it("s'oublie, s'annule et se rétablit", () => {
    expect(keepCode(kept, "flutter", home, null)).toEqual({});
    expect(keepCode({}, "flutter", home, null)).toEqual({});
    let s = reducer(initialState(DESIGN), { type: "edit", design: DESIGN, code: kept });
    expect(s.code).toBe(kept);
    s = reducer(s, { type: "undo" });
    expect(s.code).toEqual({});
    expect(reducer(s, { type: "redo" }).code).toBe(kept);
    expect(reducer(s, { type: "load", design: DESIGN, code: kept }).code).toBe(kept);
  });
  it("relit ce navigateur sans se fier à la forme", () => {
    expect(editedCode(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
    for (const bad of [null, 3, "x", [], { flutter: 3 }, { flutter: { "a.dart": { base: 1, mine: "" } } }]) expect(Object.values(editedCode(bad)).every((f) => !Object.keys(f).length)).toBe(true);
  });
  it("une deuxième frappe garde la première ligne à la main et change l'écran", () => {
    const before = mergeProject(project, kept.flutter).files.find((f) => f.path === home.path)!.content;
    const r = readCode({ design: DESIGN, target: "flutter", path: home.path, base: home, before, text: before.replace("Acheter", "Payer"), valid, budget: BUDGET });
    expect(findById(rootOf(r.design), "acheter")).toMatchObject({ label: "Payer" });
    expect(r.complete).toBe(false);
  });
});

describe("comparer", () => {
  it("refait b en partant de a", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let k = 0; k < 400; k++) {
      const make = () => Array.from({ length: rnd(14) }, () => "abcd"[rnd(4)]);
      const [a, b] = [make(), make()];
      const out: string[] = [];
      let at = 0;
      for (const h of diff(a, b)) {
        expect(h.a0).toBeGreaterThanOrEqual(at);
        out.push(...a.slice(at, h.a0));
        expect(out.length).toBe(h.b0);
        out.push(...b.slice(h.b0, h.b1));
        at = h.a1;
      }
      expect([...out, ...a.slice(at)]).toEqual(b);
    }
  });
  it("lit les textes de la même façon dans toutes les technos", () => {
    expect(words("Text('L\\'été \\$x', key: const Key('a'))")).toEqual(words('Text("L\'été $x", )'));
    expect(loose("a(b[1])")).toBe("");
    expect(loose("a(b[1)")).not.toBe("");
  });
});
