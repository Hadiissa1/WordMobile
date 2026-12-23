/** Scénario guidé : la page qui le présente, et la carte qui accompagne dans le studio. */
import { useEffect, useRef } from "react";
import { GUIDE_STEPS } from "../model/guide";
import { Brand } from "./Brand";

export function GuidePage({ warning, onStart, onClose, onNew, onModels }: { /** Design qui sera remplacé. */ warning?: string; onStart: () => void; onClose: () => void; onNew: () => void; onModels: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="page" role="region" aria-label="Scénario guidé">
      <header className="topbar">
        <Brand />
        <div className="cloud">
          <button type="button" onClick={onClose}>
            ← Retour
          </button>
          <button type="button" className="ink" onClick={onNew}>
            Nouveau projet
          </button>
        </div>
      </header>
      <main className="page-main">
        <h1 ref={heading} tabIndex={-1}>
          Mission 01 / Lancer une boutique
        </h1>
        <p className="page-lead">Lina vend des sacs. Elle veut rendre le bouton d'achat plus visible, sans changer la photo ni le prix.</p>
        <ol className="guide-steps">
          {GUIDE_STEPS.map((s, i) => (
            <li key={s.title}>
              <span className="guide-number" aria-hidden="true">
                0{i + 1}
              </span>
              <div>
                <strong>{s.title}</strong>
                <p>{s.detail}</p>
              </div>
            </li>
          ))}
        </ol>
        {warning ? <p className="notice">« {warning} » n'est pas enregistré en ligne et sera remplacé par la boutique d'exemple.</p> : null}
        <div className="row-fields">
          <button type="button" className="primary" onClick={onStart}>
            {warning ? "Remplacer et commencer le scénario" : "Commencer le scénario"} →
          </button>
          <button type="button" onClick={onModels}>
            Explorer les modèles
          </button>
        </div>
      </main>
    </div>
  );
}

export function Coach({ step, low, onStyle, onClose }: { step: number; /** En bas à gauche : une page couvre le studio. */ low: boolean; /** Applique le style proposé (étape 4). */ onStyle: () => void; onClose: () => void }) {
  const over = step >= GUIDE_STEPS.length;
  const s = GUIDE_STEPS[step];
  return (
    <aside className={`coach${low ? " low" : ""}`} aria-label="Scénario guidé en cours">
      <div className="coach-head">
        <span>{over ? "Scénario terminé" : `Étape ${step + 1} sur ${GUIDE_STEPS.length}`}</span>
        <button type="button" className="icon-btn" aria-label="Quitter le scénario" onClick={onClose}>
          ✕
        </button>
      </div>
      <progress max={GUIDE_STEPS.length} value={step} aria-label="Avancement du scénario" />
      <div role="status">
        <strong>{over ? "La boutique de Lina est prête" : s.title}</strong>
        <p>{over ? "Copiez le brief, ou revenez au studio pour continuer à la modifier." : s.detail}</p>
      </div>
      {step === 3 ? (
        <button type="button" className="primary" onClick={onStyle}>
          Appliquer le style proposé
        </button>
      ) : null}
    </aside>
  );
}
