import { z } from "zod";
import { Design } from "./design.js";

export * from "./tokens.js";
export * from "./elements.js";
export * from "./design.js";
export * from "./validate.js";

/** JSON Schema du format WordMobile : contrat de sortie pour l'IA et pour les outils externes. */
export function designJsonSchema(): unknown {
  return z.toJSONSchema(Design, { unrepresentable: "any", reused: "ref" });
}
