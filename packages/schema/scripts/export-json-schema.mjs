// Écrit le JSON Schema du format dans schema/wordmobile.schema.json (à la racine du dépôt).
import { mkdirSync, writeFileSync } from "node:fs";
import { designJsonSchema } from "../dist/index.js";

const out = new URL("../../../schema/wordmobile.schema.json", import.meta.url);
mkdirSync(new URL(".", out), { recursive: true });
writeFileSync(out, JSON.stringify(designJsonSchema(), null, 2) + "\n");
console.log("JSON Schema écrit dans", out.pathname);
