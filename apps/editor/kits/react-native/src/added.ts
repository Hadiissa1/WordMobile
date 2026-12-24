import { useSaved } from './saved';

/** `i` : son rang parmi toutes les lignes du formulaire. `article` : ce que sa fiche ouvre. */
export type AddedLine = { i: number; title: string; detail: string; article: string };

/** Un long numéro (carte, compte) ne garde que ses quatre derniers chiffres. */
const tidy = (text: string) =>
  text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\d(?:[ -]?\d){11,}/g, (n) => `•••• ${n.replace(/\D/g, '').slice(-4)}`);

/** Les lignes qu'un formulaire a ajoutées à une liste. `shows` : celles que la recherche laisse. */
export function useAdded(form: string, shows: (text: string) => boolean = () => true) {
  const [all, keep] = useSaved<string[]>(`added/${form}`, []);
  return {
    lines: all.flatMap((text, i): AddedLine[] => {
      const [title, detail = ''] = text.split('\n');
      return shows(text) ? [{ i, title, detail, article: `+${text}` }] : [];
    }),
    /** Le premier texte est le titre ; sans lui, rien n'est ajouté. */
    add: (...texts: string[]) => {
      const [title, ...rest] = texts.map(tidy);
      if (title) keep([...all, `${title}\n${rest.filter(Boolean).join(', ')}`]);
    },
    remove: (i: number) => keep(all.filter((_, n) => n !== i)),
  };
}
