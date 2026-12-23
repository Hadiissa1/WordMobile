/**
 * Outil « États » (étape 14) : ce que montre l'écran ouvert pendant le
 * chargement, vide ou en erreur, et ce qui manque au design entier.
 */
import { baseOf, expectedStates, neededStates, STATE_KINDS, statesOf, type StateKind } from "../model/states";
import type { Design, Screen } from "../model/types";

const TITLES: Record<StateKind, string> = { loading: "Chargement", empty: "Vide", error: "Erreur" };
const OPTIONAL = "Cet écran peut s'en passer.";

export function StatesPanel({ design, screen, onCreate, onAskAi, onScreen }: { design: Design; screen: Screen; onCreate: (wanted: { screenId: string; kind: StateKind }[]) => void; onAskAi: (base: Screen, kind: StateKind) => void; onScreen: (screenId: string) => void }) {
  const base = baseOf(design, screen);
  const has = statesOf(design, base.id);
  const wanted = expectedStates(base);
  const needed = neededStates(design);
  const elsewhere = [...new Set(needed.map((n) => n.screen))].filter((s) => s !== base);
  return (
    <div className="flow-panel">
      <header className="inspector-head">
        <strong>États</strong>
        <span className="term">chargement, vide, erreur</span>
      </header>
      <h4>États de « {base.name} »</h4>
      <ul className="flow-links state-list" aria-label="États de l'écran">
        <li>
          <span>
            <strong>Normal</strong>
          </span>
          <button type="button" className="link" disabled={screen === base} onClick={() => onScreen(base.id)}>
            {screen === base ? "Affiché" : "Voir"}
          </button>
        </li>
        {STATE_KINDS.map((kind) => {
          const made = has[kind];
          return (
            <li key={kind} data-state={kind} className={!made && wanted[kind] ? "state-missing" : undefined}>
              <span>
                <strong>{TITLES[kind]}</strong>
                {made ? null : <span className="muted small"> {wanted[kind] ? `Manque. ${wanted[kind]}` : OPTIONAL}</span>}
              </span>
              {made ? (
                <button type="button" className="link" disabled={made === screen} onClick={() => onScreen(made.id)}>
                  {made === screen ? "Affiché" : "Voir"}
                </button>
              ) : (
                <span className="state-actions">
                  <button type="button" aria-label={`Créer l'état ${TITLES[kind].toLowerCase()}`} onClick={() => onCreate([{ screenId: base.id, kind }])}>
                    Créer
                  </button>
                  <button type="button" className="link" aria-label={`Dessiner l'état ${TITLES[kind].toLowerCase()} avec l'IA`} onClick={() => onAskAi(base, kind)}>
                    ✦ Avec l'IA
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {needed.length ? (
        <>
          <h4>
            {needed.length} état{needed.length > 1 ? "s manquent" : " manque"} dans le design
          </h4>
          <button type="button" className="primary" onClick={() => onCreate(needed.map((n) => ({ screenId: n.screen.id, kind: n.kind })))} title="Chaque état part de son écran : même style, même barre de titre, mêmes onglets. Annulable d'un coup.">
            ＋ Créer tous les états manquants
          </button>
          {elsewhere.length ? (
            <ul className="flow-links" aria-label="Autres écrans incomplets">
              {elsewhere.map((s) => (
                <li key={s.id}>
                  <span>
                    <strong>{s.name}</strong>
                    <span className="muted small">
                      {" "}
                      {needed
                        .filter((n) => n.screen === s)
                        .map((n) => TITLES[n.kind].toLowerCase())
                        .join(", ")}
                    </span>
                  </span>
                  <button type="button" className="link" onClick={() => onScreen(s.id)}>
                    Ouvrir
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="notice small">Aucun état ne manque.</p>
      )}
      <p className="muted small">Un état se retouche comme un écran. Claude Code le reçoit comme un état du même écran, pas comme une page de plus.</p>
    </div>
  );
}
