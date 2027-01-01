/**
 * Se connecter : Google, Apple ou GitHub en un geste, ou son adresse e-mail.
 * La même partie sert dans l'espace client, le studio et la page de
 * consentement. Seuls les fournisseurs activés dans Supabase sont montrés.
 */
import { useEffect, useState, type ReactNode } from "react";
import type { Auth, Provider } from "../auth/session";

const PROVIDER_NAMES: Record<Provider, string> = { google: "Google", apple: "Apple", github: "GitHub", gitlab: "GitLab", azure: "Microsoft" };

/** Les signes des marques, dessinés ici : rien n'est demandé à leurs serveurs. */
const MARKS: Partial<Record<Provider, ReactNode>> = {
  google: (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  ),
  apple: (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        fill="currentColor"
        d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"
      />
    </svg>
  ),
  github: (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57v-2.2c-3.34.72-4.04-1.42-4.04-1.42-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.83 1.24 1.83 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.02 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22v3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3z"
      />
    </svg>
  ),
};

/** Avec plusieurs façons, on oublie laquelle on avait prise : l'appareil s'en souvient. */
const LAST = "wordmobile.signin";
const lastUsed = () => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};
const remember = (p: Provider) => {
  try {
    localStorage.setItem(LAST, p);
  } catch {
    // Stockage refusé : rien ne sera rappelé.
  }
};

/** Ce qui est parti par e-mail, et à qui. */
type Sent = { email: string };

export function SignIn({ auth, server, returnTo, title = "Se connecter", lead = "Pour garder vos projets et les retrouver sur tous vos appareils. Sans mot de passe." }: { auth: Auth; /** Montre aussi le jeton d'API, pour ce serveur. */ server?: string; returnTo?: string; title?: string; lead?: string }) {
  const [providers, setProviders] = useState<Provider[]>(auth.config.providers);
  const [last] = useState(lastUsed);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(auth.returnError);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!auth.supabaseEnabled) return;
    let alive = true;
    void auth.openProviders().then((p) => alive && setProviders(p));
    return () => {
      alive = false;
    };
  }, [auth]);

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(`Échec : ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="signin">
      {auth.supabaseEnabled ? (
        <section>
          <h2 className="signin-title">{title}</h2>
          <p className="muted">{lead}</p>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          {sent ? (
            <div className="signin-sent">
              <p className="notice" role="status">
                E-mail envoyé à <strong>{sent.email}</strong>. {auth.config.emailCode ? "Tapez ici le code qu'il contient." : "Ouvrez son lien dans ce même navigateur."}
              </p>
              {auth.config.emailCode ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void attempt(() => auth.confirmEmailCode(sent.email, code));
                  }}
                >
                  <label className="field">
                    <span className="field-label">Code reçu par e-mail</span>
                    <input className="signin-code" type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9 ]{6,12}" title="Les chiffres reçus par e-mail" autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
                  </label>
                  <button type="submit" className="primary" disabled={busy}>
                    Me connecter
                  </button>
                </form>
              ) : null}
              <p className="muted small">Rien reçu ? Regardez dans les courriers indésirables.</p>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setSent(null);
                  setCode("");
                  setError(null);
                }}
              >
                Changer d'adresse ou de façon de se connecter
              </button>
            </div>
          ) : (
            <>
              {providers.length ? (
                <>
                  <ul className="providers">
                    {providers.map((p) => (
                      <li key={p}>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void attempt(async () => {
                              remember(p);
                              await auth.signInWithProvider(p, returnTo);
                            })
                          }
                        >
                          {MARKS[p]}
                          <span>Continuer avec {PROVIDER_NAMES[p]}</span>
                        </button>
                        {last === p ? <span className="signin-last">Utilisé la dernière fois</span> : null}
                      </li>
                    ))}
                  </ul>
                  <p className="signin-or">
                    <span>ou par e-mail</span>
                  </p>
                </>
              ) : null}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void attempt(async () => {
                    await auth.signInWithEmail(email.trim(), returnTo);
                    setSent({ email: email.trim() });
                  });
                }}
              >
                <label className="field">
                  <span className="field-label">Adresse e-mail</span>
                  <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                <button type="submit" className={providers.length ? undefined : "primary"} disabled={busy}>
                  {auth.config.emailCode ? "Recevoir un code" : "Recevoir un lien de connexion"}
                </button>
              </form>
            </>
          )}
          <p className="small">
            <a href="/confidentialite">Ce que WordMobile garde de vous</a>
          </p>
        </section>
      ) : (
        <p className="notice">La connexion par Supabase n'est pas encore branchée sur cet éditeur. En attendant, utilisez un jeton d'API (voir docs/17).</p>
      )}
      {server !== undefined ? <ApiToken auth={auth} server={server} /> : null}
    </div>
  );
}

function ApiToken({ auth, server }: { auth: Auth; server: string }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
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
            setError((err as Error).message);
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
      {error ? <p className="error">{error}</p> : null}
    </details>
  );
}
