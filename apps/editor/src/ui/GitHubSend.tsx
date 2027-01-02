/** Exporter : envoyer le code de l'application dans un dépôt GitHub. Voir docs/48-github.md. */
import { useCallback, useEffect, useState } from "react";
import { ApiError, explain } from "../api/client";
import type { GeneratedProject } from "../codegen";
import { FolderError } from "../codegen/folder";
import { withPhotos } from "../photos/export";
import { GitHubError, parseRepo, sendToGitHub, TOKEN_PAGE, type Repo, type Sent } from "../codegen/github";
import { HowTo } from "./HowTo";
import { LINK_PAGE, type GitHubLink } from "./useGitHubLink";

export const REPO_KEY = "wordmobile.github";
/** Un jeton collé reste en mémoire : fermer ou recharger la page l'oublie. */
let keptToken = "";

function lastRepo(): string {
  try {
    return localStorage.getItem(REPO_KEY) ?? "";
  } catch {
    return "";
  }
}

interface SendProps {
  project: GeneratedProject;
  name: string;
  ready: boolean;
}
type Target = { repo: string; run: <T>(work: (token: string) => Promise<T>) => Promise<T> };

/** L'envoi, le même avec le lien permanent ou avec un jeton collé. */
function useSend({ project, name }: SendProps, explainError: (e: unknown) => string) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = async ({ repo, run }: Target) => {
    setError(null);
    setSent(null);
    const target = parseRepo(repo);
    if (!target) return setError("Écrivez le dépôt comme « mon-compte/mon-application », ou collez son adresse GitHub.");
    setBusy(true);
    try {
      const whole = await withPhotos(project);
      setSent(await run((token) => sendToGitHub(target, token, whole, name)));
      try {
        localStorage.setItem(REPO_KEY, target);
      } catch {
        // Sans stockage, le nom sera à redonner la prochaine fois.
      }
    } catch (e) {
      setError(explainError(e));
    } finally {
      setBusy(false);
    }
  };
  const answer = (
    <>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {sent ? <Result sent={sent} /> : null}
    </>
  );
  return { busy, send, answer };
}

const known = (e: unknown) => (e instanceof GitHubError || e instanceof FolderError ? e.message : "L'envoi a échoué. Réessayez.");

export function GitHubSend({ title = "2. GitHub", link = null, ...props }: SendProps & { title?: string; /** Le lien permanent, s'il est proposé ici. */ link?: GitHubLink | null }) {
  const [open, setOpen] = useState(false);
  const byToken = open && !link?.login;
  return (
    <section className="page-row github-send">
      <div>
        <h2>{title}</h2>
        <p>Envoie ce code dans votre dépôt, dans une pull request que vous acceptez. Gratuit, avec votre compte GitHub.</p>
      </div>
      {link?.login ? (
        <LinkedSend key={link.login} {...props} link={link} />
      ) : link ? (
        <>
          <a className="button primary" href={LINK_PAGE} target="_blank" rel="noreferrer">
            Relier GitHub
          </a>
          <p className="small github-once">
            À faire une seule fois.{" "}
            {open ? null : (
              <button type="button" className="link" onClick={() => setOpen(true)}>
                Utiliser plutôt un jeton
              </button>
            )}
          </p>
        </>
      ) : open ? null : (
        <button type="button" onClick={() => setOpen(true)}>
          Relier GitHub
        </button>
      )}
      {byToken ? <TokenSend {...props} /> : null}
      {link && !link.login ? <HowTo video="github" title="Voir en vidéo" time="1:00" /> : null}
    </section>
  );
}

/** GitHub est relié : on choisit un dépôt dans la liste, et c'est tout. */
function LinkedSend({ link, ...props }: SendProps & { link: GitHubLink }) {
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [repo, setRepo] = useState(lastRepo);
  const { busy, send, answer } = useSend(props, (e) => {
    if (e instanceof ApiError) return explain(e);
    if (e instanceof GitHubError && (e.status === 403 || e.status === 404)) return "WordMobile n'a pas accès à ce dépôt. Ajoutez-le avec « Choisir les dépôts ».";
    return known(e);
  });
  const { repos: read } = link;
  const load = useCallback(() => {
    read().then(
      (all) => {
        setRepos(all);
        setFailed(null);
        setRepo((now) => all.find((r) => r.name.toLowerCase() === now.toLowerCase())?.name ?? (all.length === 1 ? all[0].name : ""));
      },
      (e) => setFailed(e instanceof ApiError ? explain(e) : known(e)),
    );
  }, [read]);
  useEffect(() => {
    load();
    // On choisit ses dépôts dans un autre onglet : au retour, la liste est à jour.
    const back = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send({ repo, run: link.withToken });
      }}
    >
      {repos?.length ? (
        <label className="field">
          <span className="field-label">Dépôt</span>
          <select required value={repo} onChange={(e) => setRepo(e.target.value)}>
            <option value="" disabled>
              Choisir…
            </option>
            {repos.map((r) => (
              <option key={r.name} value={r.name}>
                {r.name}
                {r.private ? " (privé)" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : repos ? (
        <p className="notice">WordMobile n'a encore accès à aucun dépôt. Choisissez-en un sur GitHub, puis revenez ici.</p>
      ) : failed ? null : (
        <p className="muted" role="status">
          Lecture de vos dépôts…
        </p>
      )}
      {failed ? (
        <p className="error" role="alert">
          {failed}{" "}
          <button type="button" className="link" onClick={load}>
            Réessayer
          </button>
        </p>
      ) : null}
      <p className="small">
        Relié au compte {link.login}.{" "}
        <a href={link.chooseUrl} target="_blank" rel="noreferrer">
          Choisir les dépôts
        </a>
      </p>
      <button type="submit" className="primary" disabled={busy || !props.ready || !repo || !repos?.length}>
        {busy ? "Envoi…" : "Envoyer sur GitHub"}
      </button>
      {answer}
    </form>
  );
}

function TokenSend(props: SendProps) {
  const [repo, setRepo] = useState(lastRepo);
  const [token, setToken] = useState(keptToken);
  const { busy, send, answer } = useSend(props, known);
  const run: Target["run"] = async (work) => {
    const done = await work(token.trim());
    keptToken = token.trim();
    return done;
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send({ repo, run });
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
      <button type="submit" className="primary" disabled={busy || !props.ready}>
        {busy ? "Envoi…" : "Envoyer sur GitHub"}
      </button>
      {answer}
    </form>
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
