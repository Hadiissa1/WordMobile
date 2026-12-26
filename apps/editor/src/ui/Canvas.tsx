/** Le téléphone : l'écran courant dans un cadre à la taille réelle de l'appareil. */
import { useEffect, useRef, useState, type DragEvent, type MouseEvent } from "react";
import { DEVICES, isContainer, type Screen, type Tokens } from "../model/types";
import type { Theme } from "../model/tokens";
import { findById } from "../model/tree";
import { photoTarget, type PhotoTarget } from "../model/photoFiles";
import { placeIn, type Place, type Zone } from "../model/zone";
import { ScreenView } from "../render/Renderer";
import type { DragHandlers } from "./dnd";
import { TextEdit, writtenText, type WrittenText } from "./TextEdit";
import { dragsPhoto, PHOTO_MIME } from "./PhotosPanel";
import { SelectionBar, type SelectionActions } from "./SelectionBar";
import { FRAME, usePhoneScale } from "./usePhoneScale";
import { ImageMarker, measureBoxes, phonePoint, PlaceMarker, ZoneOverlay } from "./zone";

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
  /** Texte écrit directement sur le téléphone. */
  onWrite?: (id: string, written: WrittenText) => void;
  /** Place vide choisie : le repère « + ici ». */
  place?: Place | null;
  /** Barre posée au-dessus de l'élément choisi. */
  actions?: SelectionActions;
  /** On est en train d'entourer une zone. */
  circling?: boolean;
  onZone?: (zone: Zone | null) => void;
  /** Échelle choisie ; absente, le téléphone remplit la place. */
  zoom?: number | null;
  /** Dit l'échelle qui remplit la place, pour partir d'elle en zoomant. */
  onFit?: (scale: number) => void;
  /** Une photo est tenue (`held`) : le prochain toucher dit où elle va. Elle peut aussi arriver en glissant. */
  photo?: { held: boolean; put: (target: PhotoTarget | null, dropped?: string | File[]) => void };
  /** Change pour rejouer les animations : un nouvel écran est monté. */
  run?: number;
}

export function Canvas({ screen, tokens, theme, selected, flagged, onSelect, onNotes, onWrite, dnd, place, circling, onZone, zoom, onFit, actions, photo, run = 0 }: CanvasProps) {
  const [phone, setPhone] = useState<HTMLDivElement | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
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
  const written = writing ? findById(screen.root, writing) : null;
  const chosen = selected && selected !== screen.root.id ? findById(screen.root, selected) : null;
  const write = (target: EventTarget) => {
    const id = target instanceof HTMLElement ? target.closest<HTMLElement>("[data-wm-id]")?.dataset.wmId : undefined;
    const el = id ? findById(screen.root, id) : null;
    if (onWrite && !circling && el && writtenText(el)) setWriting(el.id);
  };
  // Où irait la photo tenue ou glissée.
  const [aim, setAim] = useState<PhotoTarget | null>(null);
  const held = photo?.held ?? false;
  useEffect(() => setAim(null), [held, screen]);
  const aimed = (e: { clientX: number; clientY: number }): PhotoTarget | null => {
    if (!phone) return null;
    const { x, y } = phonePoint(phone, e);
    return photoTarget(screen.root, measureBoxes(phone), x, y);
  };
  const follow = (e: { clientX: number; clientY: number }) => {
    const next = aimed(e);
    setAim((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
  };
  const left = (e: MouseEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAim(null);
  };
  const placing = photo && {
    onPointerMove: held ? follow : undefined,
    onPointerLeave: () => setAim(null),
    onDragOverCapture: (e: DragEvent) => {
      if (!dragsPhoto(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      follow(e);
    },
    onDragLeave: left,
    onDropCapture: (e: DragEvent) => {
      if (!dragsPhoto(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setAim(null);
      photo.put(aimed(e), e.dataTransfer.getData(PHOTO_MIME) || [...e.dataTransfer.files]);
    },
  };
  return (
    <div className={`canvas${zoom ? " zoomed" : ""}${held ? " placing" : ""}`} ref={box} onClick={() => (held ? photo?.put(null) : onSelect(null))}>
      <div className="phone-room" style={{ width: (device.width + FRAME) * scale, height: (device.height + FRAME) * scale }}>
      <div className="phone" ref={setPhone} style={{ width: device.width, height: device.height, transform: `scale(${scale})` }} data-theme={theme} {...placing} onClickCapture={(e) => {
        click.current = { clientX: e.clientX, clientY: e.clientY };
        const target = held ? aimed(e) : null;
        if (!target) return;
        e.stopPropagation();
        photo?.put(target);
      }} onDoubleClick={(e) => write(e.target)}>
        <ScreenView key={`${screen.id}-${run}`} root={screen.root} tokens={tokens} theme={theme} selected={selected} flagged={flagged} onSelect={pick} onNotes={onNotes} dnd={dnd} animate />
        {aim?.kind === "place" ? <PlaceMarker phone={phone} root={screen.root} place={aim.place} /> : aim ? <ImageMarker phone={phone} id={aim.id} /> : null}
        {place && !aim && !dnd?.indicator ? <PlaceMarker phone={phone} root={screen.root} place={place} /> : null}
        {phone && written ? (
          <TextEdit
            key={`${screen.id}-${written.id}`}
            phone={phone}
            el={written}
            onDone={(text) => {
              setWriting(null);
              if (text) onWrite?.(written.id, text);
            }}
          />
        ) : null}
        {circling && onZone ? <ZoneOverlay phone={() => phone} onZone={onZone} /> : null}
      </div>
      </div>
      {actions && phone && chosen && !written && !place && !circling && !held && !dnd?.indicator ? <SelectionBar phone={phone} el={chosen} tokens={tokens} theme={theme} scale={scale} onWrite={onWrite && writtenText(chosen) ? () => setWriting(chosen.id) : undefined} actions={actions} /> : null}
    </div>
  );
}
