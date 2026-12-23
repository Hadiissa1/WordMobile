/**
 * Onglet « Historique » (étape 8) : deux états de l'écran côte à côte au
 * centre ([`HistoryView`]) ; à droite ([`HistoryPanel`]) les variantes, les
 * versions, la liste des changements et la reprise d'un ancien écran.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { VariantInfo, VersionInfo } from "../api/client";
import { isSame, type ChangeKind, type ScreenDiff, type Snapshot } from "../model/history";
import type { Theme } from "../model/tokens";
import { DEVICES, type Design, type Screen } from "../model/types";
import { ScreenView } from "../render/Renderer";
import type { CloudLink } from "./CloudPanel";
import { sourceKey, type HistoryState, type Side, type Source } from "./useHistory";

const KIND_NAMES: Record<ChangeKind, string> = { added: "ajouté", removed: "retiré", changed: "modifié", moved: "déplacé" };

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });

function Phone({ side, theme, scale, marks, picked, onPick }: { side: Side; theme: Theme; scale: number; marks: ReadonlyMap<string, ChangeKind>; picked: string | null; onPick: (id: string | null) => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const { snapshot } = side;
  const device = DEVICES[snapshot?.screen.device ?? "iphone-15"] ?? DEVICES["iphone-15"];
  // L'élément choisi dans la liste peut être plus bas dans le défilement.
  useEffect(() => {
    if (!picked) return;
    const el = [...(frame.current?.querySelectorAll<HTMLElement>("[data-wm-id]") ?? [])].find((n) => n.dataset.wmId === picked);
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [picked, snapshot]);
  return (
    <figure className="compare-picture">
      <figcaption>{capital(side.label)}</figcaption>
      <div className="compare-frame" style={{ width: device.width * scale, height: device.height * scale }} ref={frame}>
        {snapshot ? (
          <div className="history-screen" data-theme={theme} style={{ width: device.width, height: device.height, transform: `scale(${scale})` }}>
            <ScreenView root={snapshot.screen.root} tokens={snapshot.tokens} theme={theme} marks={marks} selected={picked} onSelect={onPick} />
          </div>
        ) : (
          <p className="history-missing muted">{side.design ? "Cet écran n'existait pas dans cette version." : "Lecture…"}</p>
        )}
      </div>
    </figure>
  );
}

function marksOf(diff: ScreenDiff | null, hidden: ChangeKind): ReadonlyMap<string, ChangeKind> {
  return new Map((diff?.elements ?? []).filter((c) => c.kind !== hidden).map((c) => [c.id, c.kind]));
}

export function HistoryView({ state, theme, picked, onPick }: { state: HistoryState; theme: Theme; picked: string | null; onPick: (id: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.7);
  const { left, right, diff } = state;
  const shown = left ? 2 : 1;
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    // Le plus grand appareil : l'échelle reste la même des deux côtés.
    const [w, h] = [Math.max(...Object.values(DEVICES).map((d) => d.width)), Math.max(...Object.values(DEVICES).map((d) => d.height))];
    const fit = () => setScale(Math.max(0.3, Math.min(1, (el.clientHeight - 64) / h, (el.clientWidth - 72) / (shown * w))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [shown]);
  const before = useMemo(() => marksOf(diff, "added"), [diff]);
  const after = useMemo(() => marksOf(diff, "removed"), [diff]);
  return (
    <div className="canvas compare" ref={box} onClick={() => onPick(null)}>
      {left ? <Phone side={left} theme={theme} scale={scale} marks={before} picked={picked} onPick={onPick} /> : null}
      <Phone side={right} theme={theme} scale={scale} marks={after} picked={picked} onPick={onPick} />
    </div>
  );
}

export function HistoryPanel({
  state,
  signedIn,
  link,
  screen,
  picked,
  onPick,
  onKeep,
  onTakeScreen,
  onTakeDesign,
  onConfirm,
  onOpenCloud,
}: {
  state: HistoryState;
  signedIn: boolean;
  link: CloudLink | null;
  screen: Screen;
  picked: string | null;
  onPick: (id: string | null) => void;
  onKeep: (name: string) => Promise<boolean>;
  onTakeScreen: (from: Snapshot, label: string) => void;
  onTakeDesign: (d: Design, label: string) => void;
  onConfirm: (message: string, confirmLabel: string, run: () => void) => void;
  onOpenCloud: () => void;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  if (!signedIn || !link) {
    return (
      <div className="history-panel">
        <p className="notice">L'historique et les variantes sont gardés avec un projet en ligne : connectez-vous puis ouvrez ou créez un projet.</p>
        <button type="button" onClick={onOpenCloud}>
          Ouvrir un projet en ligne
        </button>
      </div>
    );
  }

  const { left, right, versions, named, variants } = state;
  const chosen = left ? sourceKey(left.source) : null;
  const here = variants.filter((v) => v.screen_id === screen.id);
  const elsewhere = variants.filter((v) => v.screen_id !== screen.id);
  const recent = versions.filter((v) => !v.label);

  const row = (source: Source, title: string, info: { author: string | null; created_at: string }, note?: string) => {
    const key = sourceKey(source);
    return (
      <li key={key}>
        <button type="button" className="history-row" aria-pressed={key === chosen} onClick={() => state.choose(key === chosen ? null : source)}>
          <strong>{title}</strong>
          {note ? <span className="term"> {note}</span> : null}
          <span className="muted small">
            {when(info.created_at)}
            {info.author ? ` · ${info.author}` : ""}
          </span>
        </button>
      </li>
    );
  };
  const version = (v: VersionInfo) => row({ kind: "version", revision: v.revision }, v.label ?? `Révision ${v.revision}`, v, v.label ? `révision ${v.revision}` : v.revision === link.revision ? "la dernière en ligne" : undefined);
  const variant = (v: VariantInfo) => row({ kind: "variant", id: v.id }, v.name, v, v.screen_id === screen.id ? undefined : `écran ${v.screen_id}`);

  return (
    <div className="history-panel">
      <header className="inspector-head">
        <strong>Historique</strong>
        <span className="term">{screen.name}</span>
      </header>
      {state.error ? (
        <p className="error" role="alert">
          {state.error}{" "}
          <button type="button" className="link" onClick={state.reload}>
            Réessayer
          </button>
        </p>
      ) : null}

      {left ? <Chosen key={chosen} state={state} left={left} right={right} here={here} picked={picked} onPick={onPick} onTakeScreen={onTakeScreen} onTakeDesign={onTakeDesign} onConfirm={onConfirm} /> : <p className="small">Choisissez une version ou une variante pour la voir à côté de l'écran en cours.</p>}

      <h4>Variantes de cet écran</h4>
      {here.length ? <ul className="history-list">{here.map(variant)}</ul> : <p className="muted small">Aucune. Gardez l'écran en cours comme variante, puis essayez autre chose : vous pourrez comparer et revenir.</p>}
      <form
        className="row-fields"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || busy) return;
          setBusy(true);
          if (await onKeep(name.trim())) setName("");
          setBusy(false);
        }}
      >
        <input type="text" value={name} maxLength={100} placeholder="Nom de la variante" aria-label="Nom de la variante" onChange={(e) => setName(e.target.value)} />
        <button type="submit" disabled={busy || !name.trim()} title="Garde une copie de l'écran en cours, sans changer le design">
          Garder l'écran
        </button>
      </form>
      {elsewhere.length ? (
        <details>
          <summary className="small">Variantes d'autres écrans ({elsewhere.length})</summary>
          <ul className="history-list">{elsewhere.map(variant)}</ul>
        </details>
      ) : null}

      {named.length ? (
        <>
          <h4>Versions nommées</h4>
          <ul className="history-list">{named.map(version)}</ul>
        </>
      ) : null}

      <h4>Dernières révisions</h4>
      {recent.length ? <ul className="history-list">{recent.map(version)}</ul> : <p className="muted small">{state.loading ? "Lecture…" : versions.length ? "Toutes ont un nom." : "Aucune : enregistrez le design en ligne."}</p>}
      {state.hasMore ? (
        <button type="button" onClick={state.more}>
          Voir plus ancien
        </button>
      ) : null}
      <p className="muted small">Chaque enregistrement en ligne crée une révision. Les plus anciennes finissent par être effacées ; une version nommée est gardée.</p>
    </div>
  );
}

/** L'état choisi : quoi en faire, et ce qui le sépare de l'autre. */
function Chosen({
  state,
  left,
  right,
  here,
  picked,
  onPick,
  onTakeScreen,
  onTakeDesign,
  onConfirm,
}: {
  state: HistoryState;
  left: Side;
  right: Side;
  here: VariantInfo[];
  picked: string | null;
  onPick: (id: string | null) => void;
  onTakeScreen: (from: Snapshot, label: string) => void;
  onTakeDesign: (d: Design, label: string) => void;
  onConfirm: (message: string, confirmLabel: string, run: () => void) => void;
}) {
  const { source, snapshot, design } = left;
  const known = source.kind === "version" ? [...state.named, ...state.versions].find((v) => v.revision === source.revision) : undefined;
  const [label, setLabel] = useState(known?.label ?? "");
  const all: { source: Source; text: string }[] = [
    { source: { kind: "current" }, text: "l'écran en cours" },
    ...here.map((v) => ({ source: { kind: "variant", id: v.id } as Source, text: `variante « ${v.name} »` })),
    ...[...state.named, ...state.versions.filter((v) => !v.label)].map((v) => ({ source: { kind: "version", revision: v.revision } as Source, text: v.label ? `« ${v.label} » (révision ${v.revision})` : `révision ${v.revision}` })),
  ];
  const others = all.filter((o) => sourceKey(o.source) !== sourceKey(source));

  return (
    <section className="history-chosen" aria-label="Version choisie">
      <strong>{capital(left.label)}</strong>
      <label className="field">
        <span className="field-label">Comparer avec</span>
        <select value={sourceKey(right.source)} onChange={(e) => state.compareWith(others.find((o) => sourceKey(o.source) === e.target.value)!.source)}>
          {others.map((o) => (
            <option key={sourceKey(o.source)} value={sourceKey(o.source)}>
              {o.text}
            </option>
          ))}
        </select>
      </label>
      <div className="row-fields">
        <button type="button" className="primary" disabled={!snapshot} onClick={() => snapshot && onTakeScreen(snapshot, left.label)} title="Remplace l'écran en cours par celui-ci (annulable)">
          Reprendre cet écran
        </button>
        {source.kind === "version" ? (
          <button type="button" disabled={!design} onClick={() => design && onTakeDesign(design, left.label)} title="Tous les écrans et tous les tokens de cette version (annulable)">
            Reprendre tout le design
          </button>
        ) : null}
        {source.kind === "variant" ? (
          <button type="button" className="danger" onClick={() => onConfirm(`Supprimer la ${left.label} ? Cette suppression est définitive.`, "Supprimer la variante", () => void state.removeVariant(source.id))}>
            Supprimer
          </button>
        ) : null}
      </div>
      {source.kind === "version" ? (
        <form
          className="row-fields"
          onSubmit={(e) => {
            e.preventDefault();
            if (label.trim() !== (known?.label ?? "")) void state.rename(source.revision, label.trim() || null);
          }}
        >
          <input type="text" value={label} maxLength={100} placeholder="ex. avant la refonte" aria-label="Nom de la version" onChange={(e) => setLabel(e.target.value)} />
          <button type="submit" disabled={label.trim() === (known?.label ?? "")}>
            {known?.label && !label.trim() ? "Retirer le nom" : "Nommer"}
          </button>
        </form>
      ) : null}
      {state.diff ? <Changes diff={state.diff} from={left.label} to={right.label} picked={picked} onPick={onPick} /> : null}
    </section>
  );
}

function Changes({ diff, from, to, picked, onPick }: { diff: ScreenDiff; from: string; to: string; picked: string | null; onPick: (id: string | null) => void }) {
  if (isSame(diff)) {
    return (
      <p className="notice small" role="status">
        Aucune différence sur cet écran.
      </p>
    );
  }
  return (
    <>
      <p className="notice small" role="status">
        Changements : {from} → {to}
      </p>
      {diff.screen.length ? (
        <ul className="history-tokens small">
          {diff.screen.map((s) => (
            <li key={s}>Écran, {s}</li>
          ))}
        </ul>
      ) : null}
      {diff.elements.length ? (
        <ul className="compare-list" aria-label="Changements">
          {diff.elements.map((c) => (
            <li key={`${c.kind}-${c.id}`} className={c.id === picked ? "picked" : undefined}>
              <span className={`history-kind ${c.kind}`}>{KIND_NAMES[c.kind]}</span>
              <div>
                <button type="button" className="link" onClick={() => onPick(c.id)}>
                  <code>{c.id}</code>
                </button>
                {c.texts.map((t) => (
                  <div key={t} className="small">
                    {t}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {diff.tokens.length ? (
        <>
          <p className="small">Tokens dont la valeur a changé. « Reprendre cet écran » garde les valeurs actuelles du design :</p>
          <ul className="history-tokens small">
            {diff.tokens.map((t) => (
              <li key={t.token}>
                <code>{t.token}</code> {t.from ?? "absent"} → {t.to ?? "absent"}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
