/** Lecture du code dans l'éditeur : lignes nouvelles, et couleurs. */

/** Numéros des lignes de `after` qui n'étaient pas dans `before`. */
export function newLines(before: string[], after: string[]): Set<number> {
  let top = 0;
  while (top < before.length && top < after.length && before[top] === after[top]) top++;
  let end = 0;
  while (end < before.length - top && end < after.length - top && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  const a = before.slice(top, before.length - end);
  const b = after.slice(top, after.length - end);
  const fresh = new Set(b.map((_, i) => top + i));
  // Un autre fichier, ou presque : inutile de chercher ce qui a bougé.
  if (a.length * b.length > 400_000) return fresh;
  // Plus longue suite commune : ce qui y est n'a fait que se déplacer.
  const w = b.length + 1;
  const best = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i * w + j] = a[i] === b[j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) {
      fresh.delete(top + j);
      i++;
      j++;
    } else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++;
    else j++;
  }
  return fresh;
}

export type Piece = { text: string; kind?: "word" | "string" | "comment" | "name" | "number" };

const WORDS = /^(?:abstract|as|async|await|case|catch|class|const|default|else|enum|export|extends|false|final|finally|for|from|function|get|if|implements|import|is|let|new|null|override|required|return|static|super|switch|this|throw|true|try|type|typeof|undefined|var|void|while|with|fun|val|object|when|package|data|private|internal|sealed|companion|by|in|struct|func|let|some|self|nil|guard|init|extension|protocol|mutating)$/;
const TOKEN = /(\/\/.*|\/\*.*?(?:\*\/|$)|^\s*\*(?:\s.*|\/)?$)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|\b(\d[\w.]*)\b|([A-Za-z_$][\w$]*)/g;

/** Découpe une ligne de TypeScript, de Dart, de Kotlin, de Swift ou de JSON. Les autres fichiers restent sans couleur. */
export function pieces(line: string, path: string): Piece[] {
  if (!/\.(tsx?|dart|json|kts?|swift)$/.test(path)) return [{ text: line }];
  const out: Piece[] = [];
  let at = 0;
  for (const m of line.matchAll(TOKEN)) {
    const kind = m[1] ? "comment" : m[2] ? "string" : m[3] ? "number" : WORDS.test(m[0]) ? "word" : /^[A-Z]/.test(m[0]) ? "name" : undefined;
    if (!kind) continue;
    if (m.index > at) out.push({ text: line.slice(at, m.index) });
    out.push({ text: m[0], kind });
    at = m.index + m[0].length;
  }
  if (at < line.length || !out.length) out.push({ text: line.slice(at) });
  return out;
}
