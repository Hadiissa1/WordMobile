/** Le code découpé en mots, pareil pour toutes les technos : de quoi comparer sans tenir compte de la mise en forme. */
import { type Hunk, diff, meet } from "./diff";

/** Comment chaque techno écrit l'id d'un élément. L'id est ajouté par WordMobile : son absence n'est pas une différence. */
export const ID_FORMS: RegExp[] = [/\bkey:\s*const Key\('([\w-]+)'\)/g, /\btestID="([\w-]+)"/g, /\.testTag\("([\w-]+)"\)/g, /\.accessibilityIdentifier\("([\w-]+)"\)/g];

export const idsIn = (code: string): string[] => ID_FORMS.flatMap((re) => [...code.matchAll(re)].map((m) => m[1]));
// En Compose, l'id seul laisse derrière lui un `Modifier` qui ne fait rien.
const withoutIds = (code: string): string => ID_FORMS.reduce((s, re) => s.replace(re, ""), code).replace(/\bmodifier = Modifier\s*(,|(?=\)))/g, "");

const WORD = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|[\p{L}_$][\p{L}\p{N}_$]*|\d+(?:\.\d+)?(?:[\p{L}_][\p{L}\p{N}_]*)?|[^\s]/gu;

/** Texte d'une chaîne, relu de TypeScript, Dart, Swift ou Kotlin. */
export function unquote(literal: string): string {
  return literal.slice(1, -1).replace(/\\(u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|[\s\S])/g, (_, c: string, long?: string, short?: string) => {
    const code = parseInt(long ?? short ?? "", 16);
    if (!Number.isNaN(code)) return code <= 0x10ffff ? String.fromCodePoint(code) : "";
    return { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "0": "\0" }[c] ?? c;
  });
}
/** Dans une fiche, `{article.show('Zoé')}` affiche un texte qui, réécrit, redevient un texte simple. */
export const SHOWN = /(?<!=)\{article\.show\(('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")\)\}/g;
const shown = (code: string) => code.replace(SHOWN, (_, s: string) => (/^[^{}<>&\\'"]+$/.test(s.slice(1, -1)) ? s.slice(1, -1) : `{${s}}`));
const quoted = (w: string) => w.length > 1 && /^['"`]/.test(w) && w.endsWith(w[0]);

/** Mots qui comptent : ni virgules, ni point-virgules, ni id ; une chaîne vaut par son texte. */
export function words(code: string): string[] {
  // `c['4xl']` et `space[3]` se lisent comme `c.primary` : d'un bloc, sans crochet qui se confonde avec un autre.
  // `styles.titre2` : le chiffre distingue deux copies, comme l'id.
  return (shown(withoutIds(code)).replace(/(\w)\[(\d+|'[^'\]]*'|"[^"\]]*")\]/g, "$1.$2").replace(/\b(styles\.[\w$]*?[A-Za-z_$])\d+\b/g, "$1").match(WORD) ?? []).filter((w) => w !== "," && w !== ";").map((w) => (quoted(w) ? `"${unquote(w)}` : w));
}
export const stringsIn = (list: readonly string[]): string[] => list.filter((w) => w.length > 0 && w[0] === '"' && w !== '"').map((w) => w.slice(1));

/** Parenthèses et guillemets sans leur pair. Un texte affiché peut en contenir : à comparer au code d'origine. */
export function loose(code: string): string {
  const open: string[] = [];
  const alone: string[] = [];
  for (const w of code.match(WORD) ?? []) {
    if ("([{".includes(w)) open.push(w);
    else if (")]}".includes(w)) {
      if (open.at(-1) === "([{"[")]}".indexOf(w)]) open.pop();
      else alone.push(w);
    } else if ("'\"`".includes(w)) alone.push(w);
  }
  // Balises : autant de « < » que de « > », sans compter les flèches.
  const signs = code.replace(/[=-]>|[<>]=/g, "").match(/[<>]/g) ?? [];
  const tags = signs.reduce((n, c) => n + (c === "<" ? 1 : -1), 0);
  return [...open, ...alone].sort().join("") + (tags ? `${tags}<` : "");
}

export type Bag = Map<string, number>;
export function bag(list: readonly string[]): Bag {
  const out: Bag = new Map();
  for (const w of list) out.set(w, (out.get(w) ?? 0) + 1);
  return out;
}
/** Ce que `a` a de plus que `b`. */
export function minus(a: Bag, b: Bag): Bag {
  const out: Bag = new Map();
  for (const [w, n] of a) if (n > (b.get(w) ?? 0)) out.set(w, n - (b.get(w) ?? 0));
  return out;
}
/** Un deux-points ou une parenthèse en commun ne prouve rien : seuls les mots comptent vraiment. */
const total = (b: Bag) => [...b].reduce((sum, [w, n]) => sum + n * (/[\p{L}\p{N}"]/u.test(w) ? 1 : 0.1), 0);

/** En dessous, il ne reste rien de ce qui a été tapé ; au-dessus, un essai a vraiment servi. */
export const NOTHING = 0.5;

/**
 * Ce qui sépare le code tapé du code d'un design essayé, les deux partant du
 * même code d'origine. Zéro : le design dit tout ce qui a été tapé.
 * `extra` : poids d'un mot que le générateur ajoute sans qu'on l'ait tapé.
 */
export function distance(base: readonly string[], typed: Hunk[], mine: readonly string[], theirs: readonly string[], extra = 1): number {
  let cost = 0;
  for (const m of meet(typed, diff(base, theirs))) {
    const [was, me, them] = [base.slice(...m.base), mine.slice(...m.mine), theirs.slice(...m.theirs)];
    // Seul le générateur a changé cet endroit : presque gratuit, mais un essai plus discret est préféré.
    if (m.who === "theirs") cost += 0.002 * (was.length + them.length);
    else if (m.who === "mine") cost += total(minus(bag(me), bag(was))) + total(minus(bag(was), bag(me))) || 1;
    else if (me.length !== them.length || me.some((w, i) => w !== them[i])) {
      const [w, x, t] = [bag(was), bag(me), bag(them)];
      const [added, gone, theirAdded, theirGone] = [minus(x, w), minus(w, x), minus(t, w), minus(w, t)];
      const missed = total(minus(added, theirAdded)) + total(minus(gone, theirGone));
      const more = total(minus(theirAdded, added)) + total(minus(theirGone, gone));
      cost += missed + extra * more || 1;
    }
  }
  return cost;
}
