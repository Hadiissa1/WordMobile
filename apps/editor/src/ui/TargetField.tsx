/** Onglet Projet : le langage du projet, choisi au démarrage et modifiable ici. */
import type { TeamGuide } from "../model/targetCatalog";
import { findTarget, isTested, TARGETS } from "../model/targets";

export function TargetField({ target, teams, onChange, onCatalog }: {
  target: string | undefined;
  /** Technos ajoutées par l'équipe du projet. */
  teams: TeamGuide[];
  onChange: (target: string | undefined) => void;
  onCatalog: () => void;
}) {
  const known = findTarget(target);
  const team = known ? undefined : teams.find((g) => g.stored.target === target);
  const own = teams.filter((g, i) => !findTarget(g.stored.target) && teams.findIndex((x) => x.stored.target === g.stored.target) === i);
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
          {own.map(({ stored }) => (
            <option key={stored.target} value={stored.target}>
              {stored.profile.name}, {stored.profile.language}
            </option>
          ))}
          {target && !known && !team ? <option value={target}>{target}</option> : null}
        </select>
        <span className="field-hint">
          {!target
            ? "Claude Code devra reconnaître la techno lui-même."
            : known
              ? isTested(known.id)
                ? "Claude Code reçoit le guide WordMobile de cette techno avec chaque écran."
                : "Claude Code reçoit le guide WordMobile de cette techno. Il vient de la documentation officielle et n'a pas encore servi dans une vraie application."
              : team
                ? `Claude Code reçoit le guide ajouté par ${team.org.name} avec chaque écran.`
                : "Transmis à Claude Code. Aucun guide pour cette techno : il suivra les conventions du projet."}
        </span>
      </label>
      <button type="button" className="link" onClick={onCatalog}>
        Voir les guides, ou en ajouter un
      </button>
    </div>
  );
}
