/** Le téléphone : l'écran courant dans un cadre à la taille réelle de l'appareil. */
import { useLayoutEffect, useRef, useState } from "react";
import { DEVICES, type Screen, type Tokens } from "../model/types";
import type { Theme } from "../model/tokens";
import { ScreenView } from "../render/Renderer";
import type { DragHandlers } from "./dnd";

export function Canvas({ screen, tokens, theme, selected, flagged, onSelect, onNotes, dnd }: { dnd?: DragHandlers; screen: Screen; tokens: Tokens; theme: Theme; selected: string | null; flagged: ReadonlySet<string>; onSelect: (id: string | null) => void; onNotes?: (id: string) => void }) {
  // Rejouer : un nouvel écran est monté, donc les animations repartent de zéro.
  const [run, setRun] = useState(0);
  const device = DEVICES[screen.device] ?? DEVICES["iphone-15"];
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      const s = Math.min(1, (el.clientHeight - 48) / (device.height + 24), (el.clientWidth - 48) / (device.width + 24));
      setScale(Math.max(0.3, s));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [device.height, device.width]);
  return (
    <div className="canvas" ref={box} onClick={() => onSelect(null)}>
      <div className="phone" style={{ width: device.width, height: device.height, transform: `scale(${scale})` }} data-theme={theme}>
        <ScreenView key={`${screen.id}-${run}`} root={screen.root} tokens={tokens} theme={theme} selected={selected} flagged={flagged} onSelect={onSelect} onNotes={onNotes} dnd={dnd} animate />
      </div>
      <button
        type="button"
        className="replay"
        title="Rejoue les animations d'apparition de l'écran (coupées si votre système demande de réduire les animations)"
        onClick={(e) => {
          e.stopPropagation();
          setRun((n) => n + 1);
        }}
      >
        ▶ Rejouer les animations
      </button>
      <div className="canvas-caption">
        {device.label} · {device.width} × {device.height} pt · {theme === "dark" ? "sombre" : "clair"} · {Math.round(scale * 100)} %
      </div>
    </div>
  );
}
