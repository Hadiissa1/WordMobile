import { execFileSync } from "node:child_process";
import { webcrypto } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";
import { codeTargetOf, generateProject, type CodeTarget } from "../src/codegen";
import { comment, dartString, Names, camel, tsString } from "../src/codegen/common";
import { FolderError, MANIFEST, placeProject, syncFolder } from "../src/codegen/folder";
import { newLines, pieces } from "../src/codegen/lines";
import { zip } from "../src/codegen/zip";
import { CATALOG, makeElement } from "../src/model/catalog";
import { missingLinks } from "../src/model/pages";
import { TEMPLATES } from "../src/model/templates";
import { insertElement } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

const tout = (): Design => JSON.parse(readFileSync(resolve(__dirname, "tout.wordmobile.json"), "utf8")) as Design;
const TARGETS: CodeTarget[] = ["react-native", "flutter", "swiftui", "jetpack-compose"];
const HOSTILE = ["'; process.exit(1); '", "${process.env}", "$x ${y}", "\\", "\\'", "*/ boum(); /*", "`${1}`", "</Text>{boum()}", "a\nb\r\u2028c", "\"'", "{", "é😀"];

beforeAll(() => {
  // jsdom n'a pas les empreintes du navigateur.
  if (!crypto.subtle) Object.defineProperty(crypto, "subtle", { value: webcrypto.subtle });
});

function withButton(d: Design): Design {
  const s = d.screens[0];
  const button = { id: "nouveau", type: "button", label: "Mon bouton" } as Element;
  return { ...d, screens: [{ ...s, root: insertElement(s.root, s.root.id, button, 0) }, ...d.screens.slice(1)] };
}

it("garde les champs du bas au-dessus du clavier (React Native)", () => {
  const frame = generateProject(shopyline(), "react-native").files.find((f) => f.path === "src/components/Frame.tsx")!.content;
  // Dans la zone sûre, sinon l'espace du bas est compté deux fois.
  expect(frame).toMatch(/<SafeAreaView[\s\S]*<KeyboardAvoidingView behavior="padding"[\s\S]*\{children\}[\s\S]*<\/SafeAreaView>/);
});

it("montre le texte tapé et les rangées de cartes sur Android (React Native)", () => {
  const files = generateProject(tout(), "react-native").files;
  const read = (path: string) => files.find((f) => f.path === path)!.content;
  // Android lit une propriété `undefined` comme zéro : pas de clé du tout.
  expect(read("src/components/Input.tsx")).not.toMatch(/lineHeight: undefined|\[font\.body/);
  expect(read("src/screens/AccueilScreen.tsx")).toMatch(/cartes: \{ flexGrow: 0, flexShrink: 0 \}/);
});

describe.each(TARGETS)("code %s", (target) => {
  it("ajoute au code le bouton ajouté à l'écran, et rien d'autre", () => {
    const [before, after] = [shopyline(), withButton(shopyline())].map((d) => generateProject(d, target).files);
    const changed = after.filter((f) => before.find((b) => b.path === f.path)?.content !== f.content);
    expect(changed.map((f) => f.screenId)).toEqual(["home"]);
    const lines = changed[0].content.split("\n");
    const mine = lines.filter((_, i) => changed[0].owners![i] === "nouveau").join("\n");
    expect(mine).toMatch(target === "react-native" ? /<Button[^]*Mon bouton/ : /AppButton\([^]*["']Mon bouton["']/);
    const old = before.find((f) => f.path === changed[0].path)!.content.split("\n");
    const fresh = newLines(old, lines);
    expect(fresh.size).toBeGreaterThan(0);
    // Au plus un import en dehors de l'élément.
    expect([...fresh].filter((i) => changed[0].owners![i] !== "nouveau" && !lines[i].startsWith("import")).length).toBeLessThanOrEqual(target === "react-native" ? 4 : 0);
  });

  it("donne le même code pour le même design, sans deux fois le même fichier", () => {
    for (const d of [...TEMPLATES.map((t) => t.make()), shopyline(), tout()]) {
      const p = generateProject(d, target);
      expect(p.files).toEqual(generateProject(d, target).files);
      const paths = p.files.map((f) => f.path.toLowerCase());
      expect(new Set(paths).size).toBe(paths.length);
      for (const f of p.files) {
        expect(f.path).toMatch(/^[\w.-]+(\/[\w.-]+)*$/);
        expect(f.owners ? f.content : "", f.path).not.toMatch(/undefined|\[object|NaN/);
        if (f.owners) expect(f.owners.length).toBe(f.content.split("\n").length - 1);
      }
      expect(new Set(p.files.flatMap((f) => (f.screenId ? [f.screenId] : [])))).toEqual(new Set(d.screens.map((s) => s.id)));
    }
  });

  it("écrit ce qu'on ajoute dans chaque modèle : tableau, graphique, diagramme, dessin, 3D", () => {
    for (const t of TEMPLATES) {
      let d = t.make();
      const added: string[] = [];
      for (const type of ["table", "chart", "diagram", "drawing", "scene"]) {
        const entry = CATALOG.find((e) => makeElement(e, d.screens[0].root, d.tokens).type === type)!;
        const el = makeElement(entry, d.screens[0].root, d.tokens);
        added.push(el.id);
        d = { ...d, screens: d.screens.map((s, i) => (i ? s : { ...s, root: insertElement(s.root, "content", el, 1) })) };
      }
      expect(validateDesign(d).ok, t.id).toBe(true);
      const file = generateProject(d, target).files.find((f) => f.screenId === d.screens[0].id)!;
      for (const id of added) expect(file.owners, `${t.id} ${id}`).toContain(id);
      expect(missingLinks(d), t.id).toEqual([]);
    }
  });

  it("relie chaque élément du design à des lignes", () => {
    for (const d of [shopyline(), tout()]) {
      const p = generateProject(d, target);
      for (const s of d.screens) {
        const owners = new Set(p.files.find((f) => f.screenId === s.id)!.owners);
        const walk = (el: { id: string; children?: unknown[] }) => {
          expect(owners, `${s.id} ${el.id}`).toContain(el.id);
          (el.children as { id: string }[] | undefined)?.forEach(walk);
        };
        walk(s.root as never);
      }
    }
  });

  it("garde les textes hostiles dans des chaînes", () => {
    for (const text of HOSTILE) {
      const d = shopyline();
      const s = d.screens[0];
      const evil: Design = { ...d, project: text, screens: [{ ...s, name: text, root: { ...s.root, children: [{ id: "t", type: "text", content: text, notes: [{ text }] }] } as typeof s.root }] };
      const f = generateProject(evil, target).files.find((x) => x.screenId === s.id)!;
      expect(f.content).not.toMatch(/^\s*(boum|process)/m);
      if (target === "react-native") {
        const out = ts.transpileModule(f.content, { reportDiagnostics: true, fileName: "x.tsx", compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext } });
        expect(out.diagnostics?.map((x) => x.messageText), text).toEqual([]);
        expect(out.outputText).not.toMatch(/boum\(\)(?!.*[*'"`])/);
      }
    }
  });
});

it("dessine des couverts pour un restaurant, sans charger leur police ailleurs (React Native)", () => {
  const icon = (d: Design) => generateProject(d, "react-native").files.find((f) => f.path === "src/components/Icon.tsx")!.content;
  const plain = shopyline();
  const s = plain.screens[0];
  const pizza = { ...plain, screens: [{ ...s, root: insertElement(s.root, s.root.id, { id: "pizza", type: "icon", name: "pizza" } as Element, 0) }, ...plain.screens.slice(1)] };
  expect(icon(pizza)).toContain('name="restaurant"');
  expect(icon(plain)).not.toContain("MaterialIcons");
});

describe("textes et noms", () => {
  it("rend le texte exact une fois relu par TypeScript", () => {
    // La chaîne est relue par le compilateur, pas par une expression à nous.
    for (const text of HOSTILE) {
      const file = ts.createSourceFile("x.ts", tsString(text), ts.ScriptTarget.ESNext);
      expect(file.statements).toHaveLength(1);
      expect(((file.statements[0] as ts.ExpressionStatement).expression as ts.StringLiteral).text).toBe(text);
    }
  });
  it("neutralise ce qui aurait un sens en Dart", () => {
    expect(dartString("l'été $x ${y} \\ \n")).toBe("'l\\'été \\$x \\${y} \\\\ \\n'");
  });
  it("garde un commentaire sur une ligne, sans fin de commentaire", () => {
    expect(comment("a\n*/ b\u2028c")).toBe("a * / b c");
  });
  it("donne des noms valides et tous différents", () => {
    const n = new Names(camel, "couleur");
    const names = ["class", "4xl", "a-b", "a_b", "A-B", "é", "!!", "constructor", "__proto__"].map((x) => n.of(x));
    expect(new Set(names.map((x) => x.toLowerCase())).size).toBe(names.length);
    names.forEach((x) => expect(x).toMatch(/^[a-z]\w*$/));
    expect(names).not.toContain("class");
  });
  it("sait quelles technos ont du code", () => {
    expect([undefined, "react-native", "flutter", "swiftui", "jetpack-compose", "ionic", "constructor"].map(codeTargetOf)).toEqual(["react-native", "react-native", "flutter", "swiftui", "jetpack-compose", null, null]);
  });
  it("le design d'essai complet est valide", () => {
    expect(validateDesign(tout()).issues).toEqual([]);
  });
});

it("les projets React Native sont vérifiés avec les versions qu'ils demandent", () => {
  const fixed = JSON.parse(readFileSync(resolve(__dirname, "../scripts/check-react-native/package.json"), "utf8"));
  for (const d of [...TEMPLATES.map((t) => t.make()), shopyline(), tout()]) {
    const p = JSON.parse(generateProject(d, "react-native").files.find((f) => f.path === "package.json")!.content);
    expect(fixed.dependencies).toMatchObject(p.dependencies);
    expect(fixed.devDependencies).toMatchObject(p.devDependencies);
  }
});

describe("lignes", () => {
  it("ne signale que les lignes nouvelles", () => {
    expect([...newLines(["a", "b", "c", "d"], ["a", "x", "b", "c", "y", "d"])]).toEqual([1, 4]);
    expect([...newLines(["a"], ["a"])]).toEqual([]);
    expect([...newLines(["a", "b"], ["a"])]).toEqual([]);
  });
  it("colore sans perdre un caractère", () => {
    for (const target of TARGETS)
      for (const f of generateProject(tout(), target).files)
        for (const line of f.content.split("\n")) expect(pieces(line, f.path).map((p) => p.text).join("")).toBe(line);
  });
});

it("SwiftUI partage une ligne en parts inégales", () => {
  const files = generateProject(TEMPLATES.find((t) => t.id === "banking")!.make(), "swiftui").files;
  const budget = files.find((f) => f.path.endsWith("/BudgetScreen.swift"))!.content;
  for (const part of ["Shares {", ".share(62)", ".share(38)"]) expect(budget).toContain(part);
  expect(files.some((f) => f.path.endsWith("/Shares.swift"))).toBe(true);
  // Deux parts égales restent une ligne ordinaire.
  expect(files.find((f) => f.path.endsWith("/HomeScreen.swift"))!.content).not.toContain(".share(1)");
});

it("l'archive se lit avec un outil ordinaire", () => {
  const dir = mkdtempSync(join(tmpdir(), "wm-zip-"));
  try {
    writeFileSync(join(dir, "p.zip"), zip([{ path: "p/a.txt", content: "été" }, { path: "p/b/c.txt", content: "" }]));
    const script = "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print([(i.filename,z.read(i).decode()) for i in z.infolist()])";
    expect(execFileSync("python3", ["-I", "-c", script, join(dir, "p.zip")], { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf8" } }).trim()).toBe("[('p/a.txt', 'été'), ('p/b/c.txt', '')]");
  } finally {
    rmSync(dir, { recursive: true });
  }
});

/* ---------- Dossier relié ---------- */

const absent = () => Object.assign(new Error("absent"), { name: "NotFoundError" });
/** Dossier en mémoire, avec l'API du navigateur. */
class Dir {
  files = new Map<string, string>();
  dirs = new Map<string, Dir>();
  constructor(readonly name = "racine") {}
  async getDirectoryHandle(name: string, o?: { create?: boolean }) {
    if (!this.dirs.has(name)) {
      if (!o?.create) throw absent();
      this.dirs.set(name, new Dir(name));
    }
    return this.dirs.get(name)!;
  }
  async getFileHandle(name: string, o?: { create?: boolean }) {
    if (!this.files.has(name)) {
      if (!o?.create) throw absent();
      this.files.set(name, "");
    }
    let next = "";
    return {
      getFile: async () => ({ arrayBuffer: async () => new TextEncoder().encode(this.files.get(name)!).buffer }),
      createWritable: async () => ({ write: async (b: Uint8Array) => void (next = new TextDecoder().decode(b)), close: async () => void this.files.set(name, next) }),
    };
  }
  async removeEntry(name: string) {
    this.files.delete(name);
  }
  async *keys() {
    yield* [...this.files.keys(), ...this.dirs.keys()];
  }
  at(path: string): string | undefined {
    const parts = path.split("/");
    const name = parts.pop()!;
    return parts.reduce<Dir | undefined>((d, p) => d?.dirs.get(p), this)?.files.get(name);
  }
  set(path: string, text: string) {
    const parts = path.split("/");
    const name = parts.pop()!;
    parts.reduce((d, p) => d.dirs.get(p) ?? d.dirs.set(p, new Dir(p)).get(p)!, this as Dir).files.set(name, text);
  }
}
const handle = (d: Dir) => d as unknown as FileSystemDirectoryHandle;

describe("dossier relié", () => {
  const home = "src/screens/HomeScreen.tsx";
  const project = (d = shopyline()) => generateProject(d, "react-native");

  it("écrit tout, puis seulement ce qui change", async () => {
    const dir = new Dir();
    const first = await syncFolder(handle(dir), project());
    expect(first.written).toHaveLength(project().files.length);
    expect(dir.at(home)).toBe(project().files.find((f) => f.path === home)!.content);
    expect((await syncFolder(handle(dir), project())).written).toEqual([]);
    expect((await syncFolder(handle(dir), project(withButton(shopyline())))).written).toEqual([home]);
    expect(dir.at(home)).toContain("Mon bouton");
  });

  it("ne remplace ni ne supprime un fichier changé ailleurs", async () => {
    const dir = new Dir();
    await syncFolder(handle(dir), project());
    dir.set(home, "à moi");
    const login = "src/screens/LoginScreen.tsx";
    dir.set(login, "à moi aussi");
    dir.set("notes.txt", "rien à voir");
    const one = { ...withButton(shopyline()) };
    const r = await syncFolder(handle(dir), project({ ...one, screens: one.screens.slice(0, 1) }));
    expect(r.kept.sort()).toEqual([home, login]);
    expect([dir.at(home), dir.at(login), dir.at("notes.txt")]).toEqual(["à moi", "à moi aussi", "rien à voir"]);
  });

  it("retire l'écran supprimé du design", async () => {
    const dir = new Dir();
    await syncFolder(handle(dir), project());
    const d = shopyline();
    const r = await syncFolder(handle(dir), project({ ...d, screens: d.screens.slice(0, 1) }));
    expect(r.removed).toContain("src/screens/LoginScreen.tsx");
    expect(dir.at("src/screens/LoginScreen.tsx")).toBeUndefined();
  });

  it("reprend après une écriture coupée", async () => {
    const dir = new Dir();
    await syncFolder(handle(dir), project());
    const next = project(withButton(shopyline()));
    // L'onglet se ferme après le premier fichier : le manifeste est déjà écrit.
    const src = dir.dirs.get("src")!.dirs.get("screens")!;
    const open = src.getFileHandle.bind(src);
    src.getFileHandle = async (name, o) => {
      const h = await open(name, o);
      return o?.create ? { ...h, createWritable: async () => ({ write: async (b: Uint8Array) => void src.files.set(name, new TextDecoder().decode(b)), close: async () => Promise.reject(new Error("coupé")) }) } : h;
    };
    await expect(syncFolder(handle(dir), next)).rejects.toThrow("coupé");
    src.getFileHandle = open;
    const r = await syncFolder(handle(dir), project());
    expect(r.kept).toEqual([]);
    expect(dir.at(home)).not.toContain("Mon bouton");
  });

  it("choisit un endroit sans danger", async () => {
    const p = project();
    const empty = new Dir();
    expect(await placeProject(handle(empty), p)).toBe(empty);
    await syncFolder(handle(empty), p);
    expect(await placeProject(handle(empty), p)).toBe(empty);
    await expect(placeProject(handle(empty), generateProject(shopyline(), "flutter"))).rejects.toThrow(FolderError);

    const full = new Dir();
    full.set("photo.jpg", "x");
    expect((await placeProject(handle(full), p)).name).toBe(p.slug);
    full.set(`${p.slug}/index.ts`, "à quelqu'un");
    await expect(placeProject(handle(full), p)).rejects.toThrow(/pas écrit/);

    const broken = new Dir();
    broken.set(MANIFEST, "{");
    await expect(placeProject(handle(broken), p)).rejects.toThrow(/illisible/);
  });

  it("refuse un chemin qui sort du dossier", async () => {
    const p = project();
    await expect(syncFolder(handle(new Dir()), { ...p, files: [{ path: "../x", content: "" }] })).rejects.toThrow(/refusé/);
    const dir = new Dir();
    dir.set(MANIFEST, JSON.stringify({ format: "wordmobile-generated/1", target: p.target, slug: p.slug, files: { "../../secret": ["0"] } }));
    await expect(syncFolder(handle(dir), p)).rejects.toThrow(/refusé/);
  });
});
