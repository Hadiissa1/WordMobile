import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Design } from "../src/model/types";

export function shopyline(): Design {
  return JSON.parse(readFileSync(resolve(__dirname, "../../../examples/shopyline.wordmobile.json"), "utf8")) as Design;
}
