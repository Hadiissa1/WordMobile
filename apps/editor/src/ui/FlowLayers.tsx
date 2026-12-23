/** Les écrans d'un parcours, empilés : l'onglet « Parcours » (étape 10) et la page du téléphone (étape 11). */
import type { Step } from "../model/links";
import type { Theme } from "../model/tokens";
import type { Design } from "../model/types";
import { ScreenView } from "../render/Renderer";
import type { FlowState } from "./useFlow";

/** Écrans gardés montés sous celui affiché : au retour, ils retrouvent leur défilement. */
const KEPT = 8;

export function FlowLayers({ state, design, theme, spot }: { state: FlowState; design: Design; theme: Theme; spot?: string | null }) {
  const { flow } = state;
  const top = flow.stack.at(-1)!;
  const layers: { step: Step; role: string }[] = flow.stack.slice(-KEPT).map((step, i, all) => {
    const place = all.length - 1 - i;
    const arriving = flow.arriving === top.key;
    if (place === 0) return { step, role: arriving ? `top enter-${step.transition}` : "top" };
    return { step, role: place === 1 && arriving ? `under under-${top.transition}` : "hidden" };
  });
  if (flow.leaving) layers.push({ step: flow.leaving, role: `leave leave-${flow.leaving.transition}` });
  return layers.map(({ step, role }) => {
    const screen = design.screens.find((s) => s.id === step.screenId)!;
    const live = role.startsWith("top");
    return (
      <div key={step.key} className={`flow-layer ${role.split(" ").map((r) => `flow-${r}`).join(" ")}`} inert={!live} data-flow-screen={live ? screen.id : undefined}>
        <ScreenView root={screen.root} tokens={design.tokens} theme={screen.theme ?? theme} onLink={state.follow} spot={live ? spot : null} animate />
      </div>
    );
  });
}
