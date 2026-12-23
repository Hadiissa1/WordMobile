import { fireEvent, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Design } from "../src/model/types";

export function shopyline(): Design {
  return JSON.parse(readFileSync(resolve(__dirname, "../../../examples/shopyline.wordmobile.json"), "utf8")) as Design;
}

/** Passe la page de démarrage : exemple blanc, langage pas encore décidé. */
export function startBlank(): void {
  fireEvent.click(screen.getByRole("button", { name: /Pas encore décidé/ }));
  fireEvent.click(screen.getByRole("button", { name: "Commencer" }));
}
