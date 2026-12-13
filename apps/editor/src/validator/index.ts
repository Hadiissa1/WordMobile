/**
 * Le validateur Rust, compilé en WebAssembly (crates/validator-wasm).
 * Ce sont exactement les règles du serveur : un design accepté ici est
 * accepté à l'enregistrement.
 */
import init, { validate as wasmValidate, schemaVersion } from "@wordmobile/validator-wasm";

export interface Issue {
  path: string;
  code: string;
  message: string;
}
export interface Report {
  ok: boolean;
  issues: Issue[];
}

let ready: Promise<void> | null = null;

/** Charge le module (une seule fois). `source` sert aux tests hors navigateur. */
export function loadValidator(source?: BufferSource): Promise<void> {
  if (!ready) ready = init(source ? { module_or_path: source } : undefined).then(() => undefined);
  return ready;
}

/** Valide un design déjà chargé en mémoire. Appeler `loadValidator` avant. */
export function validateDesign(design: unknown): Report {
  return JSON.parse(wasmValidate(JSON.stringify(design))) as Report;
}

/** Valide un texte JSON tel quel (fichier importé). */
export function validateText(text: string): Report {
  return JSON.parse(wasmValidate(text)) as Report;
}

export function validatorSchemaVersion(): string {
  return schemaVersion();
}

/** Problèmes qui empêchent d'ouvrir le fichier (la structure elle-même est cassée). */
const BLOCKING = new Set(["invalid_json", "too_large", "too_deep", "too_many", "wrong_type", "missing_field"]);

/**
 * Un design peut-il être ouvert dans l'éditeur ? Oui s'il est valide, ou si
 * ses seuls problèmes se corrigent dans l'éditeur (token inconnu, id en
 * double...). Non si sa structure est cassée.
 */
export function canOpen(report: Report): boolean {
  return report.issues.every((i) => !BLOCKING.has(i.code) && !(i.code === "invalid_value" && /(^|\.)type$/.test(i.path)));
}
