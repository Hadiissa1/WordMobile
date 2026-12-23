/** Le téléphone : l'écran courant dans un cadre à la taille réelle de l'appareil. */
import { useRef, useState } from "react";
import { DEVICES, isContainer, type Screen, type Tokens } from "../model/types";
import type { Theme } from "../model/tokens";
import { findById } from "../model/tree";
import { placeIn, type Place, type Zone } from "../model/zone";
import { ScreenView } from "../render/Renderer";
import type { DragHandlers } from "./dnd";
import { usePhoneScale } from "./usePhoneScale";
import { measureBoxes, phonePoint, PlaceMarker, ZoneOverlay } from "./zone";

export interface CanvasProps {
  dnd?: DragHandlers;
  screen: Screen;
  tokens: Tokens;
  theme: Theme;
  selected: string | null;
  flagged: ReadonlySet<string>;
  /** `place` : le clic est tombé sur une partie vide d'un conteneur. */
  onSelect: (id: string | null, place?: Place) => void;
  onNotes?: (id: string) => void;
  /** Place vide choisie : le repère « + ici ». */
  place?: Place | null;
  /** On est en train d'entourer une zone. */
  circling?: boolean;
  onZone?: (zone: Zone | null) => void;
}

export function Canvas({ screen, tokens, theme, selected, flagged, onSelect, onNotes, dnd, place, circling, onZone }: CanvasProps) {
  // Rejouer : un nouvel écran est monté, donc les animations repartent de zéro.
  const [run, setRun] = useState(0);
  const [phone, setPhone] = useState<HTMLDivElement | null>(null);
  const click = useRef({ clientX: 0, clientY: 0 });
  const device = DEVICES[screen.device] ?? DEVICES["iphone-15"];
  const { box, scale } = usePhoneScale(device);
  const pick = (id: string) => {
    const el = findById(screen.root, id);
    if (!phone || !el || !isContainer(el)) return onSelect(id);
    const { x, y } = phonePoint(phone, click.current);
    onSelect(id, placeIn(measureBoxes(phone), id, x, y));
  };
  return (
    <div className="canvas" ref={box} onClick={() => onSelect(null)}>
      <div className="phone" ref={setPhone} style={{ width: device.width, height: device.height, transform: `scale(${scale})` }} data-theme={theme} onClickCapture={(e) => (click.current = { clientX: e.clientX, clientY: e.clientY })}>
        <ScreenView key={`${screen.id}-${run}`} root={screen.root} tokens={tokens} theme={theme} selected={selected} flagged={flagged} onSelect={pick} onNotes={onNotes} dnd={dnd} animate />
        {place && !dnd?.indicator ? <PlaceMarker phone={phone} root={screen.root} place={place} /> : null}
        {circling && onZone ? <ZoneOverlay phone={() => phone} onZone={onZone} /> : null}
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
