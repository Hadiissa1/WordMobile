import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript partagé, sans déclaration de types
import { loadCases } from "../../../conformance/cases.mjs";
import { validateDesign } from "../src/index.js";

interface Case {
  name: string;
  design: unknown;
  valid: boolean;
  issues: Array<{ path: string; code: string }>;
}

// Mêmes cas que le validateur Rust (crates/validator/tests/conformance.rs) :
// on vérifie ici le verdict et l'emplacement de chaque problème attendu.
describe("parité avec le validateur Rust (conformance/cases.json)", () => {
  for (const c of loadCases() as Case[]) {
    it(c.name, () => {
      const r = validateDesign(c.design);
      expect(r.ok, JSON.stringify(r.issues)).toBe(c.valid);
      const paths = r.issues.map((i) => i.path);
      for (const want of c.issues) expect(paths).toContain(want.path);
    });
  }
});
