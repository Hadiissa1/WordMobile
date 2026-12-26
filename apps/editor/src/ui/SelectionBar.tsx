/** La petite barre posée au-dessus de l'élément choisi, sur le téléphone. */
import { useLayoutEffect, useRef, useState } from "react";
import type { Element, Tokens } from "../model/types";
import { colorRefs, resolveColor, type Theme } from "../model/tokens";
import { UiIcon } from "./Brand";
import { shownColors, tokenName } from "./fields";

export interface SelectionActions {
  onAi: () => void;
  /** Choisir la photo de cette image. */
  onPhoto: (id: string) => void;
  onColor: (id: string, field: "bg" | "color", ref: string) => void;
  onCopy: (id: string) => void;
  onRemove: (id: string) => void;
}

const GAP = 10;

export function SelectionBar({ phone, el, tokens, theme, scale, onWrite, actions }: { phone: HTMLElement; el: Element; tokens: Tokens; theme: Theme; scale: number; /** Absent : rien à écrire dans cet élément. */ onWrite?: () => void; actions: SelectionActions }) {
  const bar = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const [colors, setColors] = useState(false);
  useLayoutEffect(() => setColors(false), [el.id]);
  useLayoutEffect(() => {
    const room = bar.current?.parentElement;
    if (!room) return;
    const put = () => {
      const shown = [...phone.querySelectorAll<HTMLElement>("[data-wm-id]")].find((n) => n.dataset.wmId === el.id);
      if (!shown || !bar.current) return setAt(null);
      const [r, p, b, own] = [room.getBoundingClientRect(), phone.getBoundingClientRect(), shown.getBoundingClientRect(), bar.current];
      const top = Math.max(b.top, p.top);
      const bottom = Math.min(b.bottom, p.bottom);
      if (bottom < top) return setAt(null);
      const above = top - r.top - own.offsetHeight - GAP;
      const y = above >= 4 ? above : Math.min(bottom - r.top + GAP, r.height - own.offsetHeight - 4);
      // Un élément large : la barre va vers la droite et dépasse du téléphone, pour laisser lire et toucher ce qu'il y a dessus.
      const wide = b.width > p.width / 2;
      const x = wide ? p.right - r.left + 28 - own.offsetWidth : (b.left + b.right) / 2 - r.left - own.offsetWidth / 2;
      setAt({ left: Math.max(4, Math.min(x, r.width - own.offsetWidth - 4)) + room.scrollLeft, top: y + room.scrollTop });
    };
    put();
    phone.addEventListener("scroll", put, true);
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(put);
    size?.observe(room);
    size?.observe(phone);
    return () => {
      phone.removeEventListener("scroll", put, true);
      size?.disconnect();
    };
  }, [phone, el, scale, tokens]);
  const field = el.type === "text" || el.type === "icon" ? "color" : "bg";
  const now = el.style?.[field];
  const resolve = (ref: string) => resolveColor(tokens, ref, theme);
  return (
    <div className="selection-bar" ref={bar} role="toolbar" aria-label="Élément choisi" style={at ?? { left: 0, top: 0, visibility: "hidden" }} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button type="button" className="with-ai" aria-label="Modifier avec l'IA" title="Modifier avec l'IA" onClick={actions.onAi}>
        <UiIcon name="spark" size={16} /> IA
      </button>
      {el.type === "image" ? (
        <button type="button" aria-label="Choisir la photo" title="Choisir la photo" onClick={() => actions.onPhoto(el.id)}>
          <UiIcon name="image" size={18} />
        </button>
      ) : null}
      {onWrite ? (
        <button type="button" aria-label="Écrire dedans" title="Écrire dedans (ou double-clic)" onClick={onWrite}>
          Aa
        </button>
      ) : null}
      <button type="button" aria-label="Changer la couleur" title="Changer la couleur" aria-expanded={colors} onClick={() => setColors((on) => !on)}>
        <span className="color-dot" style={{ background: (now && resolve(now)) || "conic-gradient(#e5484d, #f2b632, #30a46c, #3b82f6, #8e4ec6, #e5484d)" }} />
      </button>
      <button type="button" aria-label="Faire une copie" title="Faire une copie" onClick={() => actions.onCopy(el.id)}>
        <UiIcon name="copy" size={18} />
      </button>
      <button type="button" aria-label="Enlever de la page" title="Enlever de la page (Suppr)" onClick={() => actions.onRemove(el.id)}>
        <UiIcon name="trash" size={18} />
      </button>
      {colors ? (
        <div className="swatches" role="group" aria-label="Couleurs du thème">
          {shownColors(colorRefs(tokens), resolve, now).map((r) => (
            <button key={r} type="button" aria-label={`Mettre : ${tokenName(r)}`} title={tokenName(r)} aria-pressed={now === r} style={{ background: resolve(r) }} onClick={() => actions.onColor(el.id, field, r)} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
