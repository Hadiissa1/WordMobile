/** Le téléphone : l'écran courant dans un cadre à la taille réelle de l'appareil. */
import { useState } from "react";
import { DEVICES, type Screen, type Tokens } from "../model/types";
import type { Theme } from "../model/tokens";
import { ScreenView } from "../render/Renderer";
import type { DragHandlers } from "./dnd";
import { usePhoneScale } from "./usePhoneScale";

export function Canvas({ screen, tokens, theme, selected, flagged, onSelect, onNotes, dnd }: { dnd?: DragHandlers; screen: Screen; tokens: Tokens; theme: Theme; selected: string | null; flagged: ReadonlySet<string>; onSelect: (id: string | null) => void; onNotes?: (id: string) => void }) {
  // Rejouer : un nouvel écran est monté, donc les animations repartent de zéro.
  const [run, setRun] = useState(0);
  const device = DEVICES[screen.device] ?? DEVICES["iphone-15"];
  const { box, scale } = usePhoneScale(device);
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
