/** Sans accents ni majuscules, coupé en mots. */
function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[\s.,;:!?'’"«»()/+-]+/)
    .filter(Boolean);
}
const stem = (word: string) => (word.length > 3 ? word.replace(/[sx]$/, '') : word);

/** Chaque mot cherché commence un mot du texte ; « Pizzas » trouve « pizza ». */
export function matches(text: string, query: string): boolean {
  const all = words(text);
  return words(query).every((q) => all.some((w) => w.startsWith(stem(q))));
}

/**
 * Cherche dans les éléments d'un écran (`texts` : nom → textes où chercher).
 * Une demande vide montre tout ; plusieurs demandes s'ajoutent.
 */
export function search<Name extends string>(queries: string[], texts: Record<Name, string>) {
  const asked = queries.filter((q) => q.trim());
  const shown = new Set((Object.keys(texts) as Name[]).filter((name) => asked.every((q) => matches(texts[name], q))));
  return {
    /** Vrai si l'un de ces éléments reste affiché. */
    shows: (...names: Name[]) => names.some((name) => shown.has(name)),
    /** Un texte d'ailleurs répond-il aussi à la demande ? */
    fits: (text: string) => asked.every((q) => matches(text, q)),
    /** On cherche, et rien ne reste. */
    none: asked.length > 0 && shown.size === 0,
  };
}
