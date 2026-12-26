/** Choisir une zone sur le téléphone : place vide, zone entourée, et la barre d'actions dessous. */
import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { findById } from "../model/tree";
import { isContainer, type Element } from "../model/types";
import { zoneOf, type Box, type Place, type Rect, type Zone } from "../model/zone";
import { typeName } from "./Inspector";
import { writtenText } from "./TextEdit";

function clip(a: Rect, b: Rect): Rect {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  return { left, top, width: Math.max(0, Math.min(a.left + a.width, b.left + b.width) - left), height: Math.max(0, Math.min(a.top + a.height, b.top + b.height) - top) };
}

/** Repère de l'écran du téléphone, en points, quelle que soit l'échelle affichée. */
function frame(phone: HTMLElement) {
  const r = phone.getBoundingClientRect();
  const scale = r.width / (phone.offsetWidth || 1) || 1;
  const [x0, y0] = [r.left + phone.clientLeft * scale, r.top + phone.clientTop * scale];
  return {
    point: (x: number, y: number) => ({ x: (x - x0) / scale, y: (y - y0) / scale }),
    rect: (el: HTMLElement): Rect => {
      const b = el.getBoundingClientRect();
      return { left: (b.left - x0) / scale, top: (b.top - y0) / scale, width: b.width / scale, height: b.height / scale };
    },
  };
}

/** Point du téléphone (en points) d'un événement de souris ou de doigt. */
export function phonePoint(phone: HTMLElement, e: { clientX: number; clientY: number }) {
  return frame(phone).point(e.clientX, e.clientY);
}

/** Éléments affichés, coupés à ce que le défilement laisse voir. */
export function measureBoxes(phone: HTMLElement): Box[] {
  const f = frame(phone);
  const seen = new Map<string, Box>();
  for (const el of phone.querySelectorAll<HTMLElement>("[data-wm-id]")) {
    const parent = el.parentElement?.closest<HTMLElement>("[data-wm-id]")?.dataset.wmId ?? null;
    const outer = parent === null ? undefined : seen.get(parent);
    const rect = f.rect(el);
    const id = el.dataset.wmId!;
    seen.set(id, { id, parent, container: el.classList.contains("wm-container"), row: el.dataset.wmType === "row", rect: outer ? clip(rect, outer.rect) : rect });
  }
  return [...seen.values()];
}

/** Le repère « + ici », là où le prochain élément se posera. */
export function PlaceMarker({ phone, root, place }: { phone: HTMLElement | null; root: Element; place: Place }) {
  const [line, setLine] = useState<{ rect: Rect; row: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!phone) return;
    const put = () => {
      const boxes = measureBoxes(phone);
      const parent = boxes.find((b) => b.id === place.parentId);
      if (!parent) return setLine(null);
      const siblings = boxes.filter((b) => b.parent === place.parentId);
      const at = siblings.findIndex((b) => b.id === place.afterId);
      const [before, after] = [siblings[at], siblings[at + 1]];
      const { left, top, width, height } = parent.rect;
      const limit = (v: number, min: number, size: number) => Math.min(min + size - 2, Math.max(min + 2, v));
      if (parent.row) {
        const x = before ? before.rect.left + before.rect.width + 3 : after ? after.rect.left - 3 : left + width / 2;
        setLine({ row: true, rect: { left: limit(x, left, width), top, width: 0, height } });
      } else {
        const y = before ? before.rect.top + before.rect.height + 6 : after ? after.rect.top - 6 : top + height / 2;
        setLine({ row: false, rect: { left, top: limit(y, top, height), width, height: 0 } });
      }
    };
    put();
    // Le défilement ne remonte pas : on l'écoute en capture.
    phone.addEventListener("scroll", put, true);
    return () => phone.removeEventListener("scroll", put, true);
  }, [phone, root, place]);
  if (!line) return null;
  return (
    <div className={`place-marker${line.row ? " in-row" : ""}`} style={line.rect} data-testid="place-marker">
      <span>+ ici</span>
    </div>
  );
}

/** L'image où la photo irait. */
export function ImageMarker({ phone, id }: { phone: HTMLElement | null; id: string }) {
  const box = phone && measureBoxes(phone).find((b) => b.id === id);
  return box ? (
    <div className="image-marker" style={box.rect} data-testid="image-marker">
      <span>Mettre ici</span>
    </div>
  ) : null;
}

/** Calque posé sur le téléphone pendant qu'on entoure une zone. */
export function ZoneOverlay({ phone, onZone }: { phone: () => HTMLElement | null; onZone: (zone: Zone | null) => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [drawn, setDrawn] = useState<Rect | null>(null);
  const to = (e: PointerEvent): Rect | null => {
    const el = phone();
    if (!start.current || !el) return null;
    const p = phonePoint(el, e);
    const [a, w, h] = [start.current, el.clientWidth, el.clientHeight];
    const x = Math.min(w, Math.max(0, p.x));
    const y = Math.min(h, Math.max(0, p.y));
    return { left: Math.min(a.x, x), top: Math.min(a.y, y), width: Math.abs(x - a.x), height: Math.abs(y - a.y) };
  };
  return (
    <div
      className="zone-overlay"
      data-testid="zone-overlay"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        const el = phone();
        if (!el || e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        start.current = phonePoint(el, e);
        setDrawn(to(e));
      }}
      onPointerMove={(e) => start.current && setDrawn(to(e))}
      onPointerCancel={() => {
        start.current = null;
        setDrawn(null);
      }}
      onPointerUp={(e) => {
        const el = phone();
        const rect = to(e);
        start.current = null;
        setDrawn(null);
        // Un simple clic n'entoure rien : on attend un vrai tracé.
        if (el && rect && rect.width >= 12 && rect.height >= 12) onZone(zoneOf(measureBoxes(el), rect));
      }}
    >
      {drawn ? <div className="zone-drawn" style={drawn} /> : <p>Tracez un rectangle autour d'un élément ou d'une place vide</p>}
    </div>
  );
}

/** Ajouts en un clic : clés de la palette. */
const QUICK: { key: string; label: string }[] = [
  { key: "drawing", label: "Dessin 2D" },
  { key: "scene", label: "Objet 3D" },
  { key: "diagram", label: "Diagramme" },
  { key: "chart-bar", label: "Graphique" },
  { key: "table", label: "Tableau" },
  { key: "image", label: "Image" },
  { key: "body", label: "Texte" },
  { key: "button-primary", label: "Bouton" },
];

/** Ce que la personne lit sur l'élément ; son identifiant s'il n'a pas de texte. */
export function shownName(el: Element): string {
  const text = writtenText(el)?.value.replace(/\s+/g, " ").trim();
  return !text ? el.id : text.length > 32 ? `${text.slice(0, 31).trimEnd()}…` : text;
}

export function ZoneBar({ root, selected, place, circling, onCircle, onAdd, onPhoto, onMore, onAskInsert, onAskEdit, onProps, onPlace, onClear }: {
  root: Element;
  selected: Element | null;
  place: Place | null;
  circling: boolean;
  onCircle: () => void;
  /** Ajoute une entrée de la palette à la place choisie. */
  onAdd: (key: string) => void;
  /** Choisir une photo du dossier pour cette place. */
  onPhoto: () => void;
  onMore: () => void;
  onAskInsert: () => void;
  onAskEdit: () => void;
  onProps: () => void;
  /** Choisit la place voisine de l'élément sélectionné. */
  onPlace: () => void;
  onClear: () => void;
}) {
  const name = (el: Element) => (el.id === root.id ? "l'écran" : `${typeName(el.type)} « ${shownName(el)} »`);
  let text: ReactNode;
  let actions: ReactNode = null;
  if (place) {
    const parent = findById(root, place.parentId);
    const after = place.afterId ? findById(root, place.afterId) : null;
    const empty = parent && isContainer(parent) && !parent.children.length;
    text = (
      <>
        <strong>Ajouter ici</strong> <span className="muted">{empty ? "" : place.afterId ? `après « ${after ? shownName(after) : place.afterId} », ` : "en premier, "}dans {parent ? name(parent) : ""}</span>
      </>
    );
    actions = (
      <>
        <button type="button" className="primary" onClick={onAskInsert}>
          ✦ Avec l'IA
        </button>
        <button type="button" onClick={onPhoto}>
          Ma photo
        </button>
        {QUICK.map((q) => (
          <button key={q.key} type="button" onClick={() => onAdd(q.key)}>
            {q.label}
          </button>
        ))}
        <button type="button" onClick={onMore}>
          Autre…
        </button>
      </>
    );
  } else if (selected) {
    text = <strong>{name(selected)}</strong>;
    actions = (
      <>
        {/* Un autre élément a ces deux gestes dans sa petite barre, sur le téléphone. */}
        {selected.id === root.id ? (
          <>
            <button type="button" className="primary" onClick={onAskEdit}>
              ✦ Modifier avec l'IA
            </button>
            <button type="button" onClick={onProps}>
              Modifier à la main
            </button>
          </>
        ) : null}
        <button type="button" onClick={onPlace}>
          {isContainer(selected) ? "+ Ajouter dedans" : "+ Ajouter après"}
        </button>
      </>
    );
  } else {
    text = <span className="muted">Cliquez sur un élément pour le modifier, ou sur une place vide pour y ajouter quelque chose.</span>;
  }
  return (
    <div className="zone-bar" role="toolbar" aria-label="Zone choisie">
      <div className="zone-bar-head">
        <span className="zone-bar-text">{text}</span>
        {place && selected && selected.id !== root.id ? (
          <button type="button" onClick={onAskEdit}>
            ✦ Modifier « {shownName(selected)} »
          </button>
        ) : null}
        <button type="button" className={circling ? "active" : undefined} aria-pressed={circling} onClick={onCircle} title="Tracer un rectangle sur le téléphone (Échap pour arrêter)">
          ▭ Entourer une zone
        </button>
        {place || selected ? (
          <button type="button" className="icon-btn" aria-label="Ne plus rien choisir" title="Ne plus rien choisir (Échap)" onClick={onClear}>
            ✕
          </button>
        ) : null}
      </div>
      <div className="zone-bar-actions">{actions}</div>
    </div>
  );
}
