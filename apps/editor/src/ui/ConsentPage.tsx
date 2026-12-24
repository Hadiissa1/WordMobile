/**
 * Page de consentement OAuth (`/oauth/consent`), étape 3.
 *
 * Quand Claude, ChatGPT ou Claude Code se connecte au serveur MCP,
 * Supabase Auth envoie la personne ici avec `?authorization_id=...`. La page
 * montre **qui** demande l'accès et **où** la personne sera renvoyée, puis
 * transmet son choix à Supabase. Le jeton obtenu par l'application n'ouvre
 * que le serveur MCP : lire, créer et modifier des écrans (voir docs/18).
 *
 * Le nom et le site de l'application sont déclarés par l'application
 * elle-même (inscription automatique) : on les affiche comme tels, sans
 * logo, et on met en avant l'adresse de retour, qui, elle, est vérifiée par
 * Supabase.
 */
import { useEffect, useState } from "react";
import type { Auth, OAuthGrant, OAuthRequest, Provider, SessionInfo } from "../auth/session";

const PROVIDER_NAMES: Record<Provider, string> = { github: "GitHub", google: "Google", gitlab: "GitLab", azure: "Microsoft", apple: "Apple" };
const ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

type State =
  | { kind: "loading" }
  | { kind: "signin" }
  | { kind: "error"; text: string }
  | { kind: "ask"; request: Extract<OAuthRequest, { kind: "consent" }> }
  | { kind: "leaving"; approved: boolean | null };

function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return u.host || url;
  } catch {
    return url;
  }
}

function isLocal(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  } catch {
    return false;
  }
}

/** Ce qu'un accès permet, en mots simples (voir crates/server/src/mcp). */
const CAN = [
  "Lire la liste de vos projets et équipes",
  "Lire les écrans et les tokens de vos designs",
  "Créer des projets, et ajouter ou modifier des écrans là où vous êtes éditeur (l'Historique garde la version d'avant)",
  "Envoyer le profil, des exemples de données et des captures de votre vrai projet",
];
const CANNOT = ["Supprimer un projet ou un écran, inviter ou partager", "Changer un écran que vous avez validé", "Voir votre mot de passe"];

const goTo = (url: string) => window.location.assign(url);

export function ConsentPage({ auth, search = window.location.search, href = window.location.href, navigate = goTo }: { auth: Auth; search?: string; href?: string; navigate?: (url: string) => void }) {
  const id = new URLSearchParams(search).get("authorization_id") ?? "";
  const [session, setSession] = useState<SessionInfo | null>(auth.session);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const off = auth.subscribe(setSession);
    if (!auth.supabaseEnabled) {
      setState({ kind: "error", text: "La connexion des applications demande Supabase Auth, qui n'est pas branché sur cet éditeur." });
      return off;
    }
    if (!ID_PATTERN.test(id)) {
      setState({ kind: "error", text: "Lien incomplet : relancez la connexion depuis l'application (Claude, ChatGPT ou Claude Code)." });
      return off;
    }
    auth
      .restore()
      .then((s) => {
        if (!s || s.kind !== "supabase") setState({ kind: "signin" });
      })
      .catch((e: Error) => setState({ kind: "error", text: e.message }));
    return off;
  }, [auth, id]);

  useEffect(() => {
    if (!session || session.kind !== "supabase" || !ID_PATTERN.test(id)) return;
    let alive = true;
    auth
      .oauthRequest(id)
      .then((r) => {
        if (!alive) return;
        if (r.kind === "redirect") {
          setState({ kind: "leaving", approved: null });
          navigate(r.url);
        } else {
          setState({ kind: "ask", request: r });
        }
      })
      .catch((e: Error) => alive && setState({ kind: "error", text: `Demande introuvable ou expirée (${e.message}). Relancez la connexion depuis l'application.` }));
    return () => {
      alive = false;
    };
  }, [auth, session, id, navigate]);

  async function decide(approve: boolean) {
    if (state.kind !== "ask") return;
    setBusy(true);
    try {
      const url = await auth.oauthDecide(state.request.id, approve);
      setState({ kind: "leaving", approved: approve });
      navigate(url);
    } catch (e) {
      setState({ kind: "error", text: `Échec : ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="consent">
      <div className="consent-card">
        <h1>
          Word<span>Mobile</span>
        </h1>
        {state.kind === "loading" ? <p className="muted">Chargement…</p> : null}
        {state.kind === "error" ? <p className="error">{state.text}</p> : null}
        {state.kind === "signin" ? <SignIn auth={auth} returnTo={href} /> : null}
        {state.kind === "leaving" ? <p className="notice">{state.approved === false ? "Accès refusé. Vous pouvez fermer cette page." : "C'est fait : retournez dans l'application."}</p> : null}
        {state.kind === "ask" ? (
          <>
            <h2>
              Autoriser <strong>{state.request.clientName || "une application"}</strong> à lire et modifier vos designs ?
            </h2>
            <p>
              Compte : <strong>{state.request.email}</strong>
            </p>
            <div className="consent-lists">
              <div>
                <h3>Elle pourra</h3>
                <ul>
                  {CAN.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3>Elle ne pourra pas</h3>
                <ul>
                  {CANNOT.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="small">
              Après votre choix, vous serez renvoyé vers <code>{hostOf(state.request.redirectUri)}</code>.
              {isLocal(state.request.redirectUri) ? " C'est votre propre ordinateur, comme le fait Claude Code." : " Vérifiez que vous reconnaissez cette adresse."}
            </p>
            {state.request.clientUri ? <p className="muted small">Site déclaré par l'application : {hostOf(state.request.clientUri)}</p> : null}
            {state.request.scopes.length ? <p className="muted small">Informations de compte demandées : {state.request.scopes.join(", ")}</p> : null}
            <div className="consent-actions">
              <button type="button" onClick={() => decide(false)} disabled={busy}>
                Refuser
              </button>
              <button type="button" className="primary" onClick={() => decide(true)} disabled={busy}>
                Autoriser
              </button>
            </div>
            <p className="muted small">Vous pourrez retirer cet accès à tout moment dans l'éditeur (Projets en ligne, Applications connectées).</p>
          </>
        ) : null}
      </div>
    </main>
  );
}

function SignIn({ auth, returnTo }: { auth: Auth; returnTo: string }) {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <section>
      <h2>Connectez-vous pour continuer</h2>
      <p className="muted small">Une application demande l'accès à vos designs WordMobile. Connectez-vous d'abord.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setMsg(null);
          try {
            await auth.signInWithEmail(email.trim(), returnTo);
            setMsg({ ok: true, text: "Lien envoyé. Ouvrez l'e-mail dans ce même navigateur." });
          } catch (err) {
            setMsg({ ok: false, text: `Échec : ${(err as Error).message}` });
          }
        }}
      >
        <label className="field">
          <span className="field-label">Adresse e-mail</span>
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <button type="submit" className="primary">
          Recevoir un lien de connexion
        </button>
      </form>
      {auth.config.providers.length ? (
        <div className="providers">
          {auth.config.providers.map((p) => (
            <button key={p} type="button" onClick={() => auth.signInWithProvider(p, returnTo).catch((err: Error) => setMsg({ ok: false, text: err.message }))}>
              Continuer avec {PROVIDER_NAMES[p]}
            </button>
          ))}
        </div>
      ) : null}
      {msg ? <p className={msg.ok ? "notice" : "error"}>{msg.text}</p> : null}
    </section>
  );
}

/** Applications connectées par OAuth (Claude, ChatGPT, Claude Code...), avec « Retirer ». */
export function ConnectedApps({ auth }: { auth: Auth }) {
  const [grants, setGrants] = useState<OAuthGrant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => {
    auth
      .oauthGrants()
      .then(setGrants)
      .catch((e: Error) => setError(e.message));
  };
  useEffect(load, [auth]);
  return (
    <section className="connected-apps">
      <h4>Applications connectées</h4>
      {error ? <p className="muted small">Liste indisponible ({error}).</p> : null}
      {grants && !grants.length ? <p className="muted small">Aucune. Claude, ChatGPT ou Claude Code apparaîtront ici après leur connexion.</p> : null}
      {grants?.length ? (
        <ul>
          {grants.map((g) => (
            <li key={g.clientId}>
              <span>
                <strong>{g.name || g.clientId}</strong> <span className="muted small">depuis le {new Date(g.grantedAt).toLocaleDateString("fr-FR")}</span>
              </span>
              <button
                type="button"
                aria-label={`Retirer l'accès de ${g.name || g.clientId}`}
                onClick={() =>
                  auth
                    .oauthRevoke(g.clientId)
                    .then(load)
                    .catch((e: Error) => setError(e.message))
                }
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
