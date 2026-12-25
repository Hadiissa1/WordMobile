/**
 * Panneau IA (étape 4) : décrire ce qu'on veut, et l'IA crée un nouvel
 * écran, recrée celui d'une capture, dessine celui d'un prompt importé, restyle l'écran entier ou la zone sélectionnée, modifie cette zone
 * contenu compris, ou ajoute un élément à la place choisie sur le téléphone.
 *
 * La demande part au serveur (la clé de l'API Claude n'est jamais dans le
 * navigateur), attend son tour dans la file, puis revient vérifiée par le
 * validateur. Un restyle ou une modification attend d'être relu dans l'onglet
 * « Relire » (étape 13), sauf si la personne préfère l'appliquer d'un coup.
 * Le reste s'applique comme un changement ordinaire : « Annuler la
 * proposition » (ou Ctrl+Z) revient en arrière.
 */
import { useEffect, useRef, useState } from "react";
import { ApiError, explain, type AiChange, type AiJob, type AiKind, type AiProposal, type AiUsage, type ApiClient } from "../api/client";
import type { ScreenState } from "@wordmobile/schema";
import { buildRequest, type Applied } from "../model/ai";
import { findById } from "../model/tree";
import type { Design } from "../model/types";
import type { Place } from "../model/zone";
import type { CloudLink } from "./CloudPanel";
import { CapturePicker, useCapture } from "./CapturePicker";
import { captureUrl } from "../model/capture";
import { MAX_IMPORT, MAX_PROMPT, overflows } from "../model/importedPrompt";
import { ImportedPrompt } from "./ImportedPrompt";
import { MicButton, MicNote, useDictation, VoiceLang } from "./Dictation";
import { AskElsewhere } from "./AskElsewhere";
import { shownName } from "./zone";
import { StyleMemoryBox, type StyleMemoryState } from "./StyleMemory";

export type AiMode = "generate" | "recreate" | "import" | "screen" | "zone" | "edit" | "insert";
type Mode = AiMode;

/** Demande venue du canevas. Avec un texte, elle part tout de suite si un projet en ligne est ouvert. */
export interface AiAsk {
  mode: AiMode;
  prompt?: string;
  /** Le nouvel écran sera un état d'un autre (étape 14). */
  state?: ScreenState;
  /** Demande dictée sur le téléphone (étape 18) : appliquée sans relecture, car on la regarde là-bas. `error` : pourquoi elle a échoué. */
  phone?: (error?: string) => void;
}

/** Demandes déjà parties : ce panneau peut être refermé puis rouvert avec la même. */
const handled = new WeakSet<AiAsk>();

/** Comment finit une demande. */
interface Ending {
  review: boolean;
  state?: ScreenState;
  /** Prévient le téléphone. */
  phone?: (error?: string) => void;
}

const PLACEHOLDERS: Record<Mode, string> = {
  generate: "Ex. : un écran de paiement avec le récapitulatif du panier, le choix de la carte et un gros bouton Payer.",
  recreate: "Facultatif. Ex. : garde seulement la liste, et ajoute une barre de recherche en haut.",
  import: "Facultatif. Ex. : seulement la page des tarifs, et garde les couleurs du prompt.",
  screen: "Ex. : plus moderne et aéré, coins plus ronds, un accent violet.",
  zone: "Ex. : rends cette bannière plus visible, avec une entrée animée.",
  edit: "Ex. : ajoute un sous-titre et remplace l'image par un objet 3D.",
  insert: "Ex. : un diagramme des étapes de livraison, avec les couleurs de l'écran.",
};

const KINDS: Record<Mode, AiKind> = { generate: "generate", recreate: "recreate", import: "import", screen: "restyle", zone: "restyle", edit: "edit", insert: "insert" };

const HINTS: Record<Mode, string> = {
  generate: "L'IA reprend les tokens et le style de l'écran ouvert.",
  recreate: "L'IA reprend la disposition de la capture, avec vos couleurs, votre police et le style de vos composants.",
  import: "L'IA reprend l'idée du prompt, avec vos couleurs, votre police et le style de vos composants.",
  screen: "Les textes et les éléments restent les mêmes : seule la présentation change.",
  zone: "Les textes et les éléments restent les mêmes : seule la présentation change.",
  edit: "L'IA peut changer le contenu et la présentation de la sélection. Le reste de l'écran ne bouge pas.",
  insert: "L'IA crée un élément à la place choisie. Le reste de l'écran ne bouge pas.",
};

/** Demandes qui ajoutent un écran. */
const NEW_SCREEN = new Set<Mode>(["generate", "recreate", "import"]);
/** Demandes qui changent l'existant : leurs changements se relisent un par un. */
const REVIEWED = new Set<Mode>(["screen", "zone", "edit"]);
const TRACK_KEY = "wordmobile.ai.track";

/** Relire par défaut ; le choix contraire est gardé dans ce navigateur. */
function readTrack(): boolean {
  try {
    return localStorage.getItem(TRACK_KEY) !== "0";
  } catch {
    return true;
  }
}

/** Débuts de phrase pour un ajout. */
const STARTERS = ["Un dessin 2D", "Un objet 3D", "Un diagramme", "Un graphique", "Un tableau"];

type Status =
  | { kind: "idle" }
  | { kind: "waiting"; jobId: string; since: number; queued: boolean }
  | { kind: "done"; changes: AiChange[]; model?: string; mode: Mode; lost?: number }
  | { kind: "review"; count: number; model?: string }
  | { kind: "error"; text: string; issues?: { path: string; message: string }[] };

export function AiPanel({
  api,
  active,
  signedIn,
  link,
  design,
  screenIndex,
  selected,
  place,
  ask,
  onBusy,
  pending,
  taste,
  onApply,
  onPropose,
  onReview,
  onUndo,
  onOpenCloud,
}: {
  api: ApiClient;
  /** Panneau affiché (le quota n'est lu qu'à ce moment-là). */
  active: boolean;
  signedIn: boolean;
  link: CloudLink | null;
  design: Design;
  screenIndex: number;
  selected: string | null;
  /** Place vide choisie sur le téléphone. */
  place: Place | null;
  /** Demande venue du canevas : passer dans ce mode (un nouvel objet à chaque clic). */
  ask: AiAsk | null;
  /** Dit si une demande est en cours. */
  onBusy?: (busy: boolean) => void;
  /** Changements déjà en attente sur l'écran ouvert. */
  pending: number;
  /** Mémoire du style (étape 15). */
  taste: StyleMemoryState;
  onApply: (p: AiProposal, state?: ScreenState) => Applied;
  /** Met les changements à relire de côté ; renvoie leur nombre (0 : rien ne change). */
  onPropose: (p: AiProposal) => { ok: true; count: number } | { ok: false; reason: string };
  onReview: () => void;
  onUndo: () => boolean;
  onOpenCloud: () => void;
}) {
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [mode, setMode] = useState<Mode>("screen");
  const [track, setTrack] = useState(readTrack);
  const [prompt, setPrompt] = useState("");
  const [imported, setImported] = useState("");
  /** Le prompt importé vient d'un collage trop long pour la demande. */
  const [moved, setMoved] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [now, setNow] = useState(Date.now());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!active || !signedIn || !link) return;
    api
      .aiUsage()
      .then((u) => alive.current && setUsage(u))
      .catch(() => alive.current && setUsage(null));
  }, [api, active, signedIn, link, status.kind]);

  // Sans sélection (ou si c'est la racine), « la zone » revient à l'écran.
  const screen = design.screens[screenIndex];
  const zoneId = selected && selected !== screen?.root.id ? selected : null;
  // Pendant l'attente, la demande est déjà partie : rien à changer.
  const waiting = status.kind === "waiting";
  useEffect(() => {
    if (waiting) return;
    if ((mode === "zone" && !zoneId) || (mode === "edit" && !selected) || (mode === "insert" && !place)) setMode("screen");
  }, [mode, zoneId, selected, place, waiting]);

  const shot = useCapture(active && signedIn && !!link && !waiting, () => setMode("recreate"));

  const voice = useDictation(prompt, MAX_PROMPT, setPrompt);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!ask || handled.has(ask)) return;
    handled.add(ask);
    if (waiting) return ask.phone?.("L'IA travaille déjà sur une autre demande. Réessayez ensuite.");
    setMode(ask.mode);
    if (ask.prompt) {
      setPrompt(ask.prompt);
      void send(ask.mode, ask.prompt, ask.phone);
    }
    input.current?.focus();
    // Seulement quand une nouvelle demande arrive du canevas.
  }, [ask]);
  useEffect(() => onBusy?.(waiting), [waiting, onBusy]);

  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [waiting]);

  const poll = (jobId: string, since: number, m: Mode, end: Ending, delay = 800) => {
    const fail = (text: string, issues?: { path: string; message: string }[]) => {
      setStatus({ kind: "error", text, issues });
      end.phone?.(text);
    };
    setTimeout(async () => {
      if (!alive.current) return;
      let job: AiJob;
      try {
        job = await api.aiJob(jobId);
      } catch (e) {
        // Coupure réseau passagère : on réessaie, plus lentement.
        if (e instanceof ApiError && (e.code === "network" || e.code === "unavailable" || e.code === "rate_limited")) return poll(jobId, since, m, end, Math.min(delay * 2, 8000));
        return fail(explain(e));
      }
      if (!alive.current) return;
      if (job.status === "queued" || job.status === "running") {
        setStatus({ kind: "waiting", jobId, since, queued: job.status === "queued" });
        return poll(jobId, since, m, end, Math.min(delay * 1.5, 3000));
      }
      if (job.status === "failed" || !job.result) {
        return fail(job.error?.message ?? "La demande a échoué.", job.error?.issues);
      }
      if (end.review) {
        const r = onPropose(job.result);
        if (!r.ok) return setStatus({ kind: "error", text: r.reason });
        if (!r.count) return setStatus({ kind: "error", text: "L'IA n'a rien changé. Précisez votre demande et réessayez." });
        return setStatus({ kind: "review", count: r.count, model: job.usage?.model });
      }
      const applied = onApply(job.result, end.state);
      if (!applied.ok) return fail(applied.reason);
      end.phone?.();
      setStatus({ kind: "done", changes: job.result.changes, model: job.usage?.model, mode: m, lost: applied.lost });
    }, delay);
  };

  // Une nouvelle proposition partirait de l'écran sans les changements en attente.
  const isBlocked = (m: Mode) => pending > 0 && REVIEWED.has(m);
  const blocked = isBlocked(mode);
  // Vrai dès le clic, avant même la réponse du serveur : une demande ne part jamais deux fois.
  const sending = useRef(false);
  // Un état demandé depuis l'outil États le reste si la suite de la phrase est retouchée.
  const stateFor = (mode: Mode, prompt: string) => (mode === "generate" && ask?.state && ask.prompt && prompt.startsWith(ask.prompt.split(" », ")[0]) ? ask.state : undefined);
  const source = imported.trim();
  const isReady = (m: Mode, text: string) => {
    if (m === "recreate") return !!shot.capture && !shot.reading;
    if (m === "import") return !!source && source.length <= MAX_IMPORT;
    return !!text.trim();
  };
  const send = async (mode: Mode, prompt: string, phone?: Ending["phone"]) => {
    if (isBlocked(mode)) return phone?.("Cet écran a des changements à relire dans l'éditeur : acceptez-les ou refusez-les d'abord.");
    if (!link || !screen || !isReady(mode, prompt) || waiting || sending.current) return phone?.("L'éditeur n'a pas pu envoyer la demande. Réessayez.");
    voice.cancel();
    sending.current = true;
    const body = buildRequest(design, screenIndex, KINDS[mode], prompt, mode === "zone" ? zoneId : mode === "edit" ? selected : null, mode === "insert" ? place : null);
    if (mode === "recreate") body.image = shot.capture!.data;
    if (mode === "import") body.imported = source;
    if (!taste.on) body.style_memory = false;
    try {
      const r = await api.aiCreate(link.projectId, body);
      const since = Date.now();
      setStatus({ kind: "waiting", jobId: r.id, since, queued: true });
      setUsage((u) => (u ? { ...u, used_today: r.used_today, daily_limit: r.daily_limit } : u));
      poll(r.id, since, mode, { review: !phone && track && REVIEWED.has(mode), state: stateFor(mode, prompt), phone });
    } catch (e) {
      phone?.(explain(e));
      setStatus({ kind: "error", text: explain(e), issues: e instanceof ApiError ? e.issues : undefined });
    } finally {
      sending.current = false;
    }
  };

  // La demande déjà écrite reste là : elle repart d'ici, ou se copie pour Claude ou ChatGPT.
  const target = zoneId && screen ? findById(screen.root, zoneId) : null;
  const elsewhere = <AskElsewhere address={new URL("/mcp", api.baseUrl).toString()} request={prompt.trim() ? `Dans WordMobile, projet « ${link?.projectName ?? design.project} », écran « ${screen?.name} »${target ? `, élément « ${shownName(target)} » (${target.id})` : ""} : ${prompt.trim()}` : null} />;
  if (!signedIn || !link) {
    return (
      <div className="ai-panel">
        <p className="notice">L'IA travaille sur un projet en ligne : connectez-vous puis ouvrez ou créez un projet.</p>
        <button type="button" onClick={onOpenCloud}>
          {signedIn ? "Projets en ligne" : "Se connecter"}
        </button>
        {prompt.trim() ? <p className="small">Votre demande est gardée : « {prompt.trim()} »</p> : null}
        {elsewhere}
      </div>
    );
  }
  if (usage && !usage.enabled) {
    return (
      <div className="ai-panel">
        <p className="notice">Ici, les demandes passent par Claude ou ChatGPT : l'IA n'est pas activée sur ce serveur.</p>
        {elsewhere}
      </div>
    );
  }

  const elapsed = waiting ? Math.max(0, Math.round((now - status.since) / 1000)) : 0;
  return (
    <div className="ai-panel">
      <header className="inspector-head">
        <strong>IA</strong>
        {usage?.enabled ? (
          <span className="term" title={`Modèle : ${usage.model}`}>
            {usage.used_today ?? 0} / {usage.daily_limit} aujourd'hui
          </span>
        ) : null}
      </header>
      {usage?.available === false ? <p className="notice small">Le service d'IA est momentanément ralenti : les demandes attendent leur tour.</p> : null}
      <fieldset className="ai-modes" disabled={waiting}>
        <legend className="field-label">Que faire ?</legend>
        <label>
          <input type="radio" name="ai-mode" checked={mode === "generate"} onChange={() => setMode("generate")} /> Créer un nouvel écran
        </label>
        <label>
          <input type="radio" name="ai-mode" checked={mode === "recreate"} onChange={() => setMode("recreate")} /> Recréer un écran depuis une capture
        </label>
        <label>
          <input type="radio" name="ai-mode" checked={mode === "import"} onChange={() => setMode("import")} /> Créer un écran depuis un prompt trouvé ailleurs
        </label>
        <label>
          <input type="radio" name="ai-mode" checked={mode === "screen"} onChange={() => setMode("screen")} /> Restyler l'écran « {screen?.name} »
        </label>
        <label className={zoneId ? undefined : "muted"}>
          <input type="radio" name="ai-mode" checked={mode === "zone"} disabled={!zoneId} onChange={() => setMode("zone")} /> Restyler la sélection{zoneId ? ` « ${zoneId} »` : " (choisissez un élément)"}
        </label>
        <label className={selected ? undefined : "muted"}>
          <input type="radio" name="ai-mode" checked={mode === "edit"} disabled={!selected} onChange={() => setMode("edit")} /> Modifier la sélection, contenu compris{selected ? ` « ${selected} »` : ""}
        </label>
        <label className={place ? undefined : "muted"}>
          <input type="radio" name="ai-mode" checked={mode === "insert"} disabled={!place} onChange={() => setMode("insert")} /> Ajouter à la place choisie{place ? "" : " (cliquez sur une place vide du téléphone)"}
        </label>
      </fieldset>
      {mode === "recreate" ? <CapturePicker state={shot} disabled={waiting} /> : null}
      {mode === "import" ? (
        <ImportedPrompt
          value={imported}
          moved={moved}
          disabled={waiting}
          onChange={(text) => {
            setImported(text);
            setMoved(false);
          }}
        />
      ) : null}
      {mode === "insert" ? (
        <div className="chips" role="group" aria-label="Quoi ajouter">
          {STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={waiting}
              onClick={() => {
                // Remplace le début choisi avant, garde ce qui a été écrit.
                const old = STARTERS.find((x) => prompt.startsWith(x));
                const rest = (old ? prompt.slice(old.length) : prompt).replace(/^\s*:\s*/, "");
                setPrompt(`${s} : ${rest}`);
                input.current?.focus();
              }}
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}
      <label className="field">
        <span className="field-label">Votre demande</span>
        <textarea
          ref={input}
          rows={mode === "import" ? 3 : 5}
          maxLength={MAX_PROMPT}
          value={prompt}
          placeholder={PLACEHOLDERS[mode]}
          disabled={waiting}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text/plain");
            if ((mode === "import" && source) || !overflows(e.currentTarget, text)) return;
            e.preventDefault();
            setImported(text);
            setMoved(true);
            setMode("import");
          }}
          onChange={(e) => {
            voice.cancel();
            setPrompt(e.target.value);
          }}
        />
        <span className="field-hint">{HINTS[mode]}</span>
      </label>
      {voice.supported ? (
        <div className="voice-row">
          <MicButton state={voice} disabled={waiting}>
            Dicter
          </MicButton>
          <VoiceLang disabled={waiting || voice.listening} />
        </div>
      ) : null}
      <MicNote state={voice} />
      {REVIEWED.has(mode) ? (
        <label className="checkbox">
          <input
            type="checkbox"
            checked={track}
            disabled={waiting}
            onChange={(e) => {
              setTrack(e.target.checked);
              try {
                localStorage.setItem(TRACK_KEY, e.target.checked ? "1" : "0");
              } catch {
                /* le choix vaut alors pour cette visite */
              }
            }}
          />
          Relire les changements un par un
        </label>
      ) : null}
      <StyleMemoryBox state={taste} />
      {blocked && !waiting && status.kind !== "review" ? (
        <p className="notice small">
          Cet écran a déjà {pending} changement{pending > 1 ? "s" : ""} à relire : acceptez-les ou refusez-les d'abord.{" "}
          <button type="button" className="link" onClick={onReview}>
            Relire
          </button>
        </p>
      ) : null}
      <button type="button" className="primary" disabled={waiting || blocked || !isReady(mode, prompt)} onClick={() => void send(mode, prompt)}>
        {waiting ? "L'IA travaille…" : "Demander à l'IA"}
      </button>

      {status.kind === "waiting" ? (
        <p className="notice ai-wait" role="status">
          {status.queued ? "En attente de son tour" : "L'IA travaille"}… {elapsed} s. Cela prend souvent une à deux minutes ; vous pouvez continuer à éditer.
        </p>
      ) : null}
      {status.kind === "error" ? (
        <div className="error" role="alert">
          <p>{status.text}</p>
          {status.issues?.length ? (
            <ul className="small">
              {status.issues.slice(0, 5).map((i, n) => (
                <li key={n}>
                  <code>{i.path}</code> : {i.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {status.kind === "review" ? (
        <div className="ai-result" role="status">
          <p>
            <strong>
              {status.count} changement{status.count > 1 ? "s proposés" : " proposé"}.
            </strong>{" "}
            {pending ? "Le design ne change que si vous acceptez." : "Relecture terminée."}
          </p>
          <div className="row-fields">
            {pending ? (
              <button type="button" className="primary" onClick={onReview}>
                Relire les changements
              </button>
            ) : (
              <button type="button" onClick={() => setStatus({ kind: "idle" })}>
                Fermer
              </button>
            )}
          </div>
          {status.model ? <p className="muted small">Modèle : {status.model}</p> : null}
        </div>
      ) : null}
      {status.kind === "done" ? (
        <div className="ai-result" role="status">
          <p>
            <strong>{NEW_SCREEN.has(status.mode) ? "Nouvel écran ajouté." : "Proposition appliquée."}</strong> Vérifiez le résultat sur le canevas.
          </p>
          {status.mode === "recreate" && shot.capture ? <img className="capture-source" src={captureUrl(shot.capture)} alt="Capture d'origine, pour comparer" /> : null}
          {status.lost ? (
            <p className="notice small">
              {status.lost > 1 ? `${status.lost} notes, liens ou données reliées sont partis` : "Une note, un lien ou une donnée reliée est parti"} avec les éléments que l'IA a retirés.
            </p>
          ) : null}
          {status.changes.length ? (
            <ul className="ai-changes">
              {status.changes.map((c, n) => (
                <li key={n}>
                  {c.id ? <code>{c.id}</code> : null} {c.why}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="row-fields">
            <button type="button" onClick={() => setStatus({ kind: "idle" })}>
              Garder
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (onUndo()) setStatus({ kind: "idle" });
              }}
            >
              Annuler la proposition
            </button>
          </div>
          {status.model ? <p className="muted small">Modèle : {status.model}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
