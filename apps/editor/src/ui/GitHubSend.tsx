/** Exporter : envoyer le code de l'application dans un dépôt GitHub. Voir docs/48-github.md. */
import { useState } from "react";
import type { GeneratedProject } from "../codegen";
import { FolderError } from "../codegen/folder";
import { withPhotos } from "../photos/export";
import { GitHubError, parseRepo, sendToGitHub, TOKEN_PAGE, type Sent } from "../codegen/github";

export const REPO_KEY = "wordmobile.github";
/** Le jeton reste en mémoire : fermer ou recharger la page l'oublie. */
let keptToken = "";

function lastRepo(): string {
  try {
    return localStorage.getItem(REPO_KEY) ?? "";
  } catch {
    return "";
  }
}

export function GitHubSend({ project, name, ready, title = "2. GitHub" }: { project: GeneratedProject; name: string; ready: boolean; title?: string }) {
  const [open, setOpen] = useState(false);
  const [repo, setRepo] = useState(lastRepo);
  const [token, setToken] = useState(keptToken);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setError(null);
    setSent(null);
    const target = parseRepo(repo);
    if (!target) return setError("Écrivez le dépôt comme « mon-compte/mon-application », ou collez son adresse GitHub.");
    setBusy(true);
    try {
      const result = await sendToGitHub(target, token.trim(), await withPhotos(project), name);
      keptToken = token.trim();
      setSent(result);
      try {
        localStorage.setItem(REPO_KEY, target);
      } catch {
        // Sans stockage, le nom sera à réécrire la prochaine fois.
      }
    } catch (e) {
      setError(e instanceof GitHubError || e instanceof FolderError ? e.message : "L'envoi a échoué. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page-row github-send">
      <div>
        <h2>{title}</h2>
        <p>Envoie ce code dans votre dépôt, dans une pull request que vous acceptez. Gratuit, avec votre compte GitHub.</p>
      </div>
      {open ? null : (
        <button type="button" onClick={() => setOpen(true)}>
          Relier GitHub
        </button>
      )}
      {open ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="field">
            <span className="field-label">Dépôt</span>
            <input required value={repo} placeholder="mon-compte/mon-application" autoCapitalize="none" spellCheck={false} onChange={(e) => setRepo(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Jeton GitHub</span>
            <input required type="password" value={token} placeholder="github_pat_…" autoComplete="off" onChange={(e) => setToken(e.target.value)} />
          </label>
          <p className="small">
            <a href={TOKEN_PAGE} target="_blank" rel="noreferrer">
              Créer le jeton sur GitHub
            </a>{" "}
            : choisissez « Only select repositories » et ce seul dépôt. WordMobile l'oublie quand vous fermez la page et ne l'envoie qu'à GitHub.
          </p>
          <button type="submit" className="primary" disabled={busy || !ready}>
            {busy ? "Envoi…" : "Envoyer sur GitHub"}
          </button>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          {sent ? <Result sent={sent} /> : null}
        </form>
      ) : null}
    </section>
  );
}

function Result({ sent }: { sent: Sent }) {
  const files = `${sent.changed} fichier${sent.changed > 1 ? "s" : ""}`;
  return (
    <div role="status">
      <p>
        {!sent.changed ? "Ce code est déjà sur GitHub. " : sent.opened ? `C'est envoyé : ${files}. Il reste à accepter la pull request. ` : `${files} mis à jour dans la pull request ouverte. `}
        {sent.url ? (
          <a href={sent.url} target="_blank" rel="noreferrer">
            Ouvrir la pull request
          </a>
        ) : null}
      </p>
      {sent.kept.length ? <p title={sent.kept.join("\n")}>{sent.kept.length === 1 ? `${sent.kept[0]} a été changé sur GitHub : WordMobile n'y touche pas.` : `${sent.kept.length} fichiers ont été changés sur GitHub : WordMobile n'y touche pas.`}</p> : null}
    </div>
  );
}
