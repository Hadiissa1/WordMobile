// Charge les cas de conformance partagés et applique leurs patchs JSON
// (RFC 6902 : add, remove, replace). Utilisé par les tests TypeScript
// (packages/schema) et par le test du module WebAssembly.
import { readFileSync } from "node:fs";

const here = new URL(".", import.meta.url);
const read = (rel) => JSON.parse(readFileSync(new URL(rel, here), "utf8"));

function apply(doc, { op, path, value }) {
  const parts = path.split("/").slice(1).map((p) => p.replaceAll("~1", "/").replaceAll("~0", "~"));
  if (parts.length === 0) return structuredClone(value);
  const last = parts.pop();
  let target = doc;
  for (const p of parts) target = target[Array.isArray(target) ? Number(p) : p];
  if (op === "remove") {
    if (Array.isArray(target)) target.splice(Number(last), 1);
    else delete target[last];
  } else if (op === "add" || op === "replace") {
    if (op === "replace" && !(last in target)) throw new Error(`replace sur un champ absent : ${path}`);
    if (op === "add" && Array.isArray(target)) target.splice(Number(last), 0, structuredClone(value));
    else target[Array.isArray(target) ? Number(last) : last] = structuredClone(value);
  } else throw new Error(`opération non gérée : ${op}`);
  return doc;
}

/** @returns {Array<{ name: string, design: unknown, valid: boolean, issues: Array<{ path: string, code: string }> }>} */
export function loadCases() {
  const corpus = read("cases.json");
  const base = read(corpus.base);
  return corpus.cases.map((c) => ({
    name: c.name,
    design: c.patch.reduce(apply, structuredClone(base)),
    valid: c.valid,
    issues: c.issues,
  }));
}
