/** Les fenêtres de l'espace client : question, nouveau nom, texte à copier. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, explain } from "../api/client";

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    (box.current?.querySelector<HTMLElement>("[data-first]") ?? box.current)?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab") return;
      // Le clavier reste dans la fenêtre.
      const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, a[href]") ?? [])];
      const end = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement !== end && document.activeElement !== box.current) return;
      e.preventDefault();
      (e.shiftKey ? all.at(-1) : all[0])?.focus();
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="dialog-backdrop" role="presentation" onClick={onClose}>
      <div className="dialog space-dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Une question avant un geste qu'on ne défait pas. */
export function Ask({ title, confirm, run, onClose, children }: { title: string; confirm: string; run: () => Promise<void>; onClose: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title={title} onClose={() => !busy && onClose()}>
      {children}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="space-actions">
        <button type="button" data-first onClick={onClose} disabled={busy}>
          Annuler
        </button>
        <button
          type="button"
          className="space-danger"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            run().catch((e: unknown) => {
              setError(e instanceof ApiError ? explain(e) : (e as Error).message);
              setBusy(false);
            });
          }}
        >
          {confirm}
        </button>
      </div>
    </Dialog>
  );
}

/** Un nouveau nom, pour un projet ou une équipe (`what`). */
export function Rename({ what, name, onSave, onClose }: { what: string; name: string; onSave: (name: string) => Promise<void>; onClose: () => void }) {
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title={`Renommer ${what}`} onClose={() => !busy && onClose()}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const next = value.trim();
          if (!next || next === name) return onClose();
          setBusy(true);
          setError(null);
          onSave(next).catch((err: unknown) => {
            setError(explain(err));
            setBusy(false);
          });
        }}
      >
        <label className="field">
          <span className="field-label">Nouveau nom</span>
          <input data-first type="text" required value={value} maxLength={200} onFocus={(e) => e.target.select()} onChange={(e) => setValue(e.target.value)} />
        </label>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="space-actions">
          <button type="button" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className="primary" disabled={busy || !value.trim()}>
            Renommer
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function Copy({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState("");
  return (
    <span className="space-copy">
      <code>{text}</code>
      <button type="button" onClick={() => void (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error())).then(() => setSaid("Copié."), () => setSaid("Sélectionnez le texte pour le copier."))}>
        {label}
      </button>
      <span className="muted small" role="status">
        {said}
      </span>
    </span>
  );
}
