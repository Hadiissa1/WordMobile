/**
 * Mise en lignes de Kotlin et de Swift : un appel, ses arguments, son bloc
 * d'enfants, puis ce qui s'enchaîne derrière. Les deux langues ne diffèrent
 * que par quelques signes.
 */
import { indent, type Line } from "./common";

export interface Block {
  call: string;
  args?: Arg[];
  /** Un nom seul, sans parenthèses : `Modifier`. */
  bare?: boolean;
  /** Enfants, entre accolades. */
  body?: Doc[];
  /** Nom du paramètre du bloc. */
  param?: string;
  /** Ce qui s'enchaîne : `.padding(16.dp)`. */
  chain?: Doc[];
  id?: string;
  notes?: string[];
  /** Dans un bloc : affiché seulement si c'est vrai. */
  when?: Doc;
  /** Dans un bloc : répété, par `for (item in items) {` ou `ForEach(items) { item in`. */
  loop?: string;
}
/** Un morceau simple, un appel, ou une liste. */
export type Doc = string | Block | { items: Doc[] };
export type Arg = [name: string | null, value: Doc];

export interface Syntax {
  width: number;
  named: string;
  list: [string, string];
  /** Virgule après le dernier argument d'une liste en lignes. */
  trailing: string;
  param: string;
  /** Ce qui entoure une condition. */
  test: [string, string];
  /** Décalage de ce qui s'enchaîne après une vue écrite sur plusieurs lignes. */
  afterBody: number;
}
export const KOTLIN: Syntax = { width: 100, named: " = ", list: ["listOf(", ")"], trailing: ",", param: " ->", test: ["if (", ") {"], afterBody: 4 };
export const SWIFT: Syntax = { width: 100, named: ": ", list: ["[", "]"], trailing: "", param: " in", test: ["if ", " {"], afterBody: 0 };

export const block = (call: string, args: (Arg | null | undefined | false)[] = [], more: Partial<Block> = {}): Block => ({ call, args: args.filter((a): a is Arg => !!a), ...more });

const STEP = 4;
const isItems = (d: Doc): d is { items: Doc[] } => typeof d === "object" && "items" in d;
const argsOf = (d: Exclude<Doc, string>): Arg[] => (isItems(d) ? d.items.map((x): Arg => [null, x]) : (d.args ?? []));

export function printer(s: Syntax) {
  /** Chaque morceau est relu à tous les niveaux au-dessus de lui : il n'est écrit qu'une fois. */
  const flats = new WeakMap<object, string | null>();
  /** Sur une ligne, ou `null` : un bloc d'enfants garde ses propres lignes. */
  function flat(d: Doc): string | null {
    if (typeof d === "string") return d;
    let text = flats.get(d);
    if (text !== undefined) return text;
    text = null;
    if (isItems(d) || !d.body?.length) {
      const parts = argsOf(d).map(([name, v]) => {
        const one = flat(v);
        return one === null ? null : name ? name + s.named + one : one;
      });
      const chain = isItems(d) ? [] : (d.chain ?? []).map(flat);
      if (!parts.includes(null) && !chain.includes(null)) {
        const [open, close] = isItems(d) ? s.list : d.bare ? [d.call, ""] : [`${d.call}(`, ")"];
        text = open + parts.join(", ") + close + chain.join("");
      }
    }
    flats.set(d, text);
    return text;
  }

  function print(d: Doc, id: string | undefined, room = s.width, before = "", after = ""): Line[] {
    const own = (typeof d === "object" && !isItems(d) && d.id) || id;
    const one = flat(d);
    if (typeof d === "string" || (one !== null && before.length + one.length + after.length <= room)) return [{ text: before + one + after, id: own }];
    const args = argsOf(d);
    const body = isItems(d) ? undefined : d.body?.length ? d.body : undefined;
    const chain = isItems(d) ? [] : (d.chain ?? []);
    const [open, close] = isItems(d) ? s.list : d.bare ? [d.call, ""] : [`${d.call}(`, ")"];
    const lines: Line[] = [];
    // L'en-tête : sur une ligne si les arguments y tiennent.
    const parts = args.map(([name, v]) => {
      const f = flat(v);
      return f === null ? null : name ? name + s.named + f : f;
    });
    const tail = body ? ` {${!isItems(d) && d.param ? ` ${d.param}${s.param}` : ""}` : chain.length ? "" : after;
    const head = parts.includes(null) ? null : before + (body && !args.length ? open.slice(0, -1) : open + parts.join(", ") + close);
    if (head !== null && head.length + tail.length <= room) lines.push({ text: head + tail, id: own });
    else {
      lines.push({ text: before + open, id: own });
      args.forEach(([name, v], i) => lines.push(...indent(print(v, own, room - STEP, name ? name + s.named : "", i < args.length - 1 ? "," : s.trailing), STEP)));
      lines.push({ text: close + tail, id: own });
    }
    const broken = lines.length > 1;
    if (body) {
      for (const child of body) {
        const named = typeof child === "object" && !isItems(child) ? child : undefined;
        const mine = named?.id ?? own;
        const deep = named?.when === undefined && !named?.loop ? STEP : 2 * STEP;
        if (named?.when !== undefined) lines.push(...indent(print(named.when, mine, room - STEP, s.test[0], s.test[1]), STEP));
        else if (named?.loop) lines.push({ text: `${" ".repeat(STEP)}${named.loop}`, id: mine });
        lines.push(...(named?.notes ?? []).map((n): Line => ({ text: `${" ".repeat(deep)}// ${n}`, id: mine })));
        lines.push(...indent(print(child, own, room - deep), deep));
        if (deep > STEP) lines.push({ text: `${" ".repeat(STEP)}}`, id: mine });
      }
      lines.push({ text: `}${chain.length ? "" : after}`, id: own });
    }
    const by = body || broken ? s.afterBody : STEP;
    chain.forEach((c, i) => lines.push(...indent(print(c, own, room - by, "", i === chain.length - 1 ? after : ""), by)));
    return lines;
  }
  return print;
}
