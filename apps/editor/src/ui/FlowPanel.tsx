/**
 * Onglet « Parcours » (étape 10) : au centre ([`FlowView`]) un téléphone où
 * les liens marchent ; à droite ([`FlowPanel`]) le chemin suivi, les liens de
 * l'écran affiché et ce qui manque au parcours.
 */
import { flowIssues, screenLinks, TRANSITIONS, type Link, type Step } from "../model/links";
import type { Theme } from "../model/tokens";
import { DEVICES, type Design } from "../model/types";
import { ScreenView } from "../render/Renderer";
import { typeName } from "./Inspector";
import type { FlowState } from "./useFlow";
import { usePhoneScale } from "./usePhoneScale";

/** Écrans gardés montés sous celui affiché : au retour, ils retrouvent leur défilement. */
const KEPT = 8;

export function FlowView({ state, design, theme }: { state: FlowState; design: Design; theme: Theme }) {
  const { flow, current } = state;
  const device = DEVICES[current.device] ?? DEVICES["iphone-15"];
  const { box, scale } = usePhoneScale(device);
  const top = flow.stack.at(-1)!;
  const layers: { step: Step; role: string }[] = flow.stack.slice(-KEPT).map((step, i, all) => {
    const place = all.length - 1 - i;
    const arriving = flow.arriving === top.key;
    if (place === 0) return { step, role: arriving ? `top enter-${step.transition}` : "top" };
    return { step, role: place === 1 && arriving ? `under under-${top.transition}` : "hidden" };
  });
  if (flow.leaving) layers.push({ step: flow.leaving, role: `leave leave-${flow.leaving.transition}` });
  return (
    <div className="canvas" ref={box}>
      <div className={`phone flow-phone${state.hint ? " flow-hint" : ""}`} data-theme={theme} style={{ width: device.width, height: device.height, transform: `scale(${scale})` }} onClick={state.miss}>
        {layers.map(({ step, role }) => {
          const screen = design.screens.find((s) => s.id === step.screenId)!;
          const live = role.startsWith("top");
          return (
            <div key={step.key} className={`flow-layer ${role.split(" ").map((r) => `flow-${r}`).join(" ")}`} inert={!live} data-flow-screen={live ? screen.id : undefined}>
              <ScreenView root={screen.root} tokens={design.tokens} theme={screen.theme ?? theme} onLink={state.follow} animate />
            </div>
          );
        })}
      </div>
      <div className="canvas-caption" role="status">
        {state.message ?? `Parcours : touchez l'écran « ${current.name} »`}
      </div>
    </div>
  );
}

const label = (l: Link): string => {
  if (l.tab !== undefined && l.el.type === "tabbar") return `Onglet « ${l.el.tabs[l.tab].label} »`;
  if (l.el.type === "header") return "Bouton retour de la barre de titre";
  return `${typeName(l.el.type)}${l.el.type === "button" ? ` « ${l.el.label} »` : ""}`;
};

export function FlowPanel({ state, design, onEdit, onScreen }: { state: FlowState; design: Design; onEdit: (screenId: string, elementId: string) => void; onScreen: (screenId: string) => void }) {
  const { flow, current } = state;
  const name = (id: string) => design.screens.find((s) => s.id === id)?.name ?? id;
  const links = screenLinks(current.root);
  const issues = flowIssues(design);
  return (
    <div className="flow-panel">
      <header className="inspector-head">
        <strong>Parcours</strong>
        <span className="term">navigation simulée</span>
      </header>
      <div className="row-fields">
        <button type="button" disabled={flow.stack.length < 2} onClick={() => state.follow(null, {})}>
          ← Écran précédent
        </button>
        <button type="button" onClick={state.restart}>
          ↺ Recommencer
        </button>
      </div>
      <h4>Chemin suivi</h4>
      <ol className="flow-path" aria-label="Chemin suivi">
        {flow.stack.map((s, i) => (
          <li key={s.key} aria-current={i === flow.stack.length - 1 ? "step" : undefined}>
            {name(s.screenId)}
          </li>
        ))}
      </ol>
      <h4>Liens de « {current.name} »</h4>
      {links.length ? (
        <ul className="flow-links" aria-label="Liens de l'écran">
          {links.map((l) => (
            <li key={`${l.el.id}-${l.tab ?? ""}`}>
              <span>
                {label(l)} → <strong>{l.to === null ? "écran précédent" : name(l.to)}</strong>
                {l.to !== null && l.tab === undefined ? <span className="muted small"> ({TRANSITIONS.find((t) => t.value === l.transition)?.label})</span> : null}
              </span>
              <button type="button" className="link" onClick={() => onEdit(current.id, l.el.id)}>
                Modifier
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="notice small">Aucun lien sur cet écran. Dans l'onglet Propriétés, choisissez un bouton, une carte, une ligne, une image, une icône ou une barre d'onglets, puis « Au toucher ».</p>
      )}
      {issues.length ? (
        <>
          <h4>À vérifier</h4>
          <ul className="flow-links" aria-label="À vérifier">
            {issues.map(({ screen, kind }) => (
              <li key={screen.id}>
                <span>
                  <strong>{screen.name}</strong> : {kind === "unreachable" ? `aucun chemin n'y mène depuis « ${design.screens[0].name} »` : "on ne peut pas en repartir"}
                </span>
                <button type="button" className="link" onClick={() => onScreen(screen.id)}>
                  Ouvrir
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="muted small">Le parcours part de l'écran ouvert. Touchez une zone sans lien : les zones reliées s'éclairent. Claude Code reçoit ces liens avec chaque écran.</p>
    </div>
  );
}
