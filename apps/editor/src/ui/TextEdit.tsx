/** Écrire directement sur le téléphone : un double-clic ouvre un champ posé sur le texte. */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Element } from "../model/types";
import { measureBoxes } from "./zone";

export interface WrittenText {
  field: "content" | "label" | "title" | "placeholder";
  value: string;
}

/** Le texte qu'un élément montre, et le champ du design qui le garde. */
export function writtenText(el: Element): WrittenText | null {
  if (el.type === "text") return { field: "content", value: el.content };
  if (el.type === "button") return { field: "label", value: el.label };
  if (el.type === "input") return el.label ? { field: "label", value: el.label } : { field: "placeholder", value: el.placeholder ?? "" };
  if (el.type === "header") return { field: "title", value: el.title };
  return null;
}

const MIN_WIDTH = 180;
const MIN_HEIGHT = 36;

export function TextEdit({ phone, el, onDone }: { phone: HTMLElement; el: Element; /** `null` : rien à changer. */ onDone: (written: WrittenText | null) => void }) {
  const written = writtenText(el);
  const [value, setValue] = useState(written?.value ?? "");
  const [css, setCss] = useState<CSSProperties>({});
  const input = useRef<HTMLTextAreaElement>(null);
  // Fermer le champ lui retire le curseur : la réponse ne part qu'une fois.
  const done = useRef(false);
  useLayoutEffect(() => {
    const box = measureBoxes(phone).find((b) => b.id === el.id)?.rect;
    const shown = [...phone.querySelectorAll<HTMLElement>("[data-wm-id]")].find((n) => n.dataset.wmId === el.id);
    if (box && shown) {
      const { fontSize, fontWeight, lineHeight, fontFamily } = getComputedStyle(shown);
      const width = Math.max(MIN_WIDTH, box.width);
      setCss({ left: Math.max(0, Math.min(box.left, phone.clientWidth - width)), top: box.top, width, height: Math.max(MIN_HEIGHT, box.height), fontSize, fontWeight, lineHeight, fontFamily });
    }
    input.current?.focus();
    input.current?.select();
  }, [phone, el.id]);
  if (!written) return null;
  const end = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(keep && value.trim() && value !== written.value ? { field: written.field, value } : null);
  };
  return (
    <textarea
      ref={input}
      className="text-edit"
      aria-label="Texte de l'élément"
      style={css}
      value={value}
      onChange={(e) => setValue(el.type === "text" ? e.target.value : e.target.value.replace(/\n/g, " "))}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => end(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") end(false);
        // Maj+Entrée va à la ligne ; Entrée pendant une saisie japonaise ou chinoise valide un mot.
        if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
        e.preventDefault();
        end(true);
      }}
    />
  );
}
