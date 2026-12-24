import type { Article } from './articles';

/** La fiche d'une ligne ajoutée par un formulaire : son identifiant est « + », puis son texte. */
export function addedArticle(id: string): Article | undefined {
  if (!id.startsWith('+')) return undefined;
  const [title, detail = ''] = id.slice(1).split('\n');
  const words = title.split(/[\s-]+/).filter((w) => /^[^\d!-/:-@•]/.test(w));
  const initials = words.slice(-2).map((w) => w[0].toUpperCase()).join('');
  return { title, price: '', initials, detail, image: { alt: title } };
}
