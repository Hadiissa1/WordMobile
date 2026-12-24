/**
 * Outil « Contrat » (étape 20) : la référence validée et la dernière capture
 * côte à côte au centre ([`ContractView`]), la décision à droite
 * ([`ContractPanel`]).
 */
import type { ContractZone } from "@wordmobile/contract";
import { useEffect, useRef, useState } from "react";
import type { Raster } from "../compare/diff";
import type { Theme } from "../model/tokens";
import { DEVICES, type Screen } from "../model/types";
import type { CloudLink } from "./CloudPanel";
import { Picture } from "./ComparePanel";
import { hasNewer, type ContractState } from "./useContract";

const themeName = (t: string) => (t === "dark" ? "sombre" : "clair");
const day = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const sameZone = (a: ContractZone, b: ContractZone) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** Tailles et places en points du design : ce que la personne connaît. */
function where(z: ContractZone, ratio: number): string {
  const pt = (n: number) => Math.round(n / ratio);
  return `${pt(z.w)} × ${pt(z.h)} pt, à ${pt(z.y)} pt du haut et ${pt(z.x)} pt du bord gauche`;
}

const ratioOf = (r: { width: number }, screen: Screen) => r.width / (DEVICES[screen.device] ?? DEVICES["iphone-15"]).width;

export function ContractView({ state, screen, picked, onPick }: { state: ContractState; screen: Screen; picked: number | null; onPick: (zone: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.7);
  const { reference, current, result, contract } = state;
  const shown = [reference, current].filter((r) => r !== null);
  const count = shown.length;
  const width = (DEVICES[screen.device] ?? DEVICES["iphone-15"]).width;
  const tallest = Math.max(1, ...shown.map((r) => r.height / ratioOf(r, screen)));
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setScale(Math.max(0.3, Math.min(1, (el.clientHeight - 64) / tallest, (el.clientWidth - 72) / (Math.max(1, count) * width))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [tallest, count, width]);

  const picture = (raster: Raster, label: string) => {
    const ratio = ratioOf(raster, screen);
    const rect = (z: ContractZone) => ({ x: z.x / ratio, y: z.y / ratio, w: z.w / ratio, h: z.h / ratio });
    return (
      <Picture
        raster={raster}
        ratio={ratio}
        label={label}
        scale={scale}
        picked={picked === null ? null : String(picked)}
        onPick={(key) => onPick(Number(key))}
        marks={(result?.zones ?? []).map((z, i) => ({ key: String(i), rect: rect(z), title: `Changement ${i + 1}` }))}
        faded={result?.reason === "size" ? [] : (contract?.ignore ?? []).map(rect)}
      />
    );
  };
  return (
    <div className="canvas compare" ref={box}>
      {reference ? picture(reference, "Référence validée") : null}
      {current ? picture(current, reference ? "Dernière capture" : "Capture à valider") : null}
      {count ? null : <p className="muted">{state.error ? "Lecture impossible." : state.loading || state.contract || state.capture ? "Lecture des images…" : "Pas encore de capture de l'écran réel."}</p>}
    </div>
  );
}

/** Demande à coller dans Claude Code, sans rien de secret. */
function setupRequest(link: CloudLink): string {
  return `Mets en place le contrat de design de WordMobile dans ce projet (project_id ${link.projectId}) : appelle get_design_contract, range les fichiers comme indiqué, écris le test qui prend la capture de chaque écran validé, puis lance la vérification. Dis-moi avant d'ajouter la vérification à la CI.`;
}

function repairRequest(link: CloudLink, screen: Screen, theme: Theme, zones: ContractZone[], ratio: number): string {
  const name = screen.name.replace(/\s+/g, " ").trim();
  return [
    `L'écran « ${name} » (screen_id ${screen.id}, thème ${themeName(theme)}, project_id ${link.projectId}) était validé et il a changé. Zones différentes de la référence, en points :`,
    "",
    ...zones.map((z) => `- ${where(z, ratio)}`),
    "",
    "Appelle get_design_contract, lance la vérification et corrige le code pour retrouver l'écran validé, sans toucher à la référence. Puis envoie une nouvelle capture avec push_implementation_screenshot. Si un changement était demandé, dis-le-moi au lieu de le retirer.",
  ].join("\n");
}

function CopyButton({ label, text, primary }: { label: string; text: string; primary?: boolean }) {
  // Le texte copié est gardé avec le résultat : si la demande change, le message disparaît,
  // sans effet au montage qui effacerait un clic fait dès l'affichage.
  const [last, setLast] = useState<{ text: string; how: "yes" | "manual" } | null>(null);
  const copied = last?.text === text ? last.how : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setLast({ text, how: "yes" });
    } catch {
      setLast({ text, how: "manual" });
    }
  };
  return (
    <>
      <button type="button" className={primary ? "primary" : undefined} onClick={() => void copy()}>
        {label}
      </button>
      {copied === "yes" ? (
        <p className="small" role="status">
          Demande copiée : collez-la dans Claude Code.
        </p>
      ) : null}
      {copied === "manual" ? <textarea readOnly rows={6} value={text} aria-label={label} onFocus={(e) => e.target.select()} /> : null}
    </>
  );
}

export function ContractPanel({ state, signedIn, link, screens, screen, theme, picked, onPick, onOpen, onOpenCloud, onConfirm, onDone }: {
  state: ContractState;
  signedIn: boolean;
  link: CloudLink | null;
  screens: Screen[];
  screen: Screen;
  theme: Theme;
  picked: number | null;
  onPick: (zone: number) => void;
  /** Ouvre un autre écran validé, dans son thème. */
  onOpen: (screenId: string, theme: Theme) => void;
  onOpenCloud: () => void;
  onConfirm: (message: string, confirmLabel: string, run: () => void) => void;
  onDone: (message: string) => void;
}) {
  const { contract, capture, result, items, busy } = state;
  const head = (
    <header className="inspector-head">
      <strong>Contrat de design</strong>
      <span className="term">
        {screen.name} · {themeName(theme)}
      </span>
    </header>
  );
  if (!signedIn || !link) {
    return (
      <div className="compare-panel">
        {head}
        <p className="small">Validez vos écrans terminés : Claude Code vérifie ensuite, à chaque changement, qu'il ne les a pas cassés. Il faut un projet en ligne, où il envoie ses captures.</p>
        <button type="button" className="primary" onClick={onOpenCloud}>
          Ouvrir les projets en ligne
        </button>
      </div>
    );
  }

  const newer = !!contract && hasNewer(contract, state.captures);
  const broken = !!result && !result.same;
  const zones = result?.zones ?? [];
  const validate = () => {
    const run = () => void state.validate().then((ok) => ok && onDone(`Écran « ${screen.name} » validé.`));
    if (!contract) return run();
    onConfirm(`Remplacer la référence de « ${screen.name} » (${themeName(theme)}) par la dernière capture ? L'ancienne référence sera perdue.`, "Valider ce nouveau rendu", run);
  };

  return (
    <div className="compare-panel">
      {head}
      {state.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}

      {!items ? null : !contract && !capture ? (
        <p className="small">
          Pour valider cet écran, il faut sa capture. Demandez à Claude Code : <q>Prends une capture de l'écran {screen.name} avec un test automatique, puis envoie-la à WordMobile</q>.
        </p>
      ) : !contract ? (
        <p className="small">Capture reçue le {day(capture!.uploaded_at)}. Si l'écran vous convient, validez-le : cette image devient la référence, et Claude Code ne pourra plus le changer sans que cela se voie.</p>
      ) : (
        <p className={broken ? "notice contract-broken" : "notice"} role="status">
          {broken ? (
            result.reason === "size" ? (
              <>
                <strong>Impossible à comparer.</strong> La dernière capture n'a pas la même taille que la référence : elle vient d'un autre appareil.
              </>
            ) : (
              <>
                <strong>Cet écran a changé.</strong> {zones.length} zone{zones.length > 1 ? "s diffèrent" : " diffère"} de la référence validée le {day(contract.validated_at)}.
              </>
            )
          ) : newer && !result ? (
            "Comparaison en cours…"
          ) : (
            <>
              <strong>Contrat respecté.</strong> {newer ? "La dernière capture est identique à la référence" : "Référence"} validée le {day(contract.validated_at)}.
            </>
          )}
        </p>
      )}
      {contract?.design_changed ? <p className="notice small">Le design enregistré de cet écran a changé depuis la validation : l'écran réel doit suivre, puis être validé de nouveau.</p> : null}

      {capture && (!contract || broken) ? (
        <button type="button" className={contract ? undefined : "primary"} disabled={busy} onClick={validate}>
          {contract ? "Valider ce nouveau rendu" : "Valider cet écran"}
        </button>
      ) : null}
      {contract && broken && zones.length && state.reference ? (
        <>
          <CopyButton primary label="Copier la demande de réparation" text={repairRequest(link, screen, theme, zones, ratioOf(state.reference, screen))} />
          <ul className="compare-list" aria-label="Zones qui ont changé">
            {zones.map((z, i) => (
              <li key={`${z.x}-${z.y}`} className={i === picked ? "picked" : undefined}>
                <div>
                  <button type="button" className="link" onClick={() => onPick(i)}>
                    Changement {i + 1}
                  </button>
                  <div className="small">{where(z, ratioOf(state.reference!, screen))}</div>
                  <button type="button" className="link small" disabled={busy} title="Pour ce qui change toujours : l'heure, une photo, une date" onClick={() => void state.setIgnored([...contract.ignore, z])}>
                    Toujours ignorer cette zone
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {contract?.ignore.length ? (
        <section>
          <h3>Zones ignorées</h3>
          <ul className="compare-list">
            {contract.ignore.map((z) => (
              <li key={`${z.x}-${z.y}-${z.w}-${z.h}`}>
                <div>
                  <div className="small">{where(z, ratioOf(contract, screen))}</div>
                  <button type="button" className="link small" disabled={busy} onClick={() => void state.setIgnored(contract.ignore.filter((o) => !sameZone(o, z)))}>
                    Comparer de nouveau
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="row-fields">
        <button type="button" onClick={state.reload} disabled={state.loading || busy}>
          Vérifier à nouveau
        </button>
        {contract ? (
          <button type="button" className="danger" disabled={busy} onClick={() => onConfirm(`Retirer la validation de « ${screen.name} » (${themeName(theme)}) ? Sa référence sera supprimée et Claude Code pourra changer cet écran.`, "Retirer la validation", () => void state.remove())}>
            Retirer
          </button>
        ) : null}
      </div>

      {items?.length ? (
        <section>
          <h3>Écrans validés ({items.length})</h3>
          <ul className="compare-list contract-all">
            {items.map((c) => {
              const s = screens.find((x) => x.id === c.screen_id);
              const notes = [c.design_changed ? (s ? "design changé" : "absent du design") : "", hasNewer(c, state.captures) ? "nouvelle capture" : ""].filter(Boolean);
              const label = `${s?.name ?? c.screen_id} · ${themeName(c.theme)}`;
              return (
                <li key={`${c.screen_id}-${c.theme}`} className={c === contract ? "picked" : undefined}>
                  <div>
                    {s ? (
                      <button type="button" className="link" onClick={() => onOpen(c.screen_id, c.theme)}>
                        {label}
                      </button>
                    ) : (
                      label
                    )}
                    {notes.length ? <div className="small">{notes.join(", ")}</div> : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <CopyButton label="Copier la demande de mise en place" text={setupRequest(link)} />
          <p className="muted small">À faire une fois : Claude Code range les références dans votre projet et les vérifie dans ses tests. Aucun de ses outils WordMobile ne peut valider un écran.</p>
        </section>
      ) : null}
    </div>
  );
}
