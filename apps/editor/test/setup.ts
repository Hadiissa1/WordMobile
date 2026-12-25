// Charge le vrai validateur Rust (WebAssembly) une fois pour tous les tests.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { loadValidator } from "../src/validator";

const wasm = readFileSync(resolve(__dirname, "../../../crates/validator-wasm/pkg/wordmobile_validator_wasm_bg.wasm"));
await loadValidator(wasm);

// Les tests voient tous les outils du studio ; « Plus » a le sien (studio.test.tsx).
const allTools = () => localStorage.setItem("wordmobile.tools", "all");
allTools();

afterEach(() => {
  cleanup();
  localStorage.clear();
  allTools();
  window.history.replaceState(null, "", "/");
});
