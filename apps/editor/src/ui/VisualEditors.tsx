/**
 * Réglages à la main des éléments visuels : formes d'un dessin, volumes
 * d'une scène 3D, valeurs d'un graphique, cases d'un tableau, étapes et
 * flèches d'un diagramme.
 */
import type { ReactNode } from "react";
import { VISUAL_LIMITS as MAX } from "../model/limits";
import { DEFAULT_CAMERA } from "../model/scene3d";
import { colorRefs, resolveColor, type Theme } from "../model/tokens";
import type { ElementOf, Tokens } from "../model/types";
import type { Patch } from "../model/tree";
import { Checkbox, ColorInput, NumberInput, Select, TextInput } from "./fields";

type SetField = (patch: Patch, field: string) => void;
interface Look {
  tokens: Tokens;
  theme: Theme;
}

/** Copie sans les champs `undefined`, que le format refuse. */
function without<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function Paint({ label, value, tokens, theme, onChange }: Look & { label: string; value: string | undefined; onChange: (v: string | undefined) => void }) {
  return <ColorInput label={label} value={value} refs={colorRefs(tokens)} resolve={(v) => resolveColor(tokens, v, theme)} onChange={onChange} />;
}

/** Nombre obligatoire : un champ vidé garde l'ancienne valeur, une valeur hors bornes est ramenée. */
function Num({ label, value, min = -MAX.coord, max = MAX.coord, step, onChange }: { label: string; value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void }) {
  return <NumberInput label={label} value={value} min={min} max={max} step={step} onChange={(v) => v !== undefined && onChange(Math.min(max, Math.max(min, v)))} />;
}

/** Plus petite taille acceptée : le format refuse zéro. */
const TINY = 0.05;

/** Liste d'éléments repliables, à réordonner et à retirer. `step` : ce qui forme une étape d'annulation. */
function Items<T>({ name, items, title, min, max, onChange, children, ordered = true }: { name: string; items: readonly T[]; title: (item: T, i: number) => string; min: number; max: number; onChange: (next: T[], step: string) => void; children: (item: T, i: number, update: (next: T) => void) => ReactNode; ordered?: boolean }) {
  const swap = (i: number, j: number) => {
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next, `move.${i}.${j}`);
  };
  return (
    <div className="items">
      {items.map((item, i) => (
        <details key={i} className="item">
          <summary>
            <span className="item-title">{title(item, i)}</span>
            {ordered ? (
              <>
                <button type="button" className="icon-btn" disabled={i === 0} aria-label={`${name} ${i + 1} : monter`} onClick={(e) => (e.preventDefault(), swap(i, i - 1))}>
                  ↑
                </button>
                <button type="button" className="icon-btn" disabled={i === items.length - 1} aria-label={`${name} ${i + 1} : descendre`} onClick={(e) => (e.preventDefault(), swap(i, i + 1))}>
                  ↓
                </button>
              </>
            ) : null}
            <button type="button" className="icon-btn" disabled={items.length <= min} aria-label={`${name} ${i + 1} : retirer`} onClick={(e) => (e.preventDefault(), onChange(items.filter((_, j) => j !== i), `remove.${items.length}`))}>
              ✕
            </button>
          </summary>
          <div className="item-body">{children(item, i, (next) => onChange(items.map((x, j) => (j === i ? next : x)), String(i)))}</div>
        </details>
      ))}
      {items.length >= max ? <p className="muted small">{max} au maximum.</p> : null}
    </div>
  );
}

function Alt({ value, set }: { value: string; set: SetField }) {
  return <TextInput label="Description (alt)" value={value} hint="Obligatoire : lue par les lecteurs d'écran." onChange={(v) => set({ alt: v }, "alt")} />;
}

/* ---------- Dessin 2D ---------- */

type Shape = ElementOf<"drawing">["shapes"][number];

const SHAPE_NAMES: Record<Shape["shape"], string> = { rect: "Rectangle", ellipse: "Ovale", line: "Ligne", polygon: "Polygone", path: "Tracé libre", text: "Texte" };

function newShape(kind: Shape["shape"], { width: w, height: h }: { width: number; height: number }): Shape {
  const n = (v: number) => Math.round(v * 10) / 10;
  switch (kind) {
    case "rect":
      return { shape: "rect", x: n(w * 0.3), y: n(h * 0.3), width: n(w * 0.4), height: n(h * 0.4), radius: 8, fill: "#257DE0" };
    case "ellipse":
      return { shape: "ellipse", cx: n(w / 2), cy: n(h / 2), rx: n(Math.min(w, h) / 5), ry: n(Math.min(w, h) / 5), fill: "#F47230" };
    case "line":
      return { shape: "line", points: [[n(w * 0.2), n(h * 0.7)], [n(w * 0.8), n(h * 0.3)]], stroke: "#374151", strokeWidth: 3 };
    case "polygon":
      return { shape: "polygon", points: [[n(w / 2), n(h * 0.2)], [n(w * 0.7), n(h * 0.8)], [n(w * 0.3), n(h * 0.8)]], fill: "#00B894" };
    case "path":
      return { shape: "path", d: `M${n(w * 0.2)} ${n(h / 2)} Q${n(w / 2)} ${n(h * 0.1)} ${n(w * 0.8)} ${n(h / 2)}`, stroke: "#6A4CE2", strokeWidth: 3 };
    case "text":
      return { shape: "text", x: n(w / 2), y: n(h / 2), text: "Texte", size: n(Math.max(8, h / 9)), anchor: "middle" };
  }
}

function ShapeFields({ s, update, tokens, theme }: Look & { s: Shape; update: (s: Shape) => void }) {
  const put = (patch: Partial<Record<string, unknown>>) => update(without({ ...s, ...patch }) as Shape);
  const num = (label: string, key: string, value: number, min?: number) => <Num key={key} label={label} value={value} min={min} onChange={(v) => put({ [key]: v })} />;
  return (
    <>
      <div className="grid-2">
        {s.shape === "rect" ? [num("Gauche", "x", s.x), num("Haut", "y", s.y), num("Largeur", "width", s.width, TINY), num("Hauteur", "height", s.height, TINY)] : null}
        {s.shape === "rect" ? <NumberInput label="Arrondi" value={s.radius} min={0} onChange={(v) => put({ radius: v === undefined ? undefined : Math.max(0, v) })} /> : null}
        {s.shape === "ellipse" ? [num("Centre (gauche)", "cx", s.cx), num("Centre (haut)", "cy", s.cy), num("Rayon horizontal", "rx", s.rx, TINY), num("Rayon vertical", "ry", s.ry, TINY)] : null}
        {s.shape === "text" ? [num("Gauche", "x", s.x), num("Bas du texte", "y", s.y), num("Taille", "size", s.size, TINY)] : null}
      </div>
      {s.shape === "text" ? <TextInput label="Texte du dessin" value={s.text} onChange={(v) => put({ text: v })} /> : null}
      {s.shape === "path" ? <TextInput label="Tracé (SVG)" multiline value={s.d} onChange={(v) => put({ d: v })} /> : null}
      {s.shape === "line" || s.shape === "polygon"
        ? s.points.map(([x, y], i) => (
            <div key={i} className="grid-2">
              <Num label={`Point ${i + 1} : gauche`} value={x} onChange={(v) => put({ points: s.points.map((p, j) => (j === i ? [v, y] : p)) })} />
              <Num label={`Point ${i + 1} : haut`} value={y} onChange={(v) => put({ points: s.points.map((p, j) => (j === i ? [x, v] : p)) })} />
            </div>
          ))
        : null}
      {s.shape === "line" || s.shape === "polygon" ? (
        <div className="row-fields">
          <button type="button" disabled={s.points.length >= MAX.polyPoints} onClick={() => put({ points: [...s.points, [s.points.at(-1)![0] + 10, s.points.at(-1)![1]]] })}>
            + Point
          </button>
          <button type="button" disabled={s.points.length <= (s.shape === "line" ? 2 : 3)} onClick={() => put({ points: s.points.slice(0, -1) })}>
            Retirer le dernier point
          </button>
        </div>
      ) : null}
      {s.shape === "line" ? null : <Paint label="Remplissage" value={s.fill} tokens={tokens} theme={theme} onChange={(v) => put({ fill: v })} />}
      <Paint label="Trait" value={s.stroke} tokens={tokens} theme={theme} onChange={(v) => put({ stroke: v })} />
      <div className="grid-2">
        <NumberInput label="Épaisseur du trait" value={s.strokeWidth} min={0} onChange={(v) => put({ strokeWidth: v === undefined ? undefined : Math.max(0, v) })} />
        <NumberInput label="Opacité (0 à 1)" value={s.opacity} min={0} max={1} step={0.05} onChange={(v) => put({ opacity: v === undefined ? undefined : Math.min(1, Math.max(0, v)) })} />
      </div>
    </>
  );
}

export function DrawingEditor({ el, set, tokens, theme }: Look & { el: ElementOf<"drawing">; set: SetField }) {
  return (
    <>
      <Alt value={el.alt} set={set} />
      <div className="grid-2">
        <Num label="Largeur du dessin" value={el.view.width} min={1} onChange={(v) => set({ view: { ...el.view, width: v } }, "view.width")} />
        <Num label="Hauteur du dessin" value={el.view.height} min={1} onChange={(v) => set({ view: { ...el.view, height: v } }, "view.height")} />
      </div>
      <Items name="Forme" items={el.shapes} min={1} max={MAX.shapes} title={(s, i) => `${i + 1}. ${SHAPE_NAMES[s.shape]}${s.shape === "text" ? ` « ${s.text} »` : ""}`} onChange={(shapes, step) => set({ shapes }, `shapes.${step}`)}>
        {(s, _, update) => <ShapeFields s={s} update={update} tokens={tokens} theme={theme} />}
      </Items>
      <div className="chips" role="group" aria-label="Ajouter une forme">
        {(Object.keys(SHAPE_NAMES) as Shape["shape"][]).map((k) => (
          <button key={k} type="button" disabled={el.shapes.length >= MAX.shapes} onClick={() => set({ shapes: [...el.shapes, newShape(k, el.view)] }, `shapes.add.${el.shapes.length}`)}>
            + {SHAPE_NAMES[k]}
          </button>
        ))}
      </div>
    </>
  );
}

/* ---------- Scène 3D ---------- */

type SceneObject = ElementOf<"scene">["objects"][number];
type Three = [number, number, number];

const SOLID_NAMES: Record<SceneObject["shape"], string> = { box: "Cube", sphere: "Boule", cylinder: "Cylindre", cone: "Cône", torus: "Anneau" };
const SOLIDS = Object.keys(SOLID_NAMES) as SceneObject["shape"][];

function Vec({ label, names, value, min, max, step, onChange }: { label: string; names: [string, string, string]; value: readonly number[]; min?: number; max?: number; step?: number; onChange: (v: Three) => void }) {
  return (
    <fieldset className="vec">
      <legend className="field-label">{label}</legend>
      {names.map((n, i) => (
        <Num key={i} label={n} value={value[i]} min={min} max={max} step={step} onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)) as Three)} />
      ))}
    </fieldset>
  );
}

export function SceneEditor({ el, set, tokens, theme }: Look & { el: ElementOf<"scene">; set: SetField }) {
  const camera = el.camera ?? DEFAULT_CAMERA;
  const turn = (patch: Partial<typeof camera>) => set({ camera: { ...camera, ...patch } }, "camera");
  const add = (shape: SceneObject["shape"]) => {
    // À droite de ce qui existe déjà, posé sur le même sol.
    const right = Math.max(...el.objects.map((o) => (o.position?.[0] ?? 0) + o.size[0] / 2));
    const floor = Math.min(...el.objects.map((o) => (o.position?.[1] ?? 0) - o.size[1] / 2));
    const size: Three = shape === "torus" ? [1.6, 0.5, 1.6] : [1.5, 1.5, 1.5];
    const at = (n: number) => Math.min(MAX.coord, Math.round(n * 100) / 100);
    set({ objects: [...el.objects, { shape, size, position: [at(right + size[0] / 2 + 0.2), at(floor + size[1] / 2), 0] }] }, `objects.add.${el.objects.length}`);
  };
  return (
    <>
      <Alt value={el.alt} set={set} />
      <label className="field">
        <span className="field-label">Tourner autour ({Math.round(camera.yaw)}°)</span>
        <input type="range" min={-180} max={180} value={camera.yaw} onChange={(e) => turn({ yaw: Number(e.target.value) })} />
      </label>
      <label className="field">
        <span className="field-label">Hauteur de vue ({Math.round(camera.pitch)}°)</span>
        <input type="range" min={-90} max={90} value={camera.pitch} onChange={(e) => turn({ pitch: Number(e.target.value) })} />
      </label>
      <Checkbox label="Tourne lentement sur elle-même" checked={el.spin ?? false} onChange={(v) => set({ spin: v || undefined }, "spin")} />
      <Items name="Volume" items={el.objects} min={1} max={MAX.objects} ordered={false} title={(o, i) => `${i + 1}. ${SOLID_NAMES[o.shape]}`} onChange={(objects, step) => set({ objects }, `objects.${step}`)}>
        {(o, _, update) => (
          <>
            <Select label="Volume" value={o.shape} options={SOLIDS.map((s) => ({ value: s, label: SOLID_NAMES[s] }))} onChange={(v) => v && update({ ...o, shape: v })} />
            <Vec label="Taille" names={["Largeur", "Hauteur", "Profondeur"]} value={o.size} min={TINY} step={0.1} onChange={(size) => update({ ...o, size })} />
            <Vec label="Position du centre" names={["Droite", "Haut", "Avant"]} value={o.position ?? [0, 0, 0]} step={0.1} onChange={(position) => update({ ...o, position })} />
            <Vec label="Rotation (degrés)" names={["X", "Y", "Z"]} value={o.rotation ?? [0, 0, 0]} min={-360} max={360} step={5} onChange={(rotation) => update({ ...o, rotation })} />
            <Paint label="Couleur du volume" value={o.color} tokens={tokens} theme={theme} onChange={(color) => update(without({ ...o, color }))} />
          </>
        )}
      </Items>
      <div className="chips" role="group" aria-label="Ajouter un volume">
        {SOLIDS.map((s) => (
          <button key={s} type="button" disabled={el.objects.length >= MAX.objects} onClick={() => add(s)}>
            + {SOLID_NAMES[s]}
          </button>
        ))}
      </div>
    </>
  );
}

/* ---------- Graphique ---------- */

export function ChartEditor({ el, set, tokens, theme }: Look & { el: ElementOf<"chart">; set: SetField }) {
  const update = (i: number, patch: Partial<(typeof el.data)[number]>, field: string) => set({ data: el.data.map((d, j) => (j === i ? without({ ...d, ...patch }) : d)) }, `data.${i}.${field}`);
  return (
    <>
      <Select
        label="Sorte de graphique"
        value={el.kind}
        options={[
          { value: "bar", label: "barres" },
          { value: "line", label: "courbe" },
          { value: "area", label: "aire" },
          { value: "donut", label: "anneau" },
        ]}
        onChange={(v) => v && set({ kind: v }, "kind")}
      />
      <Alt value={el.alt} set={set} />
      <span className="field-label">Valeurs</span>
      {el.data.map((d, i) => (
        <div key={i} className="data-row">
          <input aria-label={`Valeur ${i + 1} : nom`} value={d.label} onChange={(e) => update(i, { label: e.target.value }, "label")} />
          <input
            aria-label={`Valeur ${i + 1} : nombre`}
            type="number"
            min={0}
            value={d.value}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (e.target.value !== "" && Number.isFinite(n)) update(i, { value: Math.max(0, n) }, "value");
            }}
          />
          <button type="button" className="icon-btn" disabled={el.data.length <= 1} aria-label={`Valeur ${i + 1} : retirer`} onClick={() => set({ data: el.data.filter((_, j) => j !== i) }, `data.remove.${el.data.length}`)}>
            ✕
          </button>
        </div>
      ))}
      <button type="button" disabled={el.data.length >= MAX.points} onClick={() => set({ data: [...el.data, { label: `Valeur ${el.data.length + 1}`, value: 10 }] }, `data.add.${el.data.length}`)}>
        + Valeur
      </button>
      <details className="item">
        <summary>
          <span className="item-title">Couleur de chaque valeur</span>
        </summary>
        <div className="item-body">
          {el.data.map((d, i) => (
            <Paint key={i} label={d.label || `Valeur ${i + 1}`} value={d.color} tokens={tokens} theme={theme} onChange={(color) => update(i, { color }, "color")} />
          ))}
        </div>
      </details>
    </>
  );
}

/* ---------- Tableau ---------- */

export function TableEditor({ el, set }: { el: ElementOf<"table">; set: SetField }) {
  const n = el.columns.length;
  const cell = (r: number, col: number, v: string) => set({ rows: el.rows.map((row, i) => (i === r ? row.map((x, j) => (j === col ? v : x)) : row)) }, `rows.${r}.${col}`);
  return (
    <div className="table-editor">
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {el.columns.map((c, i) => (
                <th key={i}>
                  <input aria-label={`Colonne ${i + 1} : titre`} value={c} onChange={(e) => set({ columns: el.columns.map((x, j) => (j === i ? e.target.value : x)) }, `columns.${i}`)} />
                  <button type="button" className="icon-btn" disabled={n <= 1} aria-label={`Colonne ${i + 1} : retirer`} onClick={() => set({ columns: el.columns.filter((_, j) => j !== i), rows: el.rows.map((r) => r.filter((_, j) => j !== i)) }, `columns.remove.${n}`)}>
                    ✕
                  </button>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {el.rows.map((row, r) => (
              <tr key={r}>
                {row.map((v, c) => (
                  <td key={c}>
                    <input aria-label={`Ligne ${r + 1}, colonne ${c + 1}`} value={v} onChange={(e) => cell(r, c, e.target.value)} />
                  </td>
                ))}
                <td>
                  <button type="button" className="icon-btn" aria-label={`Ligne ${r + 1} : retirer`} onClick={() => set({ rows: el.rows.filter((_, i) => i !== r) }, `rows.remove.${el.rows.length}`)}>
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row-fields">
        <button type="button" disabled={el.rows.length >= MAX.rows} onClick={() => set({ rows: [...el.rows, el.columns.map(() => "")] }, `rows.add.${el.rows.length}`)}>
          + Ligne
        </button>
        <button type="button" disabled={n >= MAX.columns} onClick={() => set({ columns: [...el.columns, `Colonne ${n + 1}`], rows: el.rows.map((r) => [...r, ""]) }, `columns.add.${n}`)}>
          + Colonne
        </button>
      </div>
    </div>
  );
}

/* ---------- Diagramme ---------- */

export function DiagramEditor({ el, set, tokens, theme }: Look & { el: ElementOf<"diagram">; set: SetField }) {
  const names = el.nodes.map((n) => ({ value: n.id, label: n.label || n.id }));
  const nameOf = (id: string) => names.find((n) => n.value === id)?.label ?? id;
  const addNode = () => {
    const ids = new Set(el.nodes.map((n) => n.id));
    let i = el.nodes.length + 1;
    while (ids.has(`n${i}`)) i++;
    const last = el.nodes.at(-1)!;
    // Une étape ajoutée suit la dernière : le cas le plus courant.
    const links = el.links.length < MAX.links ? [...el.links, { from: last.id, to: `n${i}` }] : el.links;
    set({ nodes: [...el.nodes, { id: `n${i}`, label: "Étape" }], links }, `nodes.add.${el.nodes.length}`);
  };
  return (
    <>
      <Alt value={el.alt} set={set} />
      <Select
        label="Sens"
        value={el.direction ?? "down"}
        options={[
          { value: "down", label: "de haut en bas" },
          { value: "right", label: "de gauche à droite" },
        ]}
        onChange={(v) => set({ direction: v === "right" ? v : undefined }, "direction")}
      />
      <span className="field-label">Étapes</span>
      <Items
        name="Étape"
        items={el.nodes}
        min={1}
        max={MAX.nodes}
        title={(n) => n.label || n.id}
        onChange={(nodes, step) => {
          // Une étape retirée emporte ses flèches : le format refuse une flèche vers rien.
          const ids = new Set(nodes.map((n) => n.id));
          set({ nodes, links: el.links.filter((l) => ids.has(l.from) && ids.has(l.to)) }, `nodes.${step}`);
        }}
      >
        {(n, _, update) => (
          <>
            <TextInput label="Texte de l'étape" value={n.label} onChange={(label) => update({ ...n, label })} />
            <Select
              label="Forme"
              value={n.shape ?? "box"}
              options={[
                { value: "box", label: "rectangle" },
                { value: "pill", label: "arrondi (début, fin)" },
                { value: "diamond", label: "losange (question)" },
              ]}
              onChange={(v) => update(without({ ...n, shape: v === "box" || v === "" ? undefined : v }))}
            />
            <Paint label="Couleur du contour" value={n.color} tokens={tokens} theme={theme} onChange={(color) => update(without({ ...n, color }))} />
          </>
        )}
      </Items>
      <button type="button" disabled={el.nodes.length >= MAX.nodes} onClick={addNode}>
        + Étape
      </button>
      <span className="field-label items-label">Flèches</span>
      <Items name="Flèche" items={el.links} min={0} max={MAX.links} ordered={false} title={(l) => `${nameOf(l.from)} → ${nameOf(l.to)}`} onChange={(links, step) => set({ links }, `links.${step}`)}>
        {(l, _, update) => (
          <>
            <Select label="De" value={l.from} options={names} onChange={(from) => from && update({ ...l, from })} />
            <Select label="Vers" value={l.to} options={names} onChange={(to) => to && update({ ...l, to })} />
            <TextInput label="Texte de la flèche" value={l.label ?? ""} onChange={(v) => update(without({ ...l, label: v || undefined }))} />
          </>
        )}
      </Items>
      <button type="button" disabled={el.links.length >= MAX.links || el.nodes.length < 2} onClick={() => set({ links: [...el.links, { from: el.nodes[0].id, to: el.nodes.at(-1)!.id }] }, `links.add.${el.links.length}`)}>
        + Flèche
      </button>
    </>
  );
}
