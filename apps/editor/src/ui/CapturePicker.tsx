/** Choisir la capture à recréer (étape 16) : fichier, dépôt, ou collage n'importe où dans la page. */
import { useEffect, useRef, useState } from "react";
import { CaptureError, captureUrl, imageIn, readCapture, type Capture } from "../model/capture";

export interface CaptureState {
  capture: Capture | null;
  error: string | null;
  reading: boolean;
  take: (file: File) => void;
  clear: () => void;
}

/** `listening` : une image collée est prise pour une capture ; `onPaste` est alors prévenu. */
export function useCapture(listening: boolean, onPaste: () => void): CaptureState {
  const [capture, setCapture] = useState<Capture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  // Seule la dernière image choisie compte, même si une plus lourde finit après.
  const last = useRef(0);

  const take = (file: File) => {
    const turn = ++last.current;
    setError(null);
    setReading(true);
    readCapture(file)
      .then((c) => turn === last.current && setCapture(c))
      .catch((e) => turn === last.current && setError(e instanceof CaptureError ? e.message : "Image illisible."))
      .finally(() => turn === last.current && setReading(false));
  };
  const clear = () => {
    last.current++;
    setCapture(null);
    setError(null);
    setReading(false);
  };

  useEffect(() => {
    if (!listening) return;
    const paste = (e: ClipboardEvent) => {
      const file = imageIn(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      onPaste();
      take(file);
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  });

  return { capture, error, reading, take, clear };
}

export function CapturePicker({ state, disabled }: { state: CaptureState; disabled: boolean }) {
  const { capture, error, reading, take, clear } = state;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div className="capture-picker">
      <div
        className={`capture-drop${over ? " over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(!disabled);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = imageIn(e.dataTransfer);
          if (file && !disabled) take(file);
        }}
      >
        {capture ? <img src={captureUrl(capture)} alt="Capture à recréer" /> : null}
        <div>
          <p className="small">{reading ? "Lecture de l'image…" : capture ? capture.name : "Déposez une capture ici, collez-la avec Ctrl+V, ou :"}</p>
          <div className="row-fields">
            <button type="button" disabled={disabled} onClick={() => input.current?.click()}>
              {capture ? "Changer" : "Choisir une image"}
            </button>
            {capture ? (
              <button type="button" disabled={disabled} onClick={clear}>
                Retirer
              </button>
            ) : null}
          </div>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label="Capture à recréer"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) take(file);
        }}
      />
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <p className="field-hint">L'image part à l'IA (Claude) avec votre demande. Notre serveur l'efface dès que la demande est terminée. Évitez les captures avec des données personnelles.</p>
    </div>
  );
}
