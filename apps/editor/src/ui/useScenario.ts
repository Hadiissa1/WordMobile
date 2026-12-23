/** Le scénario d'utilisation joué dans l'onglet « Parcours » : chaque toucher s'éclaire, puis se fait. */
import { useEffect, useMemo, useState } from "react";
import { buildScenario, spotOf, type ScenarioKind, type ScenarioStep } from "../model/scenario";
import type { Design } from "../model/types";
import type { FlowState } from "./useFlow";

/** Temps laissé pour lire l'étape avant le toucher, en ms. */
export const STEP_MS = 1800;

export interface ScenarioState {
  kind: ScenarioKind;
  setKind: (k: ScenarioKind) => void;
  steps: ScenarioStep[];
  /** Étape en cours ; `null` : le scénario n'est pas ouvert. Égale à `steps.length` une fois fini. */
  at: number | null;
  playing: boolean;
  play: () => void;
  pause: () => void;
  goTo: (i: number) => void;
  /** Ce qui va être touché, pour l'aperçu. */
  spot: string | null;
  /** L'étape en cours, dite sous le téléphone. */
  caption: string | null;
  /** La personne touche l'aperçu elle-même : le scénario lui laisse la main. */
  touched: () => void;
}

export function useScenario(design: Design, flow: FlowState, active: boolean): ScenarioState {
  const [kind, setKindRaw] = useState<ScenarioKind>("essential");
  const [run, setRun] = useState<{ design: Design; at: number; playing: boolean } | null>(null);
  const steps = useMemo(() => (active ? buildScenario(design, kind) : []), [active, design, kind]);
  // Un design modifié change le scénario : on repart du début.
  const now = active && run?.design === design ? run : null;
  const at = now?.at ?? null;
  const playing = now?.playing ?? false;
  const step = at === null ? undefined : steps[at];

  const goTo = (i: number, play = false) => {
    if (!steps.length) return;
    flow.place(steps[i].stack);
    setRun({ design, at: i, playing: play });
  };

  useEffect(() => {
    if (!playing || !step || at === null) return;
    const t = setTimeout(() => {
      flow.follow(step.link.to, { transition: step.link.transition, tab: step.link.tab !== undefined });
      setRun({ design, at: at + 1, playing: at + 1 < steps.length });
    }, STEP_MS);
    return () => clearTimeout(t);
    // `flow` change à chaque rendu ; l'étape suffit à dire quand repartir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, step, at, steps, design]);

  // Ce qui va être touché doit se voir, même plus bas dans l'écran.
  useEffect(() => {
    if (!step) return;
    document.querySelector(".flow-top .wm-spot")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [step]);

  return {
    kind,
    setKind: (k) => {
      setKindRaw(k);
      setRun(null);
    },
    steps,
    at,
    playing,
    play: () => goTo(at === null || at >= steps.length ? 0 : at, true),
    pause: () => now && setRun({ ...now, playing: false }),
    goTo: (i) => goTo(i),
    spot: step ? spotOf(step.link) : null,
    caption: at === null ? null : step ? `${at + 1}/${steps.length} · ${step.text}` : "Scénario terminé.",
    touched: () => setRun(null),
  };
}
