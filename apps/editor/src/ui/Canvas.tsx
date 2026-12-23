/** Le téléphone : l'écran courant dans un cadre à la taille réelle de l'appareil. */
import { useEffect, useRef, useState } from "react";
import { DEVICES, isContainer, type Screen, type Tokens } from "../model/types";
import type { Theme } from "../model/tokens";
import { findById } from "../model/tree";
import { placeIn, type Place, type Zone } from "../model/zone";
import { ScreenView } from "../render/Renderer";
import type { DragHandlers } from "./dnd";
import { FRAME, usePhoneScale } from "./usePhoneScale";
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
  /** Échelle choisie ; absente, le téléphone remplit la place. */
  zoom?: number | null;
  /** Dit l'échelle qui remplit la place, pour partir d'elle en zoomant. */
  onFit?: (scale: number) => void;
  /** Change pour rejouer les animations : un nouvel écran est monté. */
  run?: number;
}

export function Canvas({ screen, tokens, theme, selected, flagged, onSelect, onNotes, dnd, place, circling, onZone, zoom, onFit, run = 0 }: CanvasProps) {
  const [phone, setPhone] = useState<HTMLDivElement | null>(null);
  const click = useRef({ clientX: 0, clientY: 0 });
  const device = DEVICES[screen.device] ?? DEVICES["iphone-15"];
  const { box, scale: fit } = usePhoneScale(device);
  const scale = zoom ?? fit;
  useEffect(() => onFit?.(fit), [fit, onFit]);
  const pick = (id: string) => {
    const el = findById(screen.root, id);
    if (!phone || !el || !isContainer(el)) return onSelect(id);
    const { x, y } = phonePoint(phone, click.current);
    onSelect(id, placeIn(measureBoxes(phone), id, x, y));
  };
  return (
    <div className={`canvas${zoom ? " zoomed" : ""}`} ref={box} onClick={() => onSelect(null)}>
      <div className="phone-room" style={{ width: (device.width + FRAME) * scale, height: (device.height + FRAME) * scale }}>
      <div className="phone" ref={setPhone} style={{ width: device.width, height: device.height, transform: `scale(${scale})` }} data-theme={theme} onClickCapture={(e) => (click.current = { clientX: e.clientX, clientY: e.clientY })}>
        <ScreenView key={`${screen.id}-${run}`} root={screen.root} tokens={tokens} theme={theme} selected={selected} flagged={flagged} onSelect={pick} onNotes={onNotes} dnd={dnd} animate />
        {place && !dnd?.indicator ? <PlaceMarker phone={phone} root={screen.root} place={place} /> : null}
        {circling && onZone ? <ZoneOverlay phone={() => phone} onZone={onZone} /> : null}
      </div>
      </div>
    </div>
  );
}
