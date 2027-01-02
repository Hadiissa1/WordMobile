/**
 * Onglet « Parcours » (étape 10) : au centre ([`FlowView`]) un téléphone où
 * les liens marchent ; à droite ([`FlowPanel`]) le chemin suivi, les liens de
 * l'écran affiché et ce qui manque au parcours.
 */
import { flowIssues, iconOf, screenLinks, TRANSITIONS, type Link } from "../model/links";
import type { Theme } from "../model/tokens";
import { DEVICES, type Design } from "../model/types";
import { Explain } from "./Explain";
import { FlowLayers } from "./FlowLayers";
import { typeName } from "./Inspector";
import type { FlowState } from "./useFlow";
import { usePhoneScale } from "./usePhoneScale";
import { missingLinks } from "../model/pages";
import { ScenarioSection } from "./ScenarioSection";
import type { ScenarioState } from "./useScenario";

export function FlowView({ state, scenario, design, theme }: { state: FlowState; scenario: ScenarioState; design: Design; theme: Theme }) {
  const { current } = state;
  const device = DEVICES[current.device] ?? DEVICES["iphone-15"];
  const { box, scale } = usePhoneScale(device);
  return (
    <div className="canvas" ref={box}>
      <div className={`phone flow-phone${state.hint ? " flow-hint" : ""}`} data-theme={theme} style={{ width: device.width, height: device.height, transform: `scale(${scale})` }} onClickCapture={scenario.touched} onKeyDownCapture={(e) => e.key === "Enter" && scenario.touched()} onClick={state.miss}>
        <FlowLayers state={state} design={design} theme={theme} spot={scenario.spot} />
      </div>
      <div className="canvas-caption" role="status">
        {scenario.caption ?? state.message ?? `Parcours : essayez l'écran « ${current.name} »`}
      </div>
    </div>
  );
}

const label = (l: Link): string => {
  if (l.tab !== undefined && l.el.type === "tabbar") return `Onglet « ${l.el.tabs[l.tab].label} »`;
  if (l.icon !== undefined && l.el.type === "header") return `Icône « ${iconOf(l.el.actions![l.icon])} »`;
  if (l.el.type === "header") return "Bouton retour de la barre de titre";
  return `${typeName(l.el.type)}${l.el.type === "button" ? ` « ${l.el.label} »` : ""}`;
};

export function FlowPanel({ state, scenario, design, onCreatePages, onEdit, onScreen }: { state: FlowState; scenario: ScenarioState; design: Design; onCreatePages: () => void; onEdit: (screenId: string, elementId: string) => void; onScreen: (screenId: string) => void }) {
  const { flow, current } = state;
  const name = (id: string) => design.screens.find((s) => s.id === id)?.name ?? id;
  const links = screenLinks(current.root);
  const issues = flowIssues(design);
  const missing = missingLinks(design);
  return (
    <div className="flow-panel">
      <header className="inspector-head">
        <strong>Parcours</strong>
        <span className="term">navigation simulée</span>
      </header>
      <Explain id="parcours" />
      <div className="row-fields">
        <button type="button" disabled={flow.stack.length < 2} onClick={() => state.follow(null, {})}>
          ← Écran précédent
        </button>
        <button type="button" onClick={state.restart}>
          ↺ Recommencer
        </button>
      </div>
      {missing.length ? (
        <>
          <h4>
            {missing.length} bouton{missing.length > 1 ? "s" : ""} sans page
          </h4>
          <p className="muted small">
            {missing
              .slice(0, 6)
              .map((m) => `« ${m.label} »`)
              .join(", ")}
            {missing.length > 6 ? "…" : ""}
          </p>
          <button type="button" className="primary" onClick={onCreatePages} title="Boutons, onglets, cartes et icônes : chacun reçoit une page selon son libellé. Annulable d'un coup.">
            ＋ Créer les pages et les relier
          </button>
        </>
      ) : null}
      <ScenarioSection state={scenario} design={design} />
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
            <li key={`${l.el.id}-${l.tab ?? ""}-${l.icon ?? ""}`}>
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
        <p className="notice small">Aucun lien sur cet écran. Dans l'onglet Style, choisissez un bouton, une carte, une ligne, une image, une icône, une barre de titre ou une barre d'onglets, puis « Au toucher ».</p>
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
