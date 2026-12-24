/**
 * Le code gardé tel que la personne l'a écrit, quand l'écran ne sait pas le
 * montrer. Chaque fichier retient le code généré d'alors (`base`) et le texte
 * voulu (`mine`) : quand le design change, les deux changements se rencontrent.
 */
import { bag, minus, words } from "./words";
import { diff, meet } from "./diff";
import type { CodeFile, GeneratedProject } from "./common";

export interface Edited {
  base: string;
  mine: string;
  /** Un écran renommé change de fichier : son code le suit. */
  screenId?: string;
}
/** Par techno, puis par fichier. */
export type EditedCode = Record<string, Record<string, Edited>>;

export interface Merged {
  file: CodeFile;
  /** Lignes écrites par la personne. */
  own: Set<number>;
  /** Endroits changés à la fois dans le code et sur l'écran : le code de la personne y est gardé. */
  clashes: number;
}

const isImport = (line: string) => /^\s*import\b/.test(line);

/** Vrai si le code généré `them` dit déjà ce que la personne a changé de `was` à `me`. */
function says(was: string[], me: string[], them: string[]): boolean {
  const text = (l: string[]) => l.join("\n");
  const [m, t] = [words(text(me)), words(text(them))];
  if (m.length === t.length && m.every((w, i) => w === t[i])) return true;
  const [w, x, y] = [bag(words(text(was))), bag(m), bag(t)];
  const [added, gone] = [minus(x, w), minus(w, x)];
  if (!added.size && !gone.size) return false;
  if (minus(added, minus(y, w)).size || minus(gone, minus(w, y)).size) return false;
  // Seulement des retraits : le générateur ne doit rien remettre.
  return added.size > 0 || !minus(y, x).size;
}

export function mergeFile({ base, mine }: Edited, theirs: CodeFile): Merged {
  const split = (s: string) => s.replace(/\n$/, "").split("\n");
  const [b, m, t] = [split(base), split(mine), split(theirs.content)];
  const lines: { text: string; owner?: string; own?: boolean }[] = [];
  const give = (from: number, to: number) => {
    for (let i = from; i < to; i++) lines.push({ text: t[i], owner: theirs.owners?.[i] });
  };
  const keep = (from: number, to: number, owner?: string) => {
    for (let i = from; i < to; i++) lines.push({ text: m[i], owner, own: true });
  };
  let at = 0;
  let clashes = 0;
  for (const g of meet(diff(b, m), diff(b, t))) {
    give(at, g.theirs[0]);
    at = g.theirs[1];
    const [was, me, them] = [b.slice(...g.base), m.slice(...g.mine), t.slice(...g.theirs)];
    const near = theirs.owners?.[g.theirs[0]] ?? theirs.owners?.[g.theirs[0] - 1];
    if (g.who === "theirs" || says(was, me, them)) give(...g.theirs);
    else if (g.who === "mine") keep(...g.mine, near);
    else {
      // Les imports des deux côtés sont tous utiles.
      if ([...was, ...me, ...them].every((l) => !l.trim() || isImport(l))) {
        give(...g.theirs);
        for (let i = g.mine[0]; i < g.mine[1]; i++) if (isImport(m[i]) && !was.includes(m[i]) && !them.includes(m[i])) keep(i, i + 1);
        continue;
      }
      clashes++;
      keep(...g.mine, near);
    }
  }
  give(at, t.length);
  return {
    file: { ...theirs, content: `${lines.map((l) => l.text).join("\n")}\n`, owners: theirs.owners && lines.map((l) => l.owner) },
    own: new Set(lines.flatMap((l, i) => (l.own ? [i] : []))),
    clashes,
  };
}

export interface MergedProject extends GeneratedProject {
  /** Par fichier : ses lignes écrites à la main, et les endroits que l'écran voulait aussi changer. */
  own: Map<string, { lines: Set<number>; clashes: number }>;
  /** Code écrit à la main dans un fichier que le projet n'a plus (écran supprimé). Gardé, mais hors du projet. */
  orphans: { path: string; content: string }[];
}

/** Où va le code gardé sous `path` : le même fichier, ou celui de son écran renommé. */
const home = (files: CodeFile[], path: string, e: Edited) => files.find((f) => f.path === path) ?? (e.screenId ? files.find((f) => f.screenId === e.screenId) : undefined);

export function mergeProject(project: GeneratedProject, edits: Record<string, Edited> = {}): MergedProject {
  const own: MergedProject["own"] = new Map();
  const orphans: MergedProject["orphans"] = [];
  const done = new Map<string, CodeFile>();
  for (const [path, e] of Object.entries(edits)) {
    const file = home(project.files, path, e);
    if (!file || done.has(file.path)) {
      orphans.push({ path, content: e.mine });
      continue;
    }
    const m = mergeFile(e, file);
    done.set(file.path, m.file);
    if (m.own.size || m.file.content !== file.content) own.set(file.path, { lines: m.own, clashes: m.clashes });
  }
  return { ...project, files: project.files.map((f) => done.get(f.path) ?? f), own, orphans };
}

/** Range le nouveau code d'un fichier, ou l'oublie (`null`) quand l'écran le dit en entier. */
export function keepCode(code: EditedCode, target: string, file: CodeFile, next: Edited | null): EditedCode {
  const { [target]: old = {}, ...others } = code;
  const edits = Object.fromEntries(Object.entries(old).filter(([path, e]) => path !== file.path && !(e.screenId && e.screenId === file.screenId)));
  if (!next && Object.keys(edits).length === Object.keys(old).length) return code;
  if (next) edits[file.path] = { ...next, ...(file.screenId ? { screenId: file.screenId } : {}) };
  return Object.keys(edits).length ? { ...others, [target]: edits } : others;
}

/** Relu du navigateur : ce qui n'a pas la bonne forme est oublié. */
export function editedCode(v: unknown): EditedCode {
  const object = (x: unknown): [string, unknown][] => (x && typeof x === "object" && !Array.isArray(x) ? Object.entries(x) : []);
  const good = (e: unknown): e is Edited => !!e && typeof (e as Edited).base === "string" && typeof (e as Edited).mine === "string";
  return Object.fromEntries(object(v).map(([target, files]) => [target, Object.fromEntries(object(files).filter((f): f is [string, Edited] => good(f[1])))]));
}
