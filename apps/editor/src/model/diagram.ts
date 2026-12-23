/**
 * Placement automatique d'un diagramme : chaque nœud va au niveau qui suit
 * celui de ses prédécesseurs, puis les nœuds d'un niveau se rapprochent de
 * ceux auxquels ils sont reliés. Tout est pur et sans mesure du navigateur.
 */
import type { ElementOf } from "./types";

type Diagram = ElementOf<"diagram">;
export type DiagramNode = Diagram["nodes"][number];
type P = [number, number];

export interface PlacedNode {
  node: DiagramNode;
  /** Centre. */
  x: number;
  y: number;
  w: number;
  h: number;
  lines: string[];
}
export interface PlacedLink {
  /** Tracé SVG, sans la flèche. */
  d: string;
  /** Pointe de la flèche : trois points. */
  arrow: P[];
  label?: { x: number; y: number; text: string };
}
export interface DiagramLayout {
  width: number;
  height: number;
  nodes: PlacedNode[];
  links: PlacedLink[];
}

export const NODE_FONT = 13;
const LINE = 17;
const CHAR = 7;
const MAX_CHARS = 18;
const PAD = 8;
const GAP = 18;
const LEVEL_GAP = 40;

/** Coupe un texte en lignes courtes, trois au plus. */
export function wrap(text: string, max = MAX_CHARS): string[] {
  const lines: string[] = [""];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last && last.length + 1 + word.length > max) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  const kept = lines.slice(0, 3).map((l) => (l.length > max ? `${l.slice(0, max - 1)}…` : l));
  if (lines.length > 3 && !kept[2].endsWith("…")) kept[2] += "…";
  return kept;
}

/** Niveau de chaque nœud ; un lien qui revient en arrière (boucle) ne compte pas. */
function levels(el: Diagram): Map<string, number> {
  const next = new Map(el.nodes.map((n) => [n.id, [] as string[]]));
  for (const l of el.links) if (l.from !== l.to) next.get(l.from)?.push(l.to);
  const state = new Map<string, "open" | "done">();
  const order: string[] = [];
  const forward = new Map<string, string[]>();
  const visit = (id: string) => {
    state.set(id, "open");
    const kept = (next.get(id) ?? []).filter((to) => next.has(to) && state.get(to) !== "open");
    forward.set(id, kept);
    for (const to of kept) if (!state.has(to)) visit(to);
    state.set(id, "done");
    order.unshift(id);
  };
  const targets = new Set(el.links.filter((l) => l.from !== l.to).map((l) => l.to));
  // D'abord les points de départ, puis ce qui n'est atteint que par une boucle.
  for (const n of el.nodes) if (!targets.has(n.id) && !state.has(n.id)) visit(n.id);
  for (const n of el.nodes) if (!state.has(n.id)) visit(n.id);
  const level = new Map(order.map((id) => [id, 0]));
  for (const id of order) for (const to of forward.get(id)!) level.set(to, Math.max(level.get(to)!, level.get(id)! + 1));
  return level;
}

export function layoutDiagram(el: Diagram): DiagramLayout {
  const right = el.direction === "right";
  const level = levels(el);
  const sized = el.nodes.map((node): PlacedNode => {
    const lines = wrap(node.label, right ? 12 : MAX_CHARS);
    const w = Math.max(52, Math.max(...lines.map((l) => l.length)) * CHAR + 26);
    const h = lines.length * LINE + 18;
    // Un losange n'offre que la moitié de sa largeur à son texte.
    return node.shape === "diamond" ? { node, x: 0, y: 0, w: w * 1.45, h: h * 1.6, lines } : { node, x: 0, y: 0, w, h, lines };
  });
  const byId = new Map(sized.map((n) => [n.node.id, n]));
  const rows: PlacedNode[][] = [];
  for (const n of sized) (rows[level.get(n.node.id) ?? 0] ??= []).push(n);
  // `along` : dans un niveau ; `across` : d'un niveau au suivant.
  const along = (n: PlacedNode) => (right ? n.h : n.w);
  const across = (n: PlacedNode) => (right ? n.w : n.h);
  const spot = new Map<PlacedNode, number>();
  const total = (row: PlacedNode[]) => row.reduce((s, n) => s + along(n) + GAP, -GAP);
  const span = Math.max(...rows.map(total));
  const labelled = el.links.some((l) => l.label);
  const between = right ? (labelled ? 72 : LEVEL_GAP) : LEVEL_GAP + (labelled ? 8 : 0);
  let offset = PAD;
  for (const row of rows) {
    const wish = new Map(
      row.map((n, i) => {
        const before = el.links.filter((l) => l.to === n.node.id).map((l) => spot.get(byId.get(l.from)!)).filter((x) => x !== undefined);
        return [n, before.length ? before.reduce((a, b) => a + b, 0) / before.length : i];
      }),
    );
    row.sort((a, b) => wish.get(a)! - wish.get(b)!);
    let at = PAD + (span - total(row)) / 2;
    const thick = Math.max(...row.map(across));
    for (const n of row) {
      const center = at + along(n) / 2;
      spot.set(n, center);
      [n.x, n.y] = right ? [offset + thick / 2, center] : [center, offset + thick / 2];
      at += along(n) + GAP;
    }
    offset += thick + between;
  }
  let lane = 0;
  const base = PAD + span;
  const links = el.links.flatMap((l): PlacedLink[] => {
    const [a, b] = [byId.get(l.from), byId.get(l.to)];
    if (!a || !b) return [];
    const forward = level.get(l.to)! > level.get(l.from)!;
    const label = (x: number, y: number) => (l.label ? { label: { x, y, text: l.label } } : {});
    if (forward) {
      const [p, q]: [P, P] = right ? [[a.x + a.w / 2, a.y], [b.x - b.w / 2, b.y]] : [[a.x, a.y + a.h / 2], [b.x, b.y - b.h / 2]];
      const tip: P = right ? [q[0] - 7, q[1]] : [q[0], q[1] - 7];
      const mid = right ? (p[0] + tip[0]) / 2 : (p[1] + tip[1]) / 2;
      const d = right ? `M${p} C${mid},${p[1]} ${mid},${tip[1]} ${tip}` : `M${p} C${p[0]},${mid} ${tip[0]},${mid} ${tip}`;
      const arrow: P[] = right ? [q, [tip[0], q[1] - 4], [tip[0], q[1] + 4]] : [q, [q[0] - 4, tip[1]], [q[0] + 4, tip[1]]];
      return [{ d, arrow, ...label((p[0] + tip[0]) / 2, (p[1] + tip[1]) / 2) }];
    }
    // Retour en arrière : par le côté, chacun sur sa voie.
    lane++;
    const out = base + 6 + lane * 14;
    const [p, q]: [P, P] = right ? [[a.x + (a === b ? -10 : 0), a.y + a.h / 2], [b.x + (a === b ? 10 : 0), b.y + b.h / 2]] : [[a.x + a.w / 2, a.y + (a === b ? 8 : 0)], [b.x + b.w / 2, b.y - (a === b ? 8 : 0)]];
    const tip: P = right ? [q[0], q[1] + 7] : [q[0] + 7, q[1]];
    const d = right ? `M${p} L${p[0]},${out} L${tip[0]},${out} L${tip}` : `M${p} L${out},${p[1]} L${out},${tip[1]} L${tip}`;
    const arrow: P[] = right ? [q, [q[0] - 4, tip[1]], [q[0] + 4, tip[1]]] : [q, [tip[0], q[1] - 4], [tip[0], q[1] + 4]];
    return [{ d, arrow, ...label(right ? (p[0] + tip[0]) / 2 : out, right ? out : (p[1] + tip[1]) / 2) }];
  });
  const side = base + PAD + (lane ? 6 + lane * 14 : 0);
  const end = offset - between + PAD;
  return { width: right ? end : side, height: right ? side : end, nodes: sized, links };
}
