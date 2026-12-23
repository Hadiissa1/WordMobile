/** Étape 17 : le prompt trouvé ailleurs, que l'IA traite comme une description. */

/** Le serveur refuse plus long (`MAX_IMPORT_CHARS`). */
export const MAX_IMPORT = 30_000;
/** Longueur maximum de « Votre demande ». */
export const MAX_PROMPT = 2_000;

/** Un texte collé qui ne tient pas dans la demande est un prompt importé : il serait coupé sans le dire. */
export function overflows(field: { value: string; selectionStart: number; selectionEnd: number }, pasted: string): boolean {
  return field.value.length - (field.selectionEnd - field.selectionStart) + pasted.length > MAX_PROMPT;
}
