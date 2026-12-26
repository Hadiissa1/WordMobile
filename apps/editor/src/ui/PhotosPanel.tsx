/** Le dossier « Photos » (docs/56) : importer ses images, puis choisir où va chacune. */
import { useRef, useState, type DragEvent } from "react";
import { MAX_PHOTOS, photos, usePhotos, type Photo } from "../photos/folder";
import { placedPhotos, plainName } from "../model/photoFiles";
import { ACCEPT } from "../photos/prepare";
import type { Design } from "../model/types";
import { UiIcon } from "./Brand";

/** Une photo du dossier glissée vers le téléphone. */
export const PHOTO_MIME = "application/x-wordmobile-photo";
/** Vrai pour une photo du dossier, ou des fichiers de l'ordinateur. */
export const dragsPhoto = (e: DragEvent) => e.dataTransfer?.types?.includes(PHOTO_MIME) || e.dataTransfer?.types?.includes("Files");

export function PhotosPanel({ design, held, waiting, busy, onImport, onPick, onCancel, onRename, onRemove }: {
  design: Design;
  /** La photo prise en main, en attendant sa place. */
  held: string | null;
  /** Ce qui attend une photo : une image de l'écran, ou la place « + ici ». */
  waiting: { text: string; own: boolean } | null;
  busy: boolean;
  onImport: (files: File[]) => void;
  onPick: (name: string) => void;
  onCancel: () => void;
  onRename: (name: string, to: string) => void;
  onRemove: (name: string) => void;
}) {
  const list = usePhotos();
  const placed = placedPhotos(design);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);

  const rename = (p: Photo, text: string) => {
    setNaming(null);
    const [now, kind] = p.name.split(".");
    if (text.trim() && plainName(text) !== now) onRename(p.name, `${plainName(text)}.${kind}`);
  };
  const where = (name: string) => {
    const n = placed.get(name) ?? 0;
    return n === 0 ? "À poser" : n === 1 ? "Posée" : `Posée ${n} fois`;
  };

  return (
    <div
      className={`photos${over ? " over" : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        onImport([...e.dataTransfer.files]);
      }}
    >
      <h3 className="panel-title">Photos</h3>
      <button type="button" className="photos-import" disabled={busy} onClick={() => input.current?.click()}>
        <UiIcon name="plus" size={18} /> {busy ? "Import…" : "Importer des photos"}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        aria-label="Importer des photos"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) onImport(files);
        }}
      />
      {waiting ? (
        <p className="photos-waiting" role="status">
          {waiting.text}{" "}
          {waiting.own ? (
            <button type="button" className="link" onClick={onCancel}>
              Annuler
            </button>
          ) : null}
        </p>
      ) : (
        <p className="muted small">{list.length ? "Touchez une photo, puis l'endroit où la mettre sur le téléphone. Vous pouvez aussi l'y glisser." : "Vos images arrivent dans le dossier « photos » de votre application. Ensuite, vous choisissez où va chacune."}</p>
      )}
      <ul className="photos-grid">
        {list.map((p) => (
          <li key={p.name} className={held === p.name ? "held" : undefined}>
            <button
              type="button"
              className="photo-card"
              aria-pressed={held === p.name}
              aria-label={`Poser la photo ${p.name}`}
              title="Toucher, puis choisir l'endroit"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(PHOTO_MIME, p.name);
                e.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => onPick(p.name)}
            >
              <img src={photos.url(p)} alt="" loading="lazy" draggable={false} />
            </button>
            {naming === p.name ? (
              <input
                className="photo-name"
                aria-label={`Nouveau nom de ${p.name}`}
                defaultValue={p.name.split(".")[0]}
                autoFocus
                onFocus={(e) => e.target.select()}
                onBlur={(e) => rename(p, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") setNaming(null);
                }}
              />
            ) : (
              <button type="button" className="photo-name" title={`${p.name} : changer le nom`} aria-label={`Changer le nom de ${p.name}`} onClick={() => setNaming(p.name)}>
                {p.name}
              </button>
            )}
            <span className="photo-foot">
              <span className={placed.has(p.name) ? "placed" : undefined}>{where(p.name)}</span>
              <button type="button" className="quiet" aria-label={`Retirer ${p.name} du dossier`} title="Retirer du dossier" onClick={() => onRemove(p.name)}>
                <UiIcon name="trash" size={15} />
              </button>
            </span>
          </li>
        ))}
      </ul>
      {list.length ? (
        <p className="muted small">
          {list.length} photo{list.length > 1 ? "s" : ""} sur {MAX_PHOTOS}. {photos.kept ? "" : "Ce navigateur ne les garde pas : enregistrez le projet en ligne avant de fermer."}
        </p>
      ) : null}
    </div>
  );
}
