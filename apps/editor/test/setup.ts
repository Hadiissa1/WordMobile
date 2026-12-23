// Charge le vrai validateur Rust (WebAssembly) une fois pour tous les tests.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { loadValidator } from "../src/validator";

const wasm = readFileSync(resolve(__dirname, "../../../crates/validator-wasm/pkg/wordmobile_validator_wasm_bg.wasm"));
await loadValidator(wasm);

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});
