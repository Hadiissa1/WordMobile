import { amountOf, PRICE, withAmount } from './money';
import { useSaved } from './saved';

/** Ce qu'on a choisi ou tapé, gardé en validant, et redit par les pages d'après. */
export function useAnswers() {
  const [kept, keep] = useSaved<Record<string, string>>('answers', {});
  return {
    keep: (answers: Record<string, string>) => keep({ ...kept, ...answers }),
    read: (name: string) => kept[name] ?? '',
    /** `drawn` est la réponse écrite dans le dessin : celle gardée sous `name` la remplace. */
    say: (text: string, name: string, drawn: string) => {
      const said = kept[name]?.trim();
      if (!said) return text;
      if (!PRICE.test(drawn)) return text.replace(drawn, () => said);
      return /\d/.test(said) ? text.replace(drawn, () => withAmount(drawn, amountOf(`${said} €`))) : text;
    },
  };
}
