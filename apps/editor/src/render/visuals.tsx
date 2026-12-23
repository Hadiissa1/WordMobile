/**
 * Aperçu des éléments visuels : dessin 2D, scène 3D, graphique, tableau et
 * diagramme. Chaque valeur du design devient un attribut ou un texte, jamais
 * du balisage : un design partagé ne peut rien exécuter.
 */
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import type { Shape } from "@wordmobile/schema";
import type { ElementOf } from "../model/types";
import { layoutDiagram, NODE_FONT } from "../model/diagram";
import { buildWorld, DEFAULT_CAMERA, frameWorld, renderWorld } from "../model/scene3d";
import type { Theme } from "../model/tokens";

/** Résout une couleur du design, avec une valeur de repli. */
export type Paint = (ref: string | undefined, fallback: string) => string;

type Ink = { text: string; muted: string; line: string; surface: string; main: string };

function inks(paint: Paint, main: string | undefined): Ink {
  return {
    text: paint("color.text", "#111827"),
    muted: paint("color.muted", "#6B7280"),
    line: paint("color.border", "#E5E7EB"),
    surface: paint("color.surface", "#FFFFFF"),
    main: paint(main ?? "color.primary", paint("color.primary", "#2563EB")),
  };
}

/* ---------- Dessin 2D ---------- */

function drawShape(s: Shape, key: number, paint: Paint): ReactNode {
  const none = s.shape === "line" || (s.fill === undefined && s.stroke !== undefined);
  const common = {
    fill: none ? "none" : paint(s.fill, "#9CA3AF"),
    // Une ligne sans couleur de trait prend celle du remplissage.
    stroke: s.stroke !== undefined || s.shape === "line" ? paint(s.stroke ?? s.fill, "#6B7280") : undefined,
    strokeWidth: s.strokeWidth ?? (s.stroke !== undefined || s.shape === "line" ? 2 : undefined),
    opacity: s.opacity,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  switch (s.shape) {
    case "rect":
      return <rect key={key} x={s.x} y={s.y} width={s.width} height={s.height} rx={s.radius} {...common} />;
    case "ellipse":
      return <ellipse key={key} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} {...common} />;
    case "line":
      return <polyline key={key} points={s.points.join(" ")} {...common} />;
    case "polygon":
      return <polygon key={key} points={s.points.join(" ")} {...common} />;
    case "path":
      return <path key={key} d={s.d} {...common} />;
    case "text":
      return (
        <text key={key} x={s.x} y={s.y} fontSize={s.size} textAnchor={s.anchor} {...common} fill={paint(s.fill, paint("color.text", "#111827"))}>
          {s.text}
        </text>
      );
  }
}

const FIT: CSSProperties = { display: "block", width: "100%", flex: "1 1 auto", minHeight: 0 };

export function Drawing({ el, paint }: { el: ElementOf<"drawing">; paint: Paint }) {
  return (
    <svg role="img" aria-label={el.alt} viewBox={`0 0 ${el.view.width} ${el.view.height}`} style={FIT}>
      {el.shapes.map((s, i) => drawShape(s, i, paint))}
    </svg>
  );
}

/* ---------- Scène 3D ---------- */

/** Pixels calculés par point : l'image réduite par le navigateur a des bords lisses. */
const STILL = 2;
const MOVING = 1.25;
const TURN_MS = 14_000;

export function Scene({ el, paint, theme, animate }: { el: ElementOf<"scene">; paint: Paint; theme: Theme; animate: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = el.objects.map((o) => paint(o.color, paint("color.primary", "#2563EB"))).join(" ");
  const world = useMemo(() => {
    const list = colors.split(" ");
    return buildWorld(el.objects.map((object, i) => ({ object, color: list[i] })));
  }, [el.objects, colors]);
  const { yaw, pitch } = el.camera ?? DEFAULT_CAMERA;
  const spin = !!el.spin && animate;
  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const turning = spin && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const framing = frameWorld(world, { yaw, pitch }, turning);
    const draw = (angle: number) => {
      const scale = turning ? MOVING : STILL;
      const width = Math.min(1000, Math.round(c.clientWidth * scale));
      const height = Math.min(1000, Math.round(c.clientHeight * scale));
      if (!width || !height) return;
      if (c.width !== width) c.width = width;
      if (c.height !== height) c.height = height;
      ctx.putImageData(new ImageData(renderWorld(world, { yaw: angle, pitch }, width, height, framing), width, height), 0, 0);
    };
    draw(yaw);
    const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => draw(yaw));
    if (!turning) resized?.observe(c);
    let frame = 0;
    let last = 0;
    const step = (now: number) => {
      // Trente images par seconde suffisent pour un tour lent.
      if (now - last > 32) {
        last = now;
        draw(yaw + (now / TURN_MS) * 360);
      }
      frame = requestAnimationFrame(step);
    };
    if (turning) frame = requestAnimationFrame(step);
    return () => {
      resized?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [world, yaw, pitch, spin, theme]);
  return (
    <span role="img" aria-label={el.alt} style={{ position: "relative", flex: "1 1 auto", minHeight: 0, display: "block" }}>
      <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    </span>
  );
}

/* ---------- Graphique ---------- */

/** Couleurs de parts, dans un ordre fixe, lisibles aussi par une personne daltonienne. */
const SLICES: Record<Theme, string[]> = {
  light: ["#257DE0", "#F47230", "#00B894", "#F2A600", "#EE7FAC", "#008A17", "#6A4CE2", "#EC4647"],
  dark: ["#338CED", "#E76624", "#00A888", "#D28E05", "#E24D8B", "#0AAC23", "#9887EF", "#EB6263"],
};

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

export function Chart({ el, paint, theme, small }: { el: ElementOf<"chart">; paint: Paint; theme: Theme; small: CSSProperties }) {
  const ink = inks(paint, el.style?.color);
  const label: CSSProperties = { ...small, color: ink.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
  if (el.kind === "donut") {
    const total = el.data.reduce((s, d) => s + d.value, 0);
    let from = 0;
    const slices = el.data.map((d, i) => {
      const share = total ? d.value / total : 0;
      const start = from;
      from += share;
      return { ...d, share, start, fill: paint(d.color, SLICES[theme][i] ?? ink.muted) };
    });
    const visible = slices.filter((s) => s.share > 0).length;
    return (
      <span role="img" aria-label={el.alt} style={{ display: "flex", alignItems: "center", gap: 16, flex: "1 1 auto", minHeight: 0 }}>
        <svg viewBox="0 0 100 100" style={{ flex: "0 1 45%", minWidth: 0, maxHeight: "100%" }}>
          <circle cx={50} cy={50} r={38} fill="none" stroke={ink.line} strokeWidth={16} />
          {slices.map((s, i) => (
            <circle key={i} cx={50} cy={50} r={38} fill="none" stroke={s.fill} strokeWidth={16} pathLength={100} strokeDasharray={`${Math.max(0, s.share * 100 - (visible > 1 ? 0.8 : 0))} 100`} strokeDashoffset={-s.start * 100} transform="rotate(-90 50 50)" />
          ))}
        </svg>
        <span style={{ display: "flex", flexDirection: "column", gap: 6, flex: "1 1 0", minWidth: 0 }}>
          {slices.map((s, i) => (
            <span key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, flexShrink: 0, background: s.fill }} />
              <span style={{ ...label, flex: "1 1 0" }}>{s.label}</span>
              <span style={{ ...small, color: ink.text, fontWeight: 600 }}>{number.format(s.value)}</span>
            </span>
          ))}
        </span>
      </span>
    );
  }
  const max = Math.max(...el.data.map((d) => d.value)) || 1;
  const n = el.data.length;
  // Au-delà, les valeurs et les noms se chevauchent : un nom sur deux, sur trois...
  const every = Math.ceil(n / 7);
  const bars = el.kind === "bar";
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => 100 - (v / max) * 100;
  const line = el.data.map((d, i) => `${i ? "L" : "M"}${x(i)} ${y(d.value)}`).join(" ");
  return (
    <span role="img" aria-label={el.alt} style={{ display: "flex", flexDirection: "column", gap: 6, flex: "1 1 auto", minHeight: 0 }}>
      <span style={{ display: "flex", flexShrink: 0, ...label }}>
        <span>max. {number.format(max)}</span>
      </span>
      <span style={{ flex: "1 1 0", minHeight: 0, display: "flex", alignItems: "flex-end", borderTop: `1px dashed ${ink.line}`, borderBottom: `1px solid ${ink.line}` }}>
        {bars ? (
          el.data.map((d, i) => (
            <span key={i} title={`${d.label} : ${number.format(d.value)}`} style={{ flex: "1 1 0", minWidth: 0, height: "100%", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
              <span data-value={d.value} style={{ width: "62%", height: `${(d.value / max) * 100}%`, borderTopLeftRadius: 4, borderTopRightRadius: 4, background: d.color ? paint(d.color, ink.main) : ink.main }} />
            </span>
          ))
        ) : (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: "100%", height: "100%", overflow: "visible", minWidth: 0 }}>
            {el.kind === "area" ? <path d={`${line} L${x(n - 1)} 100 L${x(0)} 100 Z`} fill={ink.main} opacity={0.18} /> : null}
            <path d={line} fill="none" stroke={ink.main} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            {el.data.map((d, i) => (
              // Un trait de longueur nulle à bouts ronds : un point qui reste rond quand le dessin s'étire.
              <path key={i} d={`M${x(i)} ${y(d.value)} h0`} stroke={d.color ? paint(d.color, ink.main) : ink.main} strokeWidth={n > 14 ? 2 : 8} strokeLinecap="round" vectorEffect="non-scaling-stroke">
                <title>{`${d.label} : ${number.format(d.value)}`}</title>
              </path>
            ))}
          </svg>
        )}
      </span>
      <span style={{ display: "flex", flexShrink: 0 }}>
        {el.data.map((d, i) => (
          <span key={i} style={{ ...label, flex: "1 1 0", minWidth: 0, textAlign: "center", ...(every > 1 ? { overflow: "visible" } : {}) }}>
            {i % every === 0 ? d.label : ""}
          </span>
        ))}
      </span>
    </span>
  );
}

/* ---------- Tableau ---------- */

export function Table({ el, paint, small }: { el: ElementOf<"table">; paint: Paint; small: CSSProperties }) {
  const ink = inks(paint, undefined);
  const row = (cells: string[], key: number, head: boolean) => (
    <span key={key} role="row" style={{ display: "flex", borderTop: key ? `1px solid ${ink.line}` : undefined }}>
      {cells.map((c, i) => (
        <span key={i} role={head ? "columnheader" : "cell"} style={{ flex: "1 1 0", minWidth: 0, padding: "9px 10px", overflowWrap: "anywhere", ...(head ? { ...small, color: ink.muted, fontWeight: 600 } : {}) }}>
          {c}
        </span>
      ))}
    </span>
  );
  return (
    <span role="table" aria-label={el.role} style={{ display: "flex", flexDirection: "column" }}>
      {[el.columns, ...el.rows].map((r, i) => row(r, i, i === 0))}
    </span>
  );
}

/* ---------- Diagramme ---------- */

export function Diagram({ el, paint }: { el: ElementOf<"diagram">; paint: Paint }) {
  const ink = inks(paint, el.style?.color);
  const box = useMemo(() => layoutDiagram(el), [el]);
  return (
    <svg role="img" aria-label={el.alt} viewBox={`0 0 ${box.width} ${box.height}`} style={{ ...FIT, maxWidth: el.style?.height === undefined ? box.width * 1.15 : undefined, margin: "0 auto" }} fontSize={NODE_FONT}>
      {box.links.map((l, i) => (
        <g key={i}>
          <path d={l.d} fill="none" stroke={ink.muted} strokeWidth={1.5} strokeLinejoin="round" />
          <polygon points={l.arrow.join(" ")} fill={ink.muted} />
        </g>
      ))}
      {box.nodes.map(({ node, x, y, w, h, lines }) => {
        const stroke = node.color ? paint(node.color, ink.main) : ink.main;
        const look = { fill: ink.surface, stroke, strokeWidth: 1.5 };
        return (
          <g key={node.id} data-node={node.id}>
            {node.shape === "diamond" ? (
              <polygon points={[[x, y - h / 2], [x + w / 2, y], [x, y + h / 2], [x - w / 2, y]].join(" ")} strokeLinejoin="round" {...look} />
            ) : (
              <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={node.shape === "pill" ? h / 2 : 8} {...look} />
            )}
            {lines.map((t, i) => (
              <text key={i} x={x} y={y + (i - (lines.length - 1) / 2) * 17 + 4.5} textAnchor="middle" fill={ink.text} fontWeight={500}>
                {t}
              </text>
            ))}
          </g>
        );
      })}
      {box.links.map((l, i) =>
        l.label ? (
          <text key={i} x={l.label.x} y={l.label.y + 4} textAnchor="middle" fontSize={11} fill={ink.muted} stroke={ink.surface} strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">
            {l.label.text}
          </text>
        ) : null,
      )}
    </svg>
  );
}
