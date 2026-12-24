import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { blankDesign } from "../src/model/blank";

// Un projet créé depuis Claude ou ChatGPT part du même style qu'un projet blanc.
it("le serveur MCP a les mêmes tokens de départ que l'éditeur", () => {
  const file = resolve(__dirname, "../../../crates/server/src/mcp/default_tokens.json");
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(blankDesign().tokens);
});
