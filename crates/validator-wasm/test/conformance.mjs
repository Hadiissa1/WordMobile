// Vérifie que le validateur compilé en WebAssembly donne exactement les
// mêmes résultats que la version native sur les cas partagés.
// Prérequis : `crates/validator-wasm/build.sh`. Lancer : node --test crates/validator-wasm/test/conformance.mjs
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadCases } from "../../../conformance/cases.mjs";
import { initSync, validate, schemaVersion } from "../pkg/wordmobile_validator_wasm.js";

initSync({ module: readFileSync(new URL("../pkg/wordmobile_validator_wasm_bg.wasm", import.meta.url)) });

test("version du format", () => assert.equal(schemaVersion(), "0.1"));

for (const c of loadCases()) {
  test(c.name, () => {
    const report = JSON.parse(validate(JSON.stringify(c.design)));
    assert.equal(report.ok, c.valid);
    assert.deepEqual(report.issues.map(({ path, code }) => ({ path, code })), c.issues);
    for (const i of report.issues) assert.equal(typeof i.message, "string");
  });
}

test("JSON invalide et entrée énorme ne font pas planter", () => {
  assert.equal(JSON.parse(validate("{ pas du json")).issues[0].code, "invalid_json");
  assert.equal(JSON.parse(validate("[".repeat(100000))).issues[0].code, "too_deep");
});
