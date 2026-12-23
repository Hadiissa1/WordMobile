/**
 * Panneau IA (étape 4) : décrire ce qu'on veut, et l'IA crée un nouvel
 * écran, restyle l'écran entier ou la zone sélectionnée, modifie cette zone
 * contenu compris, ou ajoute un élément à la place choisie sur le téléphone.
 *
 * La demande part au serveur (la clé de l'API Claude n'est jamais dans le
 * navigateur), attend son tour dans la file, puis revient vérifiée par le
 * validateur. La proposition s'applique comme un changement ordinaire :
 * « Annuler la proposition » (ou Ctrl+Z) revient en arrière.
 */
import { useEffect, useRef, useState } from "react";
import { ApiError, explain, type AiChange, type AiJob, type AiKind, type AiProposal, type AiUsage, type ApiClient } from "../api/client";
import { buildRequest, type Applied } from "../model/ai";
import type { Design } from "../model/types";
import type { Place } from "../model/zone";
import type { CloudLink } from "./CloudPanel";

export type AiMode = "generate" | "screen" | "zone" | "edit" | "insert";
type Mode = AiMode;

/** Demande venue du canevas. Avec un texte, elle part tout de suite si un projet en ligne est ouvert. */
export interface AiAsk {
  mode: AiMode;
  prompt?: string;
}

const PLACEHOLDERS: Record<Mode, string> = {
  generate: "Ex. : un écran de paiement avec le récapitulatif du panier, le choix de la carte et un gros bouton Payer.",
  screen: "Ex. : plus moderne et aéré, coins plus ronds, un accent violet.",
  zone: "Ex. : rends cette bannière plus visible, avec une entrée animée.",
  edit: "Ex. : ajoute un sous-titre et remplace l'image par un objet 3D.",
  insert: "Ex. : un diagramme des étapes de livraison, avec les couleurs de l'écran.",
};

const KINDS: Record<Mode, AiKind> = { generate: "generate", screen: "restyle", zone: "restyle", edit: "edit", insert: "insert" };

const HINTS: Record<Mode, string> = {
  generate: "L'IA reprend les tokens et le style de l'écran ouvert.",
  screen: "Les textes et les éléments restent les mêmes : seule la présentation change.",
  zone: "Les textes et les éléments restent les mêmes : seule la présentation change.",
  edit: "L'IA peut changer le contenu et la présentation de la sélection. Le reste de l'écran ne bouge pas.",
  insert: "L'IA crée un élément à la place choisie. Le reste de l'écran ne bouge pas.",
};

/** Débuts de phrase pour un ajout. */
const STARTERS = ["Un dessin 2D", "Un objet 3D", "Un diagramme", "Un graphique", "Un tableau"];

type Status =
  | { kind: "idle" }
  | { kind: "waiting"; jobId: string; since: number; queued: boolean }
  | { kind: "done"; changes: AiChange[]; model?: string; mode: Mode; lost?: number }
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
  onApply,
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
  onApply: (p: AiProposal) => Applied;
  onUndo: () => boolean;
  onOpenCloud: () => void;
}) {
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [mode, setMode] = useState<Mode>("screen");
  const [prompt, setPrompt] = useState("");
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

  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!ask || waiting) return;
    setMode(ask.mode);
    if (ask.prompt) {
      setPrompt(ask.prompt);
      void send(ask.mode, ask.prompt);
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

  const poll = (jobId: string, since: number, m: Mode, delay = 800) => {
    setTimeout(async () => {
      if (!alive.current) return;
      let job: AiJob;
      try {
        job = await api.aiJob(jobId);
      } catch (e) {
        // Coupure réseau passagère : on réessaie, plus lentement.
        if (e instanceof ApiError && (e.code === "network" || e.code === "unavailable" || e.code === "rate_limited")) return poll(jobId, since, m, Math.min(delay * 2, 8000));
        return setStatus({ kind: "error", text: explain(e) });
      }
      if (!alive.current) return;
      if (job.status === "queued" || job.status === "running") {
        setStatus({ kind: "waiting", jobId, since, queued: job.status === "queued" });
        return poll(jobId, since, m, Math.min(delay * 1.5, 3000));
      }
      if (job.status === "failed" || !job.result) {
        return setStatus({ kind: "error", text: job.error?.message ?? "La demande a échoué.", issues: job.error?.issues });
      }
      const applied = onApply(job.result);
      if (!applied.ok) return setStatus({ kind: "error", text: applied.reason });
      setStatus({ kind: "done", changes: job.result.changes, model: job.usage?.model, mode: m, lost: applied.lost });
    }, delay);
  };

  const send = async (mode: Mode, prompt: string) => {
    if (!link || !screen || !prompt.trim() || waiting) return;
    const body = buildRequest(design, screenIndex, KINDS[mode], prompt, mode === "zone" ? zoneId : mode === "edit" ? selected : null, mode === "insert" ? place : null);
    try {
      const r = await api.aiCreate(link.projectId, body);
      const since = Date.now();
      setStatus({ kind: "waiting", jobId: r.id, since, queued: true });
      setUsage((u) => (u ? { ...u, used_today: r.used_today, daily_limit: r.daily_limit } : u));
      poll(r.id, since, mode);
    } catch (e) {
      setStatus({ kind: "error", text: explain(e), issues: e instanceof ApiError ? e.issues : undefined });
    }
  };

  if (!signedIn || !link) {
    return (
      <div className="ai-panel">
        <p className="notice">L'IA travaille sur un projet en ligne : connectez-vous puis ouvrez ou créez un projet.</p>
        <button type="button" onClick={onOpenCloud}>
          {signedIn ? "Projets en ligne" : "Se connecter"}
        </button>
      </div>
    );
  }
  if (usage && !usage.enabled) {
    return (
      <div className="ai-panel">
        <p className="notice">L'IA n'est pas activée sur ce serveur (clé de l'API Claude absente, voir docs/20).</p>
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
        <textarea ref={input} rows={5} maxLength={2000} value={prompt} placeholder={PLACEHOLDERS[mode]} disabled={waiting} onChange={(e) => setPrompt(e.target.value)} />
        <span className="field-hint">{HINTS[mode]}</span>
      </label>
      <button type="button" className="primary" disabled={waiting || !prompt.trim()} onClick={() => void send(mode, prompt)}>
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
      {status.kind === "done" ? (
        <div className="ai-result" role="status">
          <p>
            <strong>{status.mode === "generate" ? "Nouvel écran ajouté." : "Proposition appliquée."}</strong> Vérifiez le résultat sur le canevas.
          </p>
          {status.lost ? (
            <p className="notice small">
              {status.lost} note{status.lost > 1 ? "s" : ""} ou lien{status.lost > 1 ? "s sont partis" : " est parti"} avec les éléments que l'IA a retirés.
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
