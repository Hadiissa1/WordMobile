/**
 * « Votre style » (étape 15) : ce que l'IA a retenu des changements acceptés
 * et refusés. On le voit, on l'oublie, on le coupe.
 *
 * La mémoire est sur le serveur et n'appartient qu'à la personne connectée.
 * Une panne ici ne gêne jamais la relecture : la leçon est perdue, c'est tout.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ApiClient, StylePreference, StyleMemory } from "../api/client";
import type { Decision } from "../model/taste";

const KEY = "wordmobile.style.memory";

function readOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export interface StyleMemoryState {
  /** `null` : pas connecté, ou serveur injoignable. */
  memory: StyleMemory | null;
  on: boolean;
  setOn: (on: boolean) => void;
  teach: (d: Decision) => void;
  unteach: (d: Decision) => void;
  forget: (p?: StylePreference) => void;
}

export function useStyleMemory(api: ApiClient, account: string | undefined, active: boolean): StyleMemoryState {
  const [memory, setMemory] = useState<StyleMemory | null>(null);
  const [on, setOnState] = useState(readOn);
  // Un envoi à la fois : annuler ne double jamais la décision qu'il annule.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const current = useRef(account);
  current.current = account;

  const run = useCallback(
    (send: () => Promise<StyleMemory>) => {
      if (!account) return;
      queue.current = queue.current.then(async () => {
        // On a pu se déconnecter, ou changer de compte, entre-temps.
        if (current.current !== account) return;
        const m = await send().catch(() => null);
        // Une réponse inattendue ne doit pas casser l'éditeur.
        if (Array.isArray(m?.preferences) && current.current === account) setMemory(m);
      });
    },
    [account],
  );
  useEffect(() => setMemory(null), [api, account]);
  // Lue seulement quand un panneau l'affiche.
  useEffect(() => {
    if (active) run(() => api.styleMemory());
  }, [api, run, active]);

  return useMemo(
    () => ({
      memory,
      on,
      setOn: (next) => {
        setOnState(next);
        try {
          localStorage.setItem(KEY, next ? "1" : "0");
        } catch {
          /* le choix vaut alors pour cette visite */
        }
      },
      teach: (d) => {
        if (on && d.lessons.length) run(() => api.styleDecide(d));
      },
      unteach: (d) => {
        if (d.lessons.length) run(() => api.styleUndo(d.id));
      },
      forget: (p) => run(() => (p ? api.styleForget(p.family, p.trait) : api.styleForgetAll())),
    }),
    [memory, on, api, run],
  );
}

function List({ title, items, onForget }: { title: string; items: StylePreference[]; onForget: (p: StylePreference) => void }) {
  if (!items.length) return null;
  return (
    <>
      <h4>{title}</h4>
      <ul className="style-list" aria-label={title}>
        {items.map((p) => (
          <li key={`${p.family} ${p.trait}`}>
            <span>
              {p.text}
              <span className="muted small">
                {" "}
                · {p.likes ? p.accepted : p.refused} fois sur {p.accepted + p.refused}
              </span>
            </span>
            <button type="button" className="quiet" aria-label={`Oublier : ${p.text}`} title="Oublier" onClick={() => onForget(p)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function StyleMemoryBox({ state }: { state: StyleMemoryState }) {
  const { memory, on } = state;
  if (!memory) return null;
  const n = memory.preferences.length;
  return (
    <details className="style-memory">
      <summary>
        Votre style <span className="muted small">{!on ? "coupé" : n ? `${n} goût${n > 1 ? "s" : ""} retenu${n > 1 ? "s" : ""}` : "rien de retenu"}</span>
      </summary>
      <label className="checkbox">
        <input type="checkbox" checked={on} onChange={(e) => state.setOn(e.target.checked)} />
        Apprendre de mes choix et en tenir compte
      </label>
      {n ? (
        <>
          <List title="Vous aimez" items={memory.preferences.filter((p) => p.likes)} onForget={state.forget} />
          <List title="Vous évitez" items={memory.preferences.filter((p) => !p.likes)} onForget={state.forget} />
        </>
      ) : (
        <p className="small">Un goût est retenu quand deux propositions relues vont dans le même sens : coins, espaces, ombres, fonds, animations…</p>
      )}
      <p className="muted small">Visible par vous seul, et valable dans tous vos projets. Votre demande et le thème du projet passent toujours avant.</p>
      {memory.reviews ? (
        <button type="button" className="danger" onClick={() => state.forget()}>
          Tout oublier
        </button>
      ) : null}
    </details>
  );
}
