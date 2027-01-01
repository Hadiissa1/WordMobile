/** Le lien permanent avec GitHub, vu de l'éditeur et de l'espace client. Voir docs/48-github.md. */
import { useCallback, useEffect, useState } from "react";
import { ApiError, type ApiClient, type GitHubLinkStatus } from "../api/client";
import { GitHubError, listRepos, type Repo } from "../codegen/github";

/** La page qui mène à GitHub et qui en reçoit le retour (`GitHubPage`). */
export const LINK_PAGE = "/github";

export const unlinkedError = (e: unknown) => e instanceof ApiError && e.code === "github_unlinked";

export interface GitHubLink {
  /** Le compte GitHub relié ; `null` : pas encore relié. */
  login: string | null;
  linkedAt: string | null;
  chooseUrl: string;
  /** Lance `work` avec un jeton en cours ; un jeton refusé est remplacé une fois. */
  withToken: <T>(work: (token: string) => Promise<T>) => Promise<T>;
  repos: () => Promise<Repo[]>;
  unlink: () => Promise<{ revoked: boolean }>;
  refresh: () => void;
}

/**
 * `null` : rien à proposer (pas connecté, connecté avec un jeton d'API, serveur
 * sans GitHub App ou injoignable). L'envoi avec un jeton reste alors possible.
 */
export function useGitHubLink(api: ApiClient, on: boolean): GitHubLink | null {
  const [status, setStatus] = useState<GitHubLinkStatus | null>(null);
  const refresh = useCallback(() => {
    api.githubStatus().then(setStatus, () => undefined);
  }, [api]);
  useEffect(() => {
    if (!on) return setStatus(null);
    refresh();
    // On relie dans un autre onglet : au retour, l'état est à jour.
    const back = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [on, refresh]);

  const withToken = useCallback(
    async <T,>(work: (token: string) => Promise<T>): Promise<T> => {
      try {
        try {
          return await work(await api.githubToken());
        } catch (e) {
          if (!(e instanceof GitHubError && e.status === 401)) throw e;
          return await work(await api.githubToken(true));
        }
      } catch (e) {
        if (unlinkedError(e)) refresh();
        throw e;
      }
    },
    [api, refresh],
  );
  const repos = useCallback(() => withToken(listRepos), [withToken]);
  const unlink = useCallback(async () => {
    const done = await api.githubUnlink();
    setStatus((s) => s && { ...s, linked: null });
    return done;
  }, [api]);

  if (!on || !status?.available || !status.choose_url) return null;
  return { login: status.linked?.login ?? null, linkedAt: status.linked?.linked_at ?? null, chooseUrl: status.choose_url, withToken, repos, unlink, refresh };
}
