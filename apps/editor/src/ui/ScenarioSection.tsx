/** Le scénario d'utilisation, dans l'onglet « Parcours » : le lire, le jouer, le télécharger. */
import { useEffect, useRef } from "react";
import { scenarioText } from "../model/scenario";
import type { Design } from "../model/types";
import type { ScenarioState } from "./useScenario";

export function ScenarioSection({ state, design }: { state: ScenarioState; design: Design }) {
  const { steps, at, playing, kind } = state;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.querySelector("[aria-current]")?.scrollIntoView?.({ block: "nearest" });
  }, [at]);

  const download = () => {
    const url = URL.createObjectURL(new Blob([scenarioText(design, kind, steps)], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = kind === "full" ? "visite-complete.md" : "scenario.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <h4>Scénario d'utilisation</h4>
      <div className="row-fields">
        <button type="button" aria-pressed={kind === "essential"} onClick={() => state.setKind("essential")}>
          Principal
        </button>
        <button type="button" aria-pressed={kind === "full"} onClick={() => state.setKind("full")}>
          Visite complète
        </button>
      </div>
      {steps.length ? (
        <>
          <ol className="scenario" aria-label="Étapes du scénario" ref={list}>
            {steps.map((s, i) => (
              <li key={i} aria-current={i === at ? "step" : undefined}>
                <button type="button" onClick={() => state.goTo(i)}>
                  {i + 1}. {s.text}
                </button>
              </li>
            ))}
          </ol>
          <div className="row-fields">
            {playing ? (
              <button type="button" onClick={state.pause}>
                ⏸ Pause
              </button>
            ) : (
              <button type="button" className="primary" onClick={state.play}>
                {at !== null && at > 0 && at < steps.length ? "▶ Reprendre" : "▶ Jouer le scénario"}
              </button>
            )}
            <button type="button" onClick={download} title="Le scénario en texte (.md)">
              Télécharger
            </button>
          </div>
        </>
      ) : (
        <p className="notice small">Reliez d'abord les écrans : le scénario suit les liens.</p>
      )}
    </>
  );
}
