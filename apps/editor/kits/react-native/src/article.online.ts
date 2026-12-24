import { useRoute } from '@react-navigation/native';

import { articles, type Article, type ArticleId } from './articles';
import { useCatalog } from './catalog';
import { amountOf, withAmount } from './money';

/**
 * L'article de cette fiche : celui qu'on a touché, sinon celui pour lequel elle
 * est dessinée (`drawn`), au nom et au prix de la base. `show` donne un texte du
 * dessin pour l'article ouvert.
 */
export function useArticle(drawnId: ArticleId) {
  const catalog = useCatalog();
  const asked = (useRoute().params as { article?: string } | undefined)?.article;
  const drawn: Article = articles[drawnId];
  const found = asked === undefined ? undefined : catalog.article(asked);
  const id: string = found && asked !== undefined ? asked : drawnId;
  const open: Article = found ?? catalog.article(drawnId) ?? drawn;
  const same = id === drawnId;
  return {
    id,
    title: open.title,
    price: open.price,
    show: (text: string) => {
      const said = text.replace(/\s+/g, ' ').trim();
      if (open === drawn) return text;
      if (said === drawn.title) return open.title;
      if (said === drawn.detail) return open.detail ?? '';
      if (said === drawn.initials) return open.initials ?? '';
      if (said === drawn.price) return open.price;
      return open.price ? withAmount(text, amountOf(open.price)) : text;
    },
    /** Photo de l'article, ou celle du dessin. */
    src: (src?: string) => open.image?.src ?? (same || !open.image ? src : undefined),
    alt: (alt: string) => (same || !open.image ? alt : open.image.alt),
    /** Chaque article a son favori. */
    saved: (name: string) => (same ? name : `${name}/${id}`),
  };
}
