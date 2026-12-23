/**
 * Dictée (étape 18) : la reconnaissance vocale du navigateur, sans rien
 * d'autre. WordMobile ne reçoit jamais le son : seulement le texte, que la
 * personne relit avant de l'envoyer.
 */

/** Ce que l'on utilise de l'API Web Speech (TypeScript ne la décrit pas). */
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export function recognitionClass(): (new () => Recognition) | null {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Langues proposées, avec leur nom dans la langue. */
export const VOICE_LANGS: [code: string, label: string][] = [
  ["fr-FR", "Français"],
  ["en-US", "English"],
  ["ar-SA", "العربية"],
  ["es-ES", "Español"],
  ["de-DE", "Deutsch"],
  ["it-IT", "Italiano"],
  ["pt-BR", "Português"],
  ["tr-TR", "Türkçe"],
];

/** La langue du navigateur si elle est proposée, sinon le français. */
export function defaultLang(browser: string | undefined): string {
  const short = browser?.slice(0, 2).toLowerCase();
  return VOICE_LANGS.find(([code]) => code.slice(0, 2) === short)?.[0] ?? "fr-FR";
}

/**
 * Le texte entendu depuis le début. Chrome sur Android répète parfois toute la
 * phrase dans chaque résultat (« ajoute », « ajoute un », « ajoute un bouton ») :
 * un morceau qui reprend le précédent le remplace.
 */
export function heardText(results: ArrayLike<ArrayLike<{ transcript: string }>>): string {
  const parts: string[] = [];
  for (const r of Array.from(results)) {
    const text = (r[0]?.transcript ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const last = parts.at(-1);
    if (last && `${text.toLowerCase()} `.startsWith(`${last.toLowerCase()} `)) parts[parts.length - 1] = text;
    else parts.push(text);
  }
  return parts.join(" ");
}

/** Ajoute le texte entendu à ce qui est déjà écrit. */
export function appendHeard(before: string, heard: string, max: number): string {
  if (!heard) return before;
  const start = before.trimEnd();
  return `${start}${start ? " " : ""}${heard}`.slice(0, max);
}

/** Message d'une erreur de reconnaissance ; rien si la personne a arrêté. */
export function voiceError(code: string): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "no-speech":
      return "Rien entendu. Touchez le micro et parlez.";
    case "not-allowed":
    case "service-not-allowed":
      return "Le micro est bloqué. Autorisez-le dans les réglages du navigateur, ou écrivez la demande.";
    case "audio-capture":
      return "Aucun micro trouvé.";
    case "network":
      return "La reconnaissance vocale du navigateur ne répond pas. Réessayez, ou écrivez la demande.";
    case "language-not-supported":
      return "Ce navigateur ne comprend pas cette langue.";
    default:
      return "La dictée s'est arrêtée. Réessayez, ou écrivez la demande.";
  }
}
