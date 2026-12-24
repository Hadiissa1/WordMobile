/** Différences entre deux suites (lignes ou mots de code), et rencontre de deux changements du même texte. */

/** `a[a0..a1]` est devenu `b[b0..b1]`. */
export interface Hunk {
  a0: number;
  a1: number;
  b0: number;
  b1: number;
}

/** Au-delà, deux textes n'ont plus grand-chose en commun : on les échange en bloc. */
const MAX_EDITS = 1500;

export function diff(a: readonly string[], b: readonly string[]): Hunk[] {
  let top = 0;
  while (top < a.length && top < b.length && a[top] === b[top]) top++;
  let [ea, eb] = [a.length, b.length];
  while (ea > top && eb > top && a[ea - 1] === b[eb - 1]) {
    ea--;
    eb--;
  }
  const [n, m] = [ea - top, eb - top];
  if (!n && !m) return [];
  if (!n || !m) return [slide(a, b, { a0: top, a1: ea, b0: top, b1: eb })];
  // Myers : le plus petit nombre d'ajouts et de retraits.
  const max = Math.min(n + m, MAX_EDITS);
  const size = 2 * max + 2;
  const v = new Int32Array(size).fill(-1);
  const trace: Int32Array[] = [];
  v[max + 1] = 0;
  let found = -1;
  search: for (let d = 0; d <= max; d++) {
    trace.push(v.slice(max - d, max + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[max + k - 1] < v[max + k + 1]) ? v[max + k + 1] : v[max + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[top + x] === b[top + y]) {
        x++;
        y++;
      }
      v[max + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break search;
      }
    }
  }
  if (found < 0) return [{ a0: top, a1: ea, b0: top, b1: eb }];
  const hunks: Hunk[] = [];
  let [x, y] = [n, m];
  for (let d = found; d > 0; d--) {
    const row = trace[d];
    const at = (k: number) => row[k + d] ?? -1;
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const pk = down ? k + 1 : k - 1;
    const px = at(pk);
    const py = px - pk;
    const [a0, b0] = [top + px, top + py];
    const [a1, b1] = down ? [a0, b0 + 1] : [a0 + 1, b0];
    const next = hunks[0];
    if (next && next.a0 === a1 && next.b0 === b1) {
      next.a0 = a0;
      next.b0 = b0;
    } else hunks.unshift({ a0, a1, b0, b1 });
    [x, y] = [px, py];
  }
  return settle(a, b, hunks);
}

/** Pousse chaque bloc à sa première place ; deux blocs qui se touchent alors n'en font qu'un. */
function settle(a: readonly string[], b: readonly string[], hunks: Hunk[]): Hunk[] {
  const out: Hunk[] = [];
  for (const h of hunks) {
    let now = slide(a, b, h);
    for (let last = out.at(-1); last && last.a1 >= now.a0; last = out.at(-1)) {
      out.pop();
      now = slide(a, b, { a0: last.a0, a1: now.a1, b0: last.b0, b1: now.b1 });
    }
    out.push(now);
  }
  return out;
}

/** Un bloc ajouté au milieu de blocs semblables a plusieurs places possibles : toujours la première. */
function slide(a: readonly string[], b: readonly string[], h: Hunk): Hunk {
  if (h.a0 !== h.a1 && h.b0 !== h.b1) return h;
  const [text, from, to] = h.a0 === h.a1 ? [b, h.b0, h.b1] : [a, h.a0, h.a1];
  let by = 0;
  while (h.a0 - by > 0 && h.b0 - by > 0 && a[h.a0 - by - 1] === b[h.b0 - by - 1] && text[from - by - 1] === text[to - by - 1]) by++;
  return { a0: h.a0 - by, a1: h.a1 - by, b0: h.b0 - by, b1: h.b1 - by };
}

/** Un endroit changé d'un côté, de l'autre, ou des deux. Bornes dans l'origine, puis dans chaque version. */
export interface Meeting {
  base: [number, number];
  mine: [number, number];
  theirs: [number, number];
  who: "mine" | "theirs" | "both";
}

/** Range côte à côte deux changements de la même origine. */
export function meet(mine: Hunk[], theirs: Hunk[]): Meeting[] {
  const all = [...mine.map((h) => ({ h, who: "mine" as const })), ...theirs.map((h) => ({ h, who: "theirs" as const }))].sort((p, q) => p.h.a0 - q.h.a0 || p.h.a1 - q.h.a1);
  const out: Meeting[] = [];
  // Décalage de chaque version par rapport à l'origine, avant le changement suivant.
  const shift = { mine: 0, theirs: 0 };
  for (let i = 0; i < all.length; ) {
    let [a0, a1] = [all[i].h.a0, all[i].h.a1];
    const grown = { mine: 0, theirs: 0 };
    const seen = new Set<"mine" | "theirs">();
    do {
      const { h, who } = all[i++];
      a1 = Math.max(a1, h.a1);
      grown[who] += h.b1 - h.b0 - (h.a1 - h.a0);
      seen.add(who);
    } while (i < all.length && all[i].h.a0 <= a1);
    const range = (who: "mine" | "theirs"): [number, number] => [a0 + shift[who], a1 + shift[who] + grown[who]];
    out.push({ base: [a0, a1], mine: range("mine"), theirs: range("theirs"), who: seen.size === 2 ? "both" : [...seen][0] });
    shift.mine += grown.mine;
    shift.theirs += grown.theirs;
    a0 = a1;
  }
  return out;
}
