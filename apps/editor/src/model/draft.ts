/** Où l'éditeur garde, dans ce navigateur, le design en cours. */
export const DRAFT_KEY = "wordmobile.draft.v1";

/** Le nom du design en cours, sans charger l'éditeur ; `null` : rien n'est commencé. */
export function draftName(): string | null {
  try {
    const project: unknown = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null")?.design?.project;
    return typeof project === "string" ? project : null;
  } catch {
    return null;
  }
}
