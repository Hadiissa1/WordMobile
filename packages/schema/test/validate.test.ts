import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { designJsonSchema, validateDesign } from "../src/index.js";
import { SCHEMA_VERSION, motionFields, upgradeDesign } from "../src/index.js";

const examplePath = fileURLToPath(new URL("../../../examples/shopyline.wordmobile.json", import.meta.url));
const load = () => JSON.parse(readFileSync(examplePath, "utf8"));

describe("validateDesign", () => {
  it("accepte l'exemple ShopyLine (2 écrans)", () => {
    const r = validateDesign(load());
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.design?.screens.map((s) => s.id)).toEqual(["home", "login"]);
  });

  it("refuse un type d'élément inconnu", () => {
    const d = load();
    d.screens[1].root.children[0].type = "slider";
    const r = validateDesign(d);
    expect(r.ok).toBe(false);
  });

  it("refuse une référence vers un token qui n'existe pas", () => {
    const d = load();
    d.screens[1].root.children[4].style.bg = "color.secondary";
    const r = validateDesign(d);
    expect(r.ok).toBe(false);
    expect(r.issues[0]).toMatchObject({ message: "token inconnu : color.secondary" });
    expect(r.issues[0].path).toContain("children[4].style.bg");
  });

  it("refuse un index d'espacement hors de l'échelle", () => {
    const d = load();
    d.screens[1].root.gap = "space.42";
    expect(validateDesign(d).issues).toContainEqual({ path: "screens[1].root.gap", message: "token inconnu : space.42" });
  });

  it("refuse deux éléments avec le même id dans un écran", () => {
    const d = load();
    d.screens[1].root.children[5].id = "submit";
    const r = validateDesign(d);
    expect(r.ok).toBe(false);
    expect(r.issues[0].message).toContain("id en double");
  });

  it("refuse deux écrans avec le même id", () => {
    const d = load();
    d.screens[1].id = "home";
    expect(validateDesign(d).issues).toContainEqual({ path: "screens[1].id", message: "id d'écran en double : home" });
  });

  it("refuse un onglet actif hors limites", () => {
    const d = load();
    d.screens[0].root.children[2].active = 9;
    expect(validateDesign(d).ok).toBe(false);
  });

  it("accepte une couleur hex en dur mais refuse une couleur mal formée", () => {
    const d = load();
    d.screens[1].root.children[4].style.bg = "#123456";
    expect(validateDesign(d).ok).toBe(true);
    d.screens[1].root.children[4].style.bg = "orange";
    expect(validateDesign(d).ok).toBe(false);
  });

  it("refuse une version de format inconnue", () => {
    const d = load();
    d.version = "9.9";
    expect(validateDesign(d).ok).toBe(false);
  });
});

describe("designJsonSchema", () => {
  it("produit un JSON Schema utilisable comme contrat pour l'IA", () => {
    const s = designJsonSchema() as { type?: string; properties?: Record<string, unknown> };
    expect(s.type).toBe("object");
    expect(Object.keys(s.properties ?? {})).toEqual(expect.arrayContaining(["version", "tokens", "screens"]));
  });
});

describe("format 0.2 (animations)", () => {
  it("upgradeDesign passe une 0.1 en 0.2 sans toucher au reste", () => {
    const old = { version: "0.1", project: "x" };
    expect(upgradeDesign(old)).toEqual({ version: SCHEMA_VERSION, project: "x" });
    expect(old.version).toBe("0.1");
    const current = { version: "0.2", project: "x" };
    expect(upgradeDesign(current)).toBe(current);
  });

  it("motionFields suit les règles du validateur Rust", () => {
    expect(motionFields("text")).toEqual(["enter"]);
    expect(motionFields("button")).toEqual(["enter", "press"]);
    expect(motionFields("column")).toEqual(["enter", "stagger", "loop"]);
    expect(motionFields("card")).toEqual(["enter", "press", "stagger", "loop"]);
  });
});
