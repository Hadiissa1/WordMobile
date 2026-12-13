/** Problèmes trouvés par le validateur (le même que celui du serveur). */
import type { Issue } from "../validator";

export function IssuesPanel({ issues, source, onPick }: { issues: Issue[]; source: "local" | "server"; onPick: (i: Issue) => void }) {
  if (issues.length === 0) return null;
  return (
    <div className="issues" role="region" aria-label="Problèmes du design">
      <h4>
        {issues.length} problème{issues.length > 1 ? "s" : ""} {source === "server" ? "signalé(s) par le serveur" : "à corriger avant d'enregistrer en ligne"}
      </h4>
      <ul>
        {issues.slice(0, 50).map((i, n) => (
          <li key={`${i.path}-${n}`}>
            <button type="button" className="link" onClick={() => onPick(i)}>
              <code>{i.path}</code>
            </button>{" "}
            {i.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
