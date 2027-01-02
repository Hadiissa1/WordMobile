/** Aperçu plein écran : le parcours se teste au toucher, sur l'appareil choisi. */
import { useEffect, useMemo, useState } from "react";
import { missingLinks } from "../model/pages";
import type { Theme } from "../model/tokens";
import { DEVICES, type Design, type DeviceId, type Screen } from "../model/types";
import { Explain } from "./Explain";
import { Brand, UiIcon } from "./Brand";
import { FlowLayers } from "./FlowLayers";
import { useFlow } from "./useFlow";
import { usePhoneScale } from "./usePhoneScale";

export function PreviewPage({ design, screen, theme, onTheme, onVisit, onCreatePages, onPhone, onExport, onClose }: {
  design: Design;
  /** Écran de départ : celui ouvert dans l'éditeur. */
  screen: Screen;
  theme: Theme;
  onTheme: (t: Theme) => void;
  /** Écran affiché, à chaque changement. */
  onVisit: (screenId: string) => void;
  /** Crée les pages des boutons qui n'en ont pas. */
  onCreatePages: () => void;
  onPhone: () => void;
  onExport: () => void;
  onClose: () => void;
}) {
  const [device, setDevice] = useState<DeviceId>(screen.device);
  // Le design ne change pas : seul l'aperçu prend la taille choisie.
  const shown = useMemo(() => ({ ...design, screens: design.screens.map((s) => ({ ...s, device })) }), [design, device]);
  const state = useFlow(shown, screen, true);
  const { box, scale } = usePhoneScale(DEVICES[device]);
  const current = state.current;
  const missing = useMemo(() => missingLinks(design).length, [design]);
  useEffect(() => onVisit(current.id), [current.id, onVisit]);

  return (
    <div className="preview" role="region" aria-label="Aperçu plein écran">
      <header className="preview-bar">
        <button type="button" onClick={onClose}>
          ← Fermer l'aperçu
        </button>
        <div className="segmented" role="group" aria-label="Appareil de l'aperçu">
          {(Object.keys(DEVICES) as DeviceId[]).map((d) => (
            <button key={d} type="button" aria-pressed={d === device} onClick={() => setDevice(d)}>
              {DEVICES[d].label}
            </button>
          ))}
        </div>
        <div className="preview-end">
          <button type="button" className="night" onClick={() => onTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? "☾ Sombre" : "☀ Clair"}
          </button>
          <button type="button" className="night" onClick={onPhone}>
            Sur téléphone
          </button>
          <button type="button" className="primary" onClick={onExport}>
            Exporter
          </button>
        </div>
      </header>
      <div className="preview-body">
        <div className="preview-text">
          <Brand />
          <h1>{design.project}</h1>
          <p>Essayez l'application : touchez les boutons, tapez dans la recherche, choisissez un filtre.</p>
          <Explain id="tester" />
          <div className="row-fields">
            <button type="button" className="night" disabled={state.flow.stack.length < 2} onClick={() => state.follow(null, {})}>
              ← Écran précédent
            </button>
            <button type="button" className="night" onClick={state.restart}>
              ↺ Recommencer
            </button>
          </div>
          <p role="status">{state.message ?? ""}</p>
          {missing ? (
            <button type="button" className="night" onClick={onCreatePages} title="Chacun reçoit une page selon son libellé. Annulable d'un coup dans le studio.">
              ＋ Créer les pages manquantes ({missing})
            </button>
          ) : null}
        </div>
        <div className="preview-stage" ref={box}>
          <div className={`phone flow-phone${state.hint ? " flow-hint" : ""}`} data-theme={theme} style={{ width: DEVICES[device].width, height: DEVICES[device].height, transform: `scale(${scale})` }} onClick={state.miss}>
            <FlowLayers state={state} design={shown} theme={theme} />
          </div>
        </div>
        <nav className="preview-screens" aria-label="Écrans de l'aperçu">
          {design.screens.map((s, i) => (
            <button key={s.id} type="button" aria-current={s.id === current.id ? "true" : undefined} onClick={() => state.place([{ screenId: s.id, transition: "none" }])}>
              <span>{String(i + 1).padStart(2, "0")}</span> {s.name}
            </button>
          ))}
        </nav>
      </div>
      <p className="preview-caption">
        <UiIcon name="phone" size={16} /> {DEVICES[device].label} · {current.name}
      </p>
    </div>
  );
}
