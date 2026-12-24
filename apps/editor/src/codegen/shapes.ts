/**
 * Dessins et diagrammes ramenés à deux formes : un tracé SVG ou un texte.
 * Les couleurs restent des références du design (`color.x`, `#RRVVBB`).
 */
import type { Shape } from "@wordmobile/schema";
import { NODE_FONT, type DiagramLayout } from "../model/diagram";
import type { ElementOf } from "../model/types";

interface Paint {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
}
export type Mark = Paint & ({ path: string } | { text: string; x: number; y: number; size: number; anchor?: "start" | "middle" | "end" });

const n = (v: number) => String(Math.round(v * 100) / 100);
const poly = (points: readonly (readonly number[])[], close: boolean) => `M${points.map((p) => p.map(n).join(" ")).join("L")}${close ? "Z" : ""}`;
function box(x: number, y: number, w: number, h: number, radius = 0): string {
  const r = Math.min(radius, w / 2, h / 2);
  if (!r) return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
  const arc = (dx: number, dy: number) => `a${n(r)} ${n(r)} 0 0 1 ${n(dx)} ${n(dy)}`;
  return `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}${arc(r, r)}v${n(h - 2 * r)}${arc(-r, r)}h${n(2 * r - w)}${arc(-r, -r)}v${n(2 * r - h)}${arc(r, -r)}Z`;
}

function path(s: Exclude<Shape, { shape: "text" }>): string {
  switch (s.shape) {
    case "rect":
      return box(s.x, s.y, s.width, s.height, s.radius);
    case "ellipse":
      return `M${n(s.cx - s.rx)} ${n(s.cy)}a${n(s.rx)} ${n(s.ry)} 0 1 0 ${n(2 * s.rx)} 0a${n(s.rx)} ${n(s.ry)} 0 1 0 ${n(-2 * s.rx)} 0Z`;
    case "line":
      return poly(s.points, false);
    case "polygon":
      return poly(s.points, true);
    case "path":
      return s.d.replace(/\s+/g, " ");
  }
}

/** Mêmes couleurs que l'aperçu quand une forme n'en dit rien. */
export function marks(shapes: readonly Shape[]): Mark[] {
  return shapes.map((s): Mark => {
    if (s.shape === "text") return { text: s.text, x: s.x, y: s.y, size: s.size, anchor: s.anchor, fill: s.fill ?? "color.text", stroke: s.stroke, strokeWidth: s.strokeWidth, opacity: s.opacity };
    const line = s.shape === "line";
    const fill = line ? undefined : (s.fill ?? (s.stroke === undefined ? "#9CA3AF" : undefined));
    return { path: path(s), fill, stroke: line ? (s.stroke ?? s.fill ?? "#6B7280") : s.stroke, strokeWidth: s.strokeWidth, opacity: s.opacity };
  });
}

export function diagramMarks(el: ElementOf<"diagram">, plan: DiagramLayout): Mark[] {
  const main = el.style?.color ?? "color.primary";
  return [
    ...plan.links.flatMap((l): Mark[] => [
      { path: l.d.replace(/-?\d+\.\d+/g, (x) => n(Number(x))), stroke: "color.muted", strokeWidth: 1.5 },
      { path: poly(l.arrow, true), fill: "color.muted" },
    ]),
    ...plan.nodes.flatMap(({ node, x, y, w, h, lines }): Mark[] => [
      {
        path: node.shape === "diamond" ? poly([[x, y - h / 2], [x + w / 2, y], [x, y + h / 2], [x - w / 2, y]], true) : box(x - w / 2, y - h / 2, w, h, node.shape === "pill" ? h / 2 : 8),
        fill: "color.surface",
        stroke: node.color ?? main,
        strokeWidth: 1.5,
      },
      ...lines.map((text, i): Mark => ({ text, x, y: y + (i - (lines.length - 1) / 2) * 17 + 4.5, size: NODE_FONT, anchor: "middle", fill: "color.text" })),
    ]),
    // Le nom d'un lien, sur un fond qui coupe le trait.
    ...plan.links.flatMap((l): Mark[] => (l.label ? [{ text: l.label.text, x: l.label.x, y: l.label.y + 4, size: 11, anchor: "middle", fill: "color.muted", stroke: "color.surface", strokeWidth: 4 }] : [])),
  ];
}
