/**
 * Relier GitHub (`/github`), dans son propre onglet : elle mène à GitHub, puis
 * en reçoit le retour. Le studio, resté ouvert à côté, se met à jour tout seul.
 * Voir docs/48-github.md.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiClient, ApiError, explain, type GitHubLinkStatus } from "../api/client";
import { Auth, readAuthConfig } from "../auth/session";
import { listRepos } from "../codegen/github";
import { HomeLink } from "./Brand";
import "./account.css";

/** Ce que GitHub a écrit dans l'adresse au retour. */
export interface GitHubReturn {
  code: string | null;
  state: string | null;
  error: string | null;
  /** `install`, `update` ou `request` : des dépôts viennent d'être choisis. */
  setup: string | null;
}

/**
 * Lit le retour et l'efface de l'adresse. À faire avant de charger Supabase,
 * qui prendrait ce `code` pour le sien.
 */
export function takeGitHubReturn(): GitHubReturn {
  const q = new URLSearchParams(window.location.search);
  if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  return { code: q.get("code"), state: q.get("state"), error: q.get("error"), setup: q.get("setup_action") };
}

type State =
  | { kind: "wait"; text: string }
  | { kind: "signin" }
  | { kind: "closed" }
  | { kind: "failed"; text: string }
  | { kind: "choose"; login: string; url: string }
  /** Le choix attend l'accord du propriétaire de l'organisation. */
  | { kind: "asked" }
  | { kind: "done"; login: string; repos: number; url: string };

export function GitHubPage({ back, auth: authProp, apiUrl = import.meta.env.VITE_API_URL || "http://127.0.0.1:8080", fetchImpl, navigate = (url) => window.location.assign(url) }: { back: GitHubReturn; auth?: Auth; apiUrl?: string; fetchImpl?: typeof fetch; navigate?: (url: string) => void }) {
  const auth = useMemo(() => authProp ?? new Auth(readAuthConfig()), [authProp]);
  const api = useMemo(() => new ApiClient(apiUrl, () => auth.accessToken(), fetchImpl), [apiUrl, auth, fetchImpl]);
  const [state, setState] = useState<State>({ kind: "wait", text: "Un instant…" });

  const go = useCallback(
    async (from: GitHubReturn | null) => {
      setState({ kind: "wait", text: "Un instant…" });
      try {
        const session = auth.session ?? (await auth.restore());
        if (session?.kind !== "supabase") return setState({ kind: "signin" });
        if (from?.error) return setState({ kind: "failed", text: from.error === "access_denied" ? "Vous avez annulé sur GitHub. Rien n'a été relié." : "GitHub n'a pas donné son accord. Réessayez." });
        let status: GitHubLinkStatus = from?.code && from.state ? await api.githubFinish(from.code, from.state) : await api.githubStatus();
        if (!status.available || !status.choose_url) return setState({ kind: "closed" });
        if (from?.setup === "request") return setState({ kind: "asked" });
        if (!status.linked) {
          setState({ kind: "wait", text: "Ouverture de GitHub…" });
          return navigate(await api.githubStart());
        }
        const repos = await listRepos(await api.githubToken());
        const { login } = status.linked;
        setState(repos.length ? { kind: "done", login, repos: repos.length, url: status.choose_url } : { kind: "choose", login, url: status.choose_url });
      } catch (e) {
        setState({ kind: "failed", text: e instanceof ApiError ? explain(e) : e instanceof Error ? e.message : "Erreur inattendue." });
      }
    },
    [api, auth, navigate],
  );
  // Un code de GitHub ne sert qu'une fois.
  const started = useRef(false);
  useEffect(() => {
    document.title = "Relier GitHub, WordMobile";
    if (started.current) return;
    started.current = true;
    void go(back);
  }, [go, back]);

  const body = () => {
    switch (state.kind) {
      case "wait":
        return <p role="status">{state.text}</p>;
      case "signin":
        return (
          <>
            <p>Connectez-vous d'abord à WordMobile, pour que le lien soit gardé dans votre compte.</p>
            <a className="button primary" href="/espace#connecteurs">
              Me connecter
            </a>
          </>
        );
      case "closed":
        return <p>Le lien avec GitHub n'est pas encore ouvert sur ce site. Vous pouvez envoyer votre code avec un jeton, depuis « Exporter ».</p>;
      case "failed":
        return (
          <>
            <p className="error" role="alert">
              {state.text}
            </p>
            <button type="button" className="primary" onClick={() => void go(null)}>
              Réessayer
            </button>
          </>
        );
      case "choose":
        return (
          <>
            <p role="status">Votre compte {state.login} est relié. Il reste à choisir où WordMobile peut écrire.</p>
            <p>Sur GitHub, prenez « Only select repositories » et le dépôt de votre application. WordMobile ne verra pas les autres.</p>
            <a className="button primary" href={state.url}>
              Choisir mes dépôts
            </a>
          </>
        );
      case "asked":
        return <p role="status">Votre demande est partie au propriétaire de l'organisation GitHub. Dès qu'il l'accepte, le dépôt apparaît dans « Exporter ».</p>;
      case "done":
        return (
          <>
            <p role="status">
              C'est relié, avec le compte {state.login} et {state.repos > 1 ? `${state.repos} dépôts` : "un dépôt"}. Vous n'aurez plus à donner de jeton.
            </p>
            <p>Revenez à l'onglet WordMobile : il est déjà à jour.</p>
            <p className="github-links">
              <a href={state.url}>Changer les dépôts</a>
              <a href="/espace#connecteurs">Mes connecteurs</a>
            </p>
          </>
        );
    }
  };
  return (
    <div className="space">
      <header className="space-bar">
        <HomeLink />
      </header>
      <main className="github-page">
        <h1>Relier GitHub</h1>
        <div className="space-card">{body()}</div>
      </main>
    </div>
  );
}
