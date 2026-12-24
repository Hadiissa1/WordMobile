/**
 * Onglet « Comparer » (étape 7) : le design et l'écran réel côte à côte au
 * centre ([`CompareView`]), la liste des écarts à droite ([`ComparePanel`]).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { correctionRequest, describe, summary, type Context, type Line } from "../compare/report";
import type { Raster, Rect } from "../compare/diff";
import { SCALE } from "../compare/raster";
import type { Theme } from "../model/tokens";
import { DEVICES, type Screen, type Tokens } from "../model/types";
import { ScreenView } from "../render/Renderer";
import type { CloudLink } from "./CloudPanel";
import type { ComparisonState } from "./useComparison";

/** `ratio` : pixels de l'image par point du design. `faded` : zones non comparées. */
export function Picture({ raster, ratio = SCALE, label, marks, faded = [], picked, onPick, scale }: { raster: Raster; ratio?: number; label: string; marks: { key: string; rect: Rect; title: string }[]; faded?: Rect[]; picked: string | null; onPick: (key: string) => void; scale: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) ctx.putImageData(raster as ImageData, 0, 0);
  }, [raster]);
  const [w, h] = [raster.width / ratio, raster.height / ratio];
  const place = (r: Rect) => ({ left: r.x * scale, top: r.y * scale, width: r.w * scale, height: r.h * scale });
  return (
    <figure className="compare-picture">
      <figcaption>{label}</figcaption>
      <div className="compare-frame" style={{ width: w * scale, height: h * scale }}>
        <canvas ref={ref} width={raster.width} height={raster.height} role="img" aria-label={label} />
        {faded.map((r) => (
          <div key={`${r.x}-${r.y}-${r.w}-${r.h}`} className="compare-faded" style={place(r)} title="Zone ignorée" />
        ))}
        {marks.map((m) => (
          <button
            key={m.key}
            type="button"
            className={m.key === picked ? "compare-mark picked" : "compare-mark"}
            style={place(m.rect)}
            title={m.title}
            aria-label={m.title}
            onClick={() => onPick(m.key)}
          />
        ))}
      </div>
    </figure>
  );
}

export function CompareView({ state, screen, tokens, theme, picked, onPick }: { state: ComparisonState; screen: Screen; tokens: Tokens; theme: Theme; picked: string | null; onPick: (key: string) => void }) {
  const device = DEVICES[screen.device] ?? DEVICES["iphone-15"];
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.7);
  const { compared } = state;
  const tallest = compared ? Math.max(compared.design.height, compared.real.height) / SCALE : device.height;
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setScale(Math.max(0.3, Math.min(1, (el.clientHeight - 64) / tallest, (el.clientWidth - 72) / (2 * device.width))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [tallest, device.width]);

  const context: Context | null = compared && { screen, tokens, theme, boxes: compared.boxes };
  const lines = context && compared ? compared.result.differences.map((d) => ({ d, line: describe(d, context) })) : [];
  const title = (l: Line) => `${l.elementId}${l.part ? ` · ${l.part}` : ""} : ${l.texts.join(" ; ")}`;
  const rects = new Map(compared?.boxes.map((b) => [b.id, b as Rect]));

  return (
    <div className="canvas compare" ref={box}>
      {/* Le design à sa taille réelle, hors de la vue : c'est lui qu'on peint et qu'on mesure. */}
      <div className="compare-source" ref={state.source} style={{ width: device.width, height: device.height }} aria-hidden="true">
        <ScreenView root={screen.root} tokens={tokens} theme={theme} />
      </div>
      {compared ? (
        <>
          <Picture raster={compared.design} label="Design" scale={scale} picked={picked} onPick={onPick} marks={lines.map(({ d, line }) => ({ key: d.id, rect: rects.get(d.id)!, title: title(line) }))} />
          <Picture raster={compared.real} label="Écran réel" scale={scale} picked={picked} onPick={onPick} marks={lines.flatMap(({ d, line }) => (d.seen ? [{ key: d.id, rect: d.seen, title: title(line) }] : []))} />
        </>
      ) : (
        <p className="muted">{state.loading ? "Lecture de la capture…" : state.error ? "Comparaison impossible." : state.capture ? "Comparaison en cours…" : "Pas encore de capture de l'écran réel."}</p>
      )}
    </div>
  );
}

export function ComparePanel({ state, signedIn, link, screen, tokens, theme, picked, onPick }: { state: ComparisonState; signedIn: boolean; link: CloudLink | null; screen: Screen; tokens: Tokens; theme: Theme; picked: string | null; onPick: (key: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const { compared, capture } = state;
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const [copied, setCopied] = useState<"yes" | "manual" | null>(null);
  useEffect(() => {
    setDropped(new Set());
    setCopied(null);
  }, [compared]);

  const context = useMemo<Context | null>(() => compared && { screen, tokens, theme, boxes: compared.boxes }, [compared, screen, tokens, theme]);
  const lines = useMemo(() => (context && compared ? compared.result.differences.map((d) => describe(d, context)) : []), [compared, context]);
  const kept = lines.filter((l) => !dropped.has(l.key));
  const request = context && kept.length ? correctionRequest(kept, context, signedIn && link ? { id: link.projectId, name: link.projectName } : undefined) : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(request);
      setCopied("yes");
    } catch {
      setCopied("manual");
    }
  };
  const stale = capture?.info && link?.revision && capture.info.design_revision !== link.revision;

  return (
    <div className="compare-panel">
      <header className="inspector-head">
        <strong>Écran réel</strong>
        <span className="term">
          {screen.name} · {theme === "dark" ? "sombre" : "clair"}
        </span>
      </header>
      {state.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
      {capture ? (
        <p className="muted small">
          {capture.info ? `Capture envoyée par Claude Code le ${new Date(capture.info.uploaded_at).toLocaleString("fr-FR")}.` : `Image « ${capture.fileName} », lue dans ce navigateur seulement.`}
        </p>
      ) : state.loading ? null : (
        <p className="small">
          {signedIn && link ? (
            <>
              Dans votre vrai projet, demandez à Claude Code : <q>Applique l'écran {screen.name} de WordMobile, puis envoie la capture de l'écran réel</q>. Vous pouvez aussi choisir une image ici.
            </>
          ) : (
            "Choisissez une capture d'écran de votre application : elle est comparée au design dans ce navigateur, sans être envoyée. Avec un projet en ligne, Claude Code peut l'envoyer lui-même."
          )}
        </p>
      )}
      {stale ? <p className="notice small">Le design a changé depuis cette capture (révision {capture.info!.design_revision}, puis {link!.revision}) : une partie des écarts peut venir de là.</p> : null}
      <div className="row-fields">
        <button type="button" onClick={() => file.current?.click()}>
          Choisir une image…
        </button>
        {signedIn && link ? (
          <button type="button" onClick={state.reload} disabled={state.loading}>
            Vérifier à nouveau
          </button>
        ) : null}
        {capture ? (
          <button type="button" className="danger" onClick={() => void state.remove()} title={capture.info ? "Supprime la capture du projet en ligne" : "Ferme cette image"}>
            {capture.info ? "Supprimer" : "Fermer"}
          </button>
        ) : null}
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Capture d'écran"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) state.openFile(f);
          }}
        />
      </div>

      {compared ? (
        <>
          <p className="notice" role="status">
            {summary(compared.result)}
          </p>
          {lines.length ? (
            <>
              <ul className="compare-list">
                {lines.map((l) => (
                  <li key={l.key} className={l.key === picked ? "picked" : undefined}>
                    <input
                      type="checkbox"
                      checked={!dropped.has(l.key)}
                      aria-label={`Garder ${l.elementId}${l.part ? ` ${l.part}` : ""} dans la demande`}
                      onChange={() =>
                        setDropped((s) => {
                          const next = new Set(s);
                          if (!next.delete(l.key)) next.add(l.key);
                          return next;
                        })
                      }
                    />
                    <div>
                      <button type="button" className="link" onClick={() => onPick(l.key)}>
                        <code>{l.elementId}</code>
                        {l.part ? ` · ${l.part}` : ""}
                      </button>
                      {l.texts.map((t) => (
                        <div key={t} className="small">
                          {t}
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
              <button type="button" className="primary" disabled={!kept.length} onClick={() => void copy()}>
                Copier la demande de correction
              </button>
              <p className="muted small">Décochez les écarts voulus, puis collez la demande dans Claude Code.</p>
              {copied === "yes" ? (
                <p className="small" role="status">
                  Demande copiée.
                </p>
              ) : null}
              {copied === "manual" ? <textarea readOnly rows={8} value={request} aria-label="Demande de correction" onFocus={(e) => e.target.select()} /> : null}
            </>
          ) : null}
          <ul className="muted small compare-notes">
            {compared.result.ignored ? <li>{compared.result.ignored} photo(s) non comparée(s) : l'application montre de vraies images.</li> : null}
            {compared.result.offscreen ? <li>{compared.result.offscreen} élément(s) hors de l'écran, plus bas dans le défilement : non comparés.</li> : null}
            {compared.result.statusBar ? <li>Barre d'état de {compared.result.statusBar} pt reconnue et ignorée.</li> : null}
            {compared.exactFont ? null : <li>La police {tokens.font.family} n'est pas installée sur cet ordinateur : le contenu des textes n'est pas vérifié.</li>}
            <li>Les arrondis, les ombres et les petits changements de texte (un prix) peuvent passer inaperçus.</li>
          </ul>
        </>
      ) : null}
    </div>
  );
}
