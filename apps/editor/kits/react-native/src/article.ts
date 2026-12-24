import { useRoute } from '@react-navigation/native';

import { articles, type Article, type ArticleId } from './articles';
import { amountOf, withAmount } from './money';

/**
 * L'article de cette fiche : celui qu'on a touché, sinon celui pour lequel elle
 * est dessinée (`drawn`). `show` donne un texte du dessin pour l'article ouvert.
 */
export function useArticle(drawnId: ArticleId) {
  const asked = (useRoute().params as { article?: string } | undefined)?.article;
  const id = asked !== undefined && Object.hasOwn(articles, asked) ? (asked as ArticleId) : drawnId;
  const drawn: Article = articles[drawnId];
  const open: Article = articles[id];
  const same = id === drawnId;
  return {
    id,
    title: open.title,
    price: open.price,
    show: (text: string) => {
      const said = text.replace(/\s+/g, ' ').trim();
      if (same) return text;
      if (said === drawn.title) return open.title;
      if (said === drawn.detail) return open.detail ?? '';
      if (said === drawn.initials) return open.initials ?? '';
      return open.price ? withAmount(text, amountOf(open.price)) : text;
    },
    /** Photo de l'article, ou celle du dessin. */
    src: (src?: string) => (same || !open.image ? src : open.image.src),
    alt: (alt: string) => (same || !open.image ? alt : open.image.alt),
    /** Chaque article a son favori. */
    saved: (name: string) => (same ? name : `${name}/${id}`),
  };
}
