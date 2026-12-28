/**
 * Connexion et projets en ligne : se connecter (Supabase Auth ou jeton
 * d'API), choisir une équipe, ouvrir un projet ou en créer un.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiClient, explain, type Me, type Org, type Project } from "../api/client";
import type { Auth, Provider, SessionInfo } from "../auth/session";
import { ConnectedApps } from "./ConsentPage";

const PROVIDER_NAMES: Record<Provider, string> = { github: "GitHub", google: "Google", gitlab: "GitLab", azure: "Microsoft", apple: "Apple" };

export interface CloudLink {
  orgId: string;
  projectId: string;
  projectName: string;
  /** Révision du serveur sur laquelle repose le design ouvert (null : jamais enregistré). */
  revision: number | null;
}

export function CloudPanel({ auth, api, session, link, onOpen, onCreate, onClose, returnTo }: { auth: Auth; api: ApiClient; session: SessionInfo | null; link: CloudLink | null; onOpen: (p: Project) => void; onCreate?: (orgId: string, name: string) => Promise<void>; onClose: () => void; /** Page où revenir après la connexion ; par défaut, celle-ci. */ returnTo?: string }) {
  return (
    <div className="dialog-backdrop" role="presentation" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Projets en ligne" onClick={(e) => e.stopPropagation()}>
        <header className="dialog-head">
          <h3>Projets en ligne</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </header>
        {session ? <Projects auth={auth} api={api} session={session} link={link} onOpen={onOpen} onCreate={onCreate} /> : <SignIn auth={auth} server={api.baseUrl} returnTo={returnTo} />}
      </div>
    </div>
  );
}

export function SignIn({ auth, server, returnTo }: { auth: Auth; server: string; returnTo?: string }) {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="signin">
      {auth.supabaseEnabled ? (
        <section>
          <h4>Se connecter</h4>
          <p className="muted">Pour garder vos projets et les retrouver sur tous vos appareils. Sans mot de passe.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setMsg(null);
              try {
                await auth.signInWithEmail(email.trim(), returnTo);
                setMsg({ ok: true, text: "Lien envoyé. Ouvrez l'e-mail dans ce même navigateur." });
              } catch (err) {
                setMsg({ ok: false, text: `Échec : ${(err as Error).message}` });
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field">
              <span className="field-label">Adresse e-mail</span>
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <button type="submit" className="primary" disabled={busy}>
              Recevoir un lien de connexion
            </button>
          </form>
          {auth.config.providers.length ? (
            <div className="providers">
              {auth.config.providers.map((p) => (
                <button key={p} type="button" onClick={() => auth.signInWithProvider(p, returnTo).catch((err) => setMsg({ ok: false, text: (err as Error).message }))}>
                  Continuer avec {PROVIDER_NAMES[p]}
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : (
        <p className="notice">La connexion par Supabase n'est pas encore branchée sur cet éditeur. En attendant, utilisez un jeton d'API (voir docs/17).</p>
      )}
      <details open={!auth.supabaseEnabled}>
        <summary>Pour les développeurs : jeton d'API</summary>
        <p className="muted small">Serveur : {server}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              auth.useApiToken(token);
              setToken("");
            } catch (err) {
              setMsg({ ok: false, text: (err as Error).message });
            }
          }}
        >
          <label className="field">
            <span className="field-label">Jeton wm_…</span>
            <input type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} />
            <span className="field-hint">Gardé seulement le temps de l'onglet, jamais enregistré.</span>
          </label>
          <button type="submit">Utiliser ce jeton</button>
        </form>
      </details>
      {msg ? <p className={msg.ok ? "notice" : "error"}>{msg.text}</p> : null}
    </div>
  );
}

function Projects({ auth, api, session, link, onOpen, onCreate }: { auth: Auth; api: ApiClient; session: SessionInfo; link: CloudLink | null; onOpen: (p: Project) => void; onCreate?: (orgId: string, name: string) => Promise<void> }) {
  const [me, setMe] = useState<Me | null>(null);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [org, setOrg] = useState<string>(link?.orgId ?? "");
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([api.me(), api.orgs()])
      .then(([m, o]) => {
        if (!alive) return;
        setMe(m);
        setOrgs(o);
        setOrg((cur) => (cur && o.some((x) => x.id === cur) ? cur : (o[0]?.id ?? "")));
      })
      .catch((e) => alive && setError(explain(e)));
    return () => {
      alive = false;
    };
  }, [api, session]);

  const refresh = useCallback(() => {
    if (!org) return;
    setProjects(null);
    api
      .projects(org)
      .then((p) => setProjects(p.items))
      .catch((e) => setError(explain(e)));
  }, [api, org]);
  useEffect(refresh, [refresh]);

  const role = orgs.find((o) => o.id === org)?.role;
  return (
    <div className="projects">
      <div className="account">
        <span>
          Connecté : <strong>{me?.display_name ?? session.label}</strong> <span className="muted">({session.kind === "token" ? "jeton d'API" : "Supabase"})</span>
        </span>
        <a className="space-link" href="/espace">
          Mon espace
        </a>
        <button type="button" onClick={() => auth.signOut()}>
          Se déconnecter
        </button>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {orgs.length > 1 ? (
        <label className="field">
          <span className="field-label">Équipe</span>
          <select value={org} onChange={(e) => setOrg(e.target.value)}>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.role === "owner" ? "propriétaire" : o.role === "editor" ? "éditeur" : "lecteur"})
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <h4>Projets</h4>
      {projects === null ? (
        <p className="muted">Chargement…</p>
      ) : projects.length === 0 ? (
        <p className="muted">Aucun projet dans cette équipe.</p>
      ) : (
        <ul className="project-list">
          {projects.map((p) => (
            <li key={p.id} className={link?.projectId === p.id ? "current" : undefined}>
              <span>
                <strong>{p.name}</strong>
                <span className="muted small"> {p.design_revision ? `révision ${p.design_revision}` : "pas encore de design"}</span>
              </span>
              <button type="button" onClick={() => onOpen(p)} data-open={p.name}>
                {link?.projectId === p.id ? "Recharger" : "Ouvrir"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {onCreate && role && role !== "viewer" ? (
        <form
          className="row-fields"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            setBusy(true);
            setError(null);
            try {
              await onCreate(org, name.trim());
              setName("");
            } catch (err) {
              setError(explain(err));
              refresh();
            } finally {
              setBusy(false);
            }
          }}
        >
          <input type="text" placeholder="Nom du nouveau projet" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} aria-label="Nom du nouveau projet" />
          <button type="submit" className="primary" disabled={busy || !name.trim()}>
            Créer avec le design actuel
          </button>
        </form>
      ) : null}
      {session.kind === "supabase" ? <ConnectedApps auth={auth} /> : null}
    </div>
  );
}
