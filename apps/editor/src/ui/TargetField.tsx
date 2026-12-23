/** Onglet Projet : le langage du projet, choisi au démarrage et modifiable ici. */
import { findTarget, TARGETS } from "../model/targets";

export function TargetField({ target, onChange }: { target: string | undefined; onChange: (target: string | undefined) => void }) {
  const known = findTarget(target);
  return (
    <div className="project-panel">
      <label className="field">
        <span className="field-label">Langage du projet</span>
        <select value={target ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Pas encore décidé</option>
          {TARGETS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}, {t.language}
            </option>
          ))}
          {target && !known ? <option value={target}>{target}</option> : null}
        </select>
        <span className="field-hint">
          {!target
            ? "Claude Code devra reconnaître la techno lui-même."
            : known?.guide
              ? "Claude Code reçoit le guide WordMobile de cette techno avec chaque écran."
              : "Transmis à Claude Code. WordMobile n'a pas encore de guide pour cette techno : il suivra les conventions du projet."}
        </span>
      </label>
    </div>
  );
}
