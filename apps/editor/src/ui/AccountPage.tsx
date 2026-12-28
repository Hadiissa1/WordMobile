/**
 * L'espace client (`/espace`) : les projets de la personne, les applications
 * reliées à son compte, ce qui s'est passé, et ses réglages. Voir docs/58.
 * Le même serveur et la même connexion que l'éditeur ; rien n'est chargé avant.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiClient, ApiError, explain, type Activity, type Me, type Org, type Project } from "../api/client";
import { copyProject, renameProject } from "../api/projects";
import { Auth, readAuthConfig, type OAuthGrant, type SessionInfo } from "../auth/session";
import { activityLines, ago } from "../model/activity";
import { fileName } from "../model/brief";
import { CONNECTORS, sortGrants, type ConnectorId } from "../model/connectors";
import { DRAFT_KEY } from "../model/draft";
import { upgradeDesign } from "../model/motion";
import type { Design } from "../model/types";
import { AppearanceSwitch } from "./AppearanceSwitch";
import { HomeLink, UiIcon, type UiIconName } from "./Brand";
import { SignIn } from "./CloudPanel";
import { REPO_KEY } from "./GitHubSend";
import { PageThumb } from "./PagesPanel";
import "./account.css";

type Section = "projets" | "connecteurs" | "activite" | "compte";
const SECTIONS: { id: Section; label: string; icon: UiIconName }[] = [
  { id: "projets", label: "Projets", icon: "project" },
  { id: "connecteurs", label: "Connecteurs", icon: "plug" },
  { id: "activite", label: "Activité", icon: "history" },
  { id: "compte", label: "Compte", icon: "user" },
];
const sectionAt = (): Section => SECTIONS.find((s) => `#${s.id}` === window.location.hash)?.id ?? "projets";

const ROLES: Record<Org["role"], string> = { owner: "propriétaire", editor: "éditeur", viewer: "lecteur" };

/** Le design resté dans ce navigateur, et le projet en ligne auquel il est lié. */
interface LocalDraft {
  design: Design;
  projectId: string | null;
}
function readDraft(): LocalDraft | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    return d?.design?.screens?.length && typeof d.design.project === "string" ? { design: upgradeDesign(d.design), projectId: d.link?.projectId ?? null } : null;
  } catch {
    return null;
  }
}
/** Un projet supprimé ne doit plus être visé par « Enregistrer » ; le dessin, lui, reste ici. */
function unlinkDraft(): void {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, link: null }));
  } catch {
    // Brouillon illisible : l'éditeur s'en occupe.
  }
}

type Say = (text: string, failed?: boolean) => void;

export interface AccountPageProps {
  auth?: Auth;
  apiUrl?: string;
  fetchImpl?: typeof fetch;
  /** Un compte inventé, pour montrer la page sans se connecter. */
  example?: boolean;
}

export function AccountPage({ auth: authProp, apiUrl = import.meta.env.VITE_API_URL || "http://127.0.0.1:8080", fetchImpl, example = false }: AccountPageProps) {
  const auth = useMemo(() => authProp ?? new Auth(readAuthConfig()), [authProp]);
  const api = useMemo(() => new ApiClient(apiUrl, () => auth.accessToken(), fetchImpl), [apiUrl, auth, fetchImpl]);
  const [session, setSession] = useState<SessionInfo | null>(auth.session);
  const [ready, setReady] = useState(false);
  const [section, setSection] = useState(sectionAt);
  const [toast, setToast] = useState<{ text: string; failed: boolean } | null>(null);
  const say = useCallback<Say>((text, failed = false) => setToast({ text, failed }), []);

  useEffect(() => {
    document.title = "Mon espace, WordMobile";
    const off = auth.subscribe(setSession);
    auth
      .restore()
      .catch(() => undefined)
      .finally(() => setReady(true));
    return off;
  }, [auth]);
  useEffect(() => {
    const moved = () => setSection(sectionAt());
    window.addEventListener("hashchange", moved);
    return () => window.removeEventListener("hashchange", moved);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (!session) setMe(null);
  }, [session]);
  const name = me?.display_name ?? session?.label ?? "";

  return (
    <div className="space">
      <header className="space-bar">
        <HomeLink />
        <div className="space-bar-end">
          <AppearanceSwitch />
          {session ? (
            <a className="space-me" href="#compte" title="Mon compte">
              <span className="space-avatar" aria-hidden="true">
                {name.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <span className="space-me-name">{name}</span>
            </a>
          ) : null}
        </div>
      </header>
      {example ? (
        <p className="space-example">
          Ceci est un espace d'exemple, avec des projets inventés. <a href="/espace">Aller à mon espace</a>
        </p>
      ) : null}
      {session ? (
        <Space key={session.label} auth={auth} api={api} session={session} me={me} onMe={setMe} section={section} example={example} say={say} />
      ) : ready ? (
        <SignedOut auth={auth} server={apiUrl} />
      ) : (
        <main className="space-main">
          <p className="muted" role="status">
            Chargement…
          </p>
        </main>
      )}
      {toast ? (
        <div className={`toast ${toast.failed ? "error" : "ok"}`} role="status">
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}

function SignedOut({ auth, server }: { auth: Auth; server: string }) {
  const draft = useMemo(readDraft, []);
  return (
    <main className="space-out">
      <section>
        <h1>Votre espace</h1>
        <p className="space-lead">Tous vos projets, vos connecteurs et vos réglages au même endroit, sur chacun de vos appareils.</p>
        <div className="space-card">
          <SignIn auth={auth} server={server} returnTo={`${window.location.origin}/espace`} />
        </div>
        <a className="space-link" href="/espace?exemple">
          Voir un espace d'exemple, sans compte
        </a>
      </section>
      {draft ? (
        <section aria-labelledby="ici">
          <h2 id="ici">Déjà dans ce navigateur</h2>
          <ul className="space-projects">
            <DraftCard draft={draft} />
          </ul>
        </section>
      ) : null}
    </main>
  );
}

function Space({ auth, api, session, me, onMe, section, example, say }: { auth: Auth; api: ApiClient; session: SessionInfo; me: Me | null; onMe: (me: Me | null) => void; section: Section; example: boolean; say: Say }) {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [org, setOrg] = useState("");
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [slow, setSlow] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    Promise.all([api.me(), api.orgs()])
      .then(([m, o]) => {
        if (!alive) return;
        onMe(m);
        setOrgs(o);
        setOrg((was) => (o.some((x) => x.id === was) ? was : (o[0]?.id ?? "")));
        if (!o.length) setProjects([]);
      })
      .catch((e: Error) => alive && setError(e));
    return () => {
      alive = false;
    };
  }, [api, onMe, round]);

  useEffect(() => {
    if (!org) return;
    let alive = true;
    setProjects(null);
    void (async () => {
      const all: Project[] = [];
      let after: string | undefined;
      do {
        const page = await api.projects(org, after);
        all.push(...page.items);
        after = page.next ?? undefined;
      } while (after && alive);
      if (alive) setProjects(all);
    })().catch((e: Error) => alive && setError(e));
    return () => {
      alive = false;
    };
  }, [api, org, round]);

  // Le serveur gratuit s'endort : le premier appel peut attendre une minute.
  const waiting = !error && projects === null;
  useEffect(() => {
    if (!waiting) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, [waiting]);

  const role = orgs.find((o) => o.id === org)?.role;
  const body = (): ReactNode => {
    if (section === "connecteurs") return <Connectors auth={auth} session={session} address={`${api.baseUrl.replace(/\/+$/, "")}/mcp`} say={say} />;
    if (section === "compte") return <Account auth={auth} api={api} session={session} me={me} onMe={onMe} say={say} />;
    if (error)
      return (
        <div className="space-card space-problem" role="alert">
          <p>{explain(error)}</p>
          <button type="button" onClick={() => (error instanceof ApiError && error.code === "unauthorized" ? void auth.signOut() : setRound((n) => n + 1))}>
            {error instanceof ApiError && error.code === "unauthorized" ? "Me reconnecter" : "Réessayer"}
          </button>
        </div>
      );
    if (!projects)
      return (
        <p className="muted" role="status">
          {slow ? "Le serveur se réveille, cela peut prendre une minute…" : "Chargement…"}
        </p>
      );
    if (section === "activite") return <ActivityList key={org} api={api} org={org} owner={role === "owner"} projects={projects} />;
    return <Projects api={api} projects={projects} role={role} example={example} say={say} onChange={setProjects} />;
  };

  return (
    <div className="space-body">
      <nav className="space-nav" aria-label="Mon espace">
        {SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} aria-current={section === s.id ? "page" : undefined}>
            <UiIcon name={s.icon} />
            {s.label}
          </a>
        ))}
      </nav>
      <main className="space-main">
        <div className="space-head">
          <h1>{section === "projets" ? "Mes projets" : SECTIONS.find((s) => s.id === section)!.label}</h1>
          {orgs.length > 1 && (section === "projets" || section === "activite") ? (
            <label className="space-org">
              <span>Équipe</span>
              <select value={org} onChange={(e) => setOrg(e.target.value)}>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({ROLES[o.role]})
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        {body()}
      </main>
    </div>
  );
}

/* ---------- Projets ---------- */

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const screensOf = (d: Design) => `${d.screens.length} écran${d.screens.length > 1 ? "s" : ""}`;

function Projects({ api, projects, role, example, say, onChange }: { api: ApiClient; projects: Project[]; role: Org["role"] | undefined; example: boolean; say: Say; onChange: (projects: Project[]) => void }) {
  const [search, setSearch] = useState("");
  const [asked, setAsked] = useState<{ do: "rename" | "delete"; project: Project } | null>(null);
  const [copying, setCopying] = useState<string | null>(null);
  const [draft, setDraft] = useState(() => (example ? null : readDraft()));
  const latest = useRef(projects);
  latest.current = projects;
  const wanted = plain(search.trim());
  const shown = projects.filter((p) => plain(p.name).includes(wanted)).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const local = draft && !projects.some((p) => p.id === draft.projectId) && plain(draft.design.project).includes(wanted) ? draft : null;

  const copy = async (p: Project) => {
    setCopying(p.id);
    try {
      const made = await copyProject(api, p);
      onChange([made, ...latest.current]);
      say(`« ${made.name} » est prêt.`);
    } catch (e) {
      say(`La copie n'a pas été faite. ${explain(e)}`, true);
    } finally {
      setCopying(null);
    }
  };
  const download = async (p: Project) => {
    try {
      const stored = await api.getDesign(p.id);
      if (!stored) return say("Ce projet n'a pas encore d'écran à télécharger.", true);
      const url = URL.createObjectURL(new Blob([JSON.stringify(stored.document, null, 2) + "\n"], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName(stored.document);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      say(explain(e), true);
    }
  };

  return (
    <>
      {projects.length > 3 ? (
        <label className="space-search">
          <UiIcon name="search" size={18} />
          <span className="sr-only">Chercher un projet</span>
          <input type="search" placeholder="Chercher un projet" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      ) : null}
      <ul className="space-projects">
        {role !== "viewer" && !wanted ? (
          <li className="space-new">
            <a href="/langage">
              <span aria-hidden="true">
                <UiIcon name="plus" size={26} />
              </span>
              <strong>Nouvelle application</strong>
              <small>Un modèle ou une page blanche</small>
            </a>
          </li>
        ) : null}
        {local ? <DraftCard draft={local} /> : null}
        {shown.map((p) => (
          <ProjectCard
            key={p.id}
            api={api}
            project={p}
            busy={copying === p.id}
            onOpen={example ? () => say("C'est un projet d'exemple : connectez-vous pour ouvrir les vôtres.") : undefined}
            actions={[
              ...(role !== "viewer" ? [{ label: "Renommer", run: () => setAsked({ do: "rename" as const, project: p }) }] : []),
              ...(role !== "viewer" ? [{ label: "Faire une copie", run: () => void copy(p) }] : []),
              { label: "Télécharger le fichier", run: () => void download(p) },
              ...(role === "owner" ? [{ label: "Supprimer", danger: true, run: () => setAsked({ do: "delete" as const, project: p }) }] : []),
            ]}
          />
        ))}
      </ul>
      {!shown.length && !local && wanted ? <p className="muted">Aucun projet ne s'appelle ainsi.</p> : null}
      {asked?.do === "rename" ? (
        <Rename
          name={asked.project.name}
          onClose={() => setAsked(null)}
          onSave={async (name) => {
            const renamed = await renameProject(api, asked.project, name);
            onChange(latest.current.map((p) => (p.id === renamed.id ? renamed : p)));
            setAsked(null);
            say(`Le projet s'appelle maintenant « ${name} ».`);
          }}
        />
      ) : null}
      {asked?.do === "delete" ? (
        <Ask
          title={`Supprimer « ${asked.project.name} » ?`}
          confirm="Supprimer le projet"
          onClose={() => setAsked(null)}
          run={async () => {
            const { id, name } = asked.project;
            await api.deleteProject(id);
            if (draft?.projectId === id) {
              unlinkDraft();
              setDraft({ ...draft, projectId: null });
            }
            onChange(latest.current.filter((p) => p.id !== id));
            setAsked(null);
            say(`« ${name} » est supprimé.`);
          }}
        >
          <p>Ses écrans, ses photos et son historique seront effacés pour toute l'équipe. On ne pourra pas revenir en arrière.</p>
          <p>
            <button type="button" className="link" onClick={() => void download(asked.project)}>
              Télécharger le fichier d'abord
            </button>
          </p>
        </Ask>
      ) : null}
    </>
  );
}

function Cover({ design }: { design: Design | null | undefined }) {
  return (
    <span className="space-cover">
      {design ? design.screens.slice(0, 2).map((s) => <PageThumb key={s.id} screen={s} tokens={design.tokens} theme="light" width={112} height={176} />) : design === null ? <span className="space-empty">Pas encore d'écran</span> : null}
    </span>
  );
}

function DraftCard({ draft }: { draft: LocalDraft }) {
  return (
    <li className="space-project">
      <a href="/">
        <Cover design={draft.design} />
        <strong>{draft.design.project}</strong>
      </a>
      <p>
        <span className="pill">Dans ce navigateur</span> {screensOf(draft.design)}
      </p>
    </li>
  );
}

interface MenuAction {
  label: string;
  danger?: boolean;
  run: () => void;
}

function ProjectCard({ api, project, busy, onOpen, actions }: { api: ApiClient; project: Project; busy: boolean; /** À la place de l'ouverture dans le studio. */ onOpen?: () => void; actions: MenuAction[] }) {
  const card = useRef<HTMLLIElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  /** `undefined` : pas encore lu ; `null` : pas d'écran. */
  const [design, setDesign] = useState<Design | null | undefined>();
  useEffect(() => {
    if (near || !card.current) return;
    const seen = new IntersectionObserver((all) => all.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "200px" });
    seen.observe(card.current);
    return () => seen.disconnect();
  }, [near]);
  useEffect(() => {
    if (!near) return;
    if (project.design_revision === null) return setDesign(null);
    let alive = true;
    // Sans image, la carte garde son nom et ses actions.
    api.getDesign(project.id).then((d) => alive && setDesign(d ? upgradeDesign(d.document) : null), () => undefined);
    return () => {
      alive = false;
    };
  }, [api, near, project.id, project.design_revision]);

  return (
    <li className="space-project" ref={card} aria-busy={busy}>
      <a
        href={`/?projet=${encodeURIComponent(project.id)}`}
        onClick={(e) => {
          if (!onOpen) return;
          e.preventDefault();
          onOpen();
        }}
      >
        <Cover design={design} />
        <strong>{project.name}</strong>
      </a>
      <p>{busy ? "Copie en cours…" : [design ? screensOf(design) : null, `modifié ${ago(project.updated_at)}`].filter(Boolean).join(" · ")}</p>
      <Menu label={`Actions pour ${project.name}`} actions={actions} disabled={busy} />
    </li>
  );
}

function Menu({ label, actions, disabled }: { label: string; actions: MenuAction[]; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      className="space-menu"
      ref={box}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={button} type="button" className="quiet square" aria-label={label} aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
        <UiIcon name="more" />
      </button>
      {open ? (
        <ul>
          {actions.map((a) => (
            <li key={a.label}>
              <button
                type="button"
                className={a.danger ? "danger" : undefined}
                onClick={() => {
                  setOpen(false);
                  a.run();
                }}
              >
                {a.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/* ---------- Fenêtres ---------- */

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    (box.current?.querySelector<HTMLElement>("[data-first]") ?? box.current)?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab") return;
      // Le clavier reste dans la fenêtre.
      const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input, a[href]") ?? [])];
      const end = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement !== end && document.activeElement !== box.current) return;
      e.preventDefault();
      (e.shiftKey ? all.at(-1) : all[0])?.focus();
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="dialog-backdrop" role="presentation" onClick={onClose}>
      <div className="dialog space-dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Une question avant un geste qu'on ne défait pas. */
function Ask({ title, confirm, run, onClose, children }: { title: string; confirm: string; run: () => Promise<void>; onClose: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title={title} onClose={() => !busy && onClose()}>
      {children}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="space-actions">
        <button type="button" data-first onClick={onClose} disabled={busy}>
          Annuler
        </button>
        <button
          type="button"
          className="space-danger"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            run().catch((e: unknown) => {
              setError(e instanceof ApiError ? explain(e) : (e as Error).message);
              setBusy(false);
            });
          }}
        >
          {confirm}
        </button>
      </div>
    </Dialog>
  );
}

function Rename({ name, onSave, onClose }: { name: string; onSave: (name: string) => Promise<void>; onClose: () => void }) {
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title="Renommer le projet" onClose={() => !busy && onClose()}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const next = value.trim();
          if (!next || next === name) return onClose();
          setBusy(true);
          setError(null);
          onSave(next).catch((err: unknown) => {
            setError(explain(err));
            setBusy(false);
          });
        }}
      >
        <label className="field">
          <span className="field-label">Nom du projet</span>
          <input data-first type="text" required value={value} maxLength={200} onFocus={(e) => e.target.select()} onChange={(e) => setValue(e.target.value)} />
        </label>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="space-actions">
          <button type="button" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className="primary" disabled={busy || !value.trim()}>
            Renommer
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/* ---------- Connecteurs ---------- */

const since = (at: string) => new Date(at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function Copy({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState("");
  return (
    <span className="space-copy">
      <code>{text}</code>
      <button type="button" onClick={() => void (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error())).then(() => setSaid("Copié."), () => setSaid("Sélectionnez le texte pour le copier."))}>
        {label}
      </button>
      <span className="muted small" role="status">
        {said}
      </span>
    </span>
  );
}

function Steps({ id, address }: { id: ConnectorId; address: string }) {
  if (id === "claude-code")
    return (
      <ol>
        <li>
          Dans le terminal, à la racine de votre projet : <Copy text={`claude mcp add --transport http wordmobile ${address}`} label="Copier la commande" />
        </li>
        <li>Ouvrez Claude Code, écrivez « /mcp » et choisissez « wordmobile ».</li>
        <li>Acceptez l'accès sur la page WordMobile qui s'ouvre.</li>
      </ol>
    );
  const claude = id === "claude";
  return (
    <ol>
      <li>
        Ouvrez{" "}
        <a href={claude ? "https://claude.ai/customize/connectors" : "https://chatgpt.com/plugins"} target="_blank" rel="noreferrer">
          {claude ? "les connecteurs de Claude" : "les plugins de ChatGPT"}
        </a>{" "}
        {claude ? "et ajoutez un connecteur personnalisé." : "sur un ordinateur, puis ajoutez un serveur MCP personnalisé."}
      </li>
      <li>
        Donnez-lui cette adresse : <Copy text={address} label="Copier l'adresse" />
      </li>
      <li>Acceptez l'accès sur la page WordMobile qui s'ouvre.</li>
    </ol>
  );
}

function lastRepo(): string {
  try {
    return localStorage.getItem(REPO_KEY) ?? "";
  } catch {
    return "";
  }
}

function Connectors({ auth, session, address, say }: { auth: Auth; session: SessionInfo; address: string; say: Say }) {
  const [grants, setGrants] = useState<OAuthGrant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<ConnectorId | null>(null);
  const [leaving, setLeaving] = useState<OAuthGrant | null>(null);
  const [repo, setRepo] = useState(lastRepo);
  const known = session.kind === "supabase";
  const load = useCallback(() => {
    if (!known) return;
    auth.oauthGrants().then(
      (g) => {
        setGrants(g);
        setError(null);
      },
      () => setError("La liste des accès n'a pas pu être lue."),
    );
  }, [auth, known]);
  useEffect(() => {
    load();
    // On relie dans un autre onglet : au retour, l'état est à jour.
    const back = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);
  const sorted = sortGrants(grants ?? []);

  const access = (g: OAuthGrant) => (
    <p key={g.clientId} className="space-access">
      <span>Accès donné le {since(g.grantedAt)}</span>
      <button type="button" className="quiet danger" aria-label={`Retirer l'accès de ${g.name || "cette application"}`} onClick={() => setLeaving(g)}>
        Retirer l'accès
      </button>
    </p>
  );

  return (
    <>
      <p className="space-lead">Reliez les outils que vous utilisez déjà. Votre abonnement suffit, il n'y a rien à payer en plus.</p>
      {error ? (
        <p className="error" role="alert">
          {error}{" "}
          <button type="button" className="link" onClick={load}>
            Réessayer
          </button>
        </p>
      ) : null}
      {known ? null : <p className="notice">Avec un jeton d'API, la liste des accès n'est pas visible. Connectez-vous avec votre compte pour la gérer.</p>}
      <ul className="space-connectors">
        {CONNECTORS.map((c) => {
          const mine = sorted.known[c.id];
          return (
            <li key={c.id} className="space-card">
              <div className="space-connector">
                <span className={`space-tile ${c.id}`} aria-hidden="true">
                  <UiIcon name={c.id === "claude-code" ? "code" : c.id === "chatgpt" ? "note" : "spark"} size={24} />
                </span>
                <div>
                  <h2>{c.name}</h2>
                  <p>{c.about}</p>
                </div>
                {mine.length ? (
                  <span className="space-state on">Relié</span>
                ) : (
                  <button type="button" className={open === c.id ? undefined : "primary"} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                    {open === c.id ? "Fermer" : "Relier"}
                    <span className="sr-only"> {c.name}</span>
                  </button>
                )}
              </div>
              {mine.map(access)}
              {open === c.id && !mine.length ? <Steps id={c.id} address={address} /> : null}
            </li>
          );
        })}
        {sorted.others.map((g) => (
          <li key={g.clientId} className="space-card">
            <div className="space-connector">
              <span className="space-tile" aria-hidden="true">
                <UiIcon name="plug" size={24} />
              </span>
              <div>
                <h2>{g.name || "Application sans nom"}</h2>
                <p>Une autre application à qui vous avez donné accès.</p>
              </div>
              <span className="space-state on">Relié</span>
            </div>
            {access(g)}
          </li>
        ))}
        <li className="space-card">
          <div className="space-connector">
            <span className="space-tile github" aria-hidden="true">
              <UiIcon name="flow" size={24} />
            </span>
            <div>
              <h2>GitHub</h2>
              <p>Reçoit le code de votre application. L'envoi se fait dans le projet, bouton « Exporter ».</p>
            </div>
            <span className="space-state">À la demande</span>
          </div>
          <p className="space-access">
            <span>{repo ? `Dernier dépôt utilisé ici : ${repo}` : "WordMobile ne garde aucun accès à votre compte GitHub."}</span>
            {repo ? (
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  localStorage.removeItem(REPO_KEY);
                  setRepo("");
                }}
              >
                Oublier ce dépôt
              </button>
            ) : null}
          </p>
        </li>
      </ul>
      <p className="muted">La base de données et l'hébergement se choisissent dans chaque projet, bouton « Exporter » puis « Mettre en ligne ».</p>
      {leaving ? (
        <Ask
          title={`Retirer l'accès de ${leaving.name || "cette application"} ?`}
          confirm="Retirer l'accès"
          onClose={() => setLeaving(null)}
          run={async () => {
            await auth.oauthRevoke(leaving.clientId);
            setGrants((all) => all?.filter((g) => g.clientId !== leaving.clientId) ?? null);
            setLeaving(null);
            say("L'accès est retiré.");
          }}
        >
          <p>Elle ne pourra plus lire ni modifier vos projets. Vos écrans restent comme ils sont, et vous pourrez la relier à nouveau.</p>
        </Ask>
      ) : null}
    </>
  );
}

/* ---------- Activité ---------- */

function ActivityList({ api, org, owner, projects }: { api: ApiClient; org: string; owner: boolean; projects: Project[] }) {
  const [entries, setEntries] = useState<Activity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([owner ? api.orgActivity(org, 100) : [], api.myActivity(20)]).then(
      ([team, mine]) => alive && setEntries([...team, ...mine]),
      (e: unknown) => alive && setError(explain(e)),
    );
    return () => {
      alive = false;
    };
  }, [api, org, owner]);
  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  if (!entries)
    return (
      <p className="muted" role="status">
        Chargement…
      </p>
    );
  const lines = activityLines(entries, new Map(projects.map((p) => [p.id, p.name]))).slice(0, 40);
  return (
    <>
      <p className="space-lead">{owner ? "Ce qui a changé dans vos projets, fait par vous ou par une application reliée." : "Vos propres actions. Le journal de l'équipe est réservé à ses propriétaires."}</p>
      {lines.length ? (
        <ul className="space-activity">
          {lines.map((l) => (
            <li key={l.id}>
              <span>
                {l.text}
                {l.times > 1 ? <span className="muted"> ({l.times} fois)</span> : null}
              </span>
              <time dateTime={l.at} title={new Date(l.at).toLocaleString("fr-FR")}>
                {ago(l.at)}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Rien pour l'instant.</p>
      )}
    </>
  );
}

/* ---------- Compte ---------- */

function Account({ auth, api, session, me, onMe, say }: { auth: Auth; api: ApiClient; session: SessionInfo; me: Me | null; onMe: (me: Me) => void; say: Say }) {
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [everywhere, setEverywhere] = useState(false);
  const value = name ?? me?.display_name ?? "";
  return (
    <div className="space-account">
      <section className="space-card">
        <h2>Vous</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              onMe(await api.rename(value.trim()));
              setName(null);
              say("Votre nom est enregistré.");
            } catch (err) {
              say(explain(err), true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            <span className="field-label">Nom affiché</span>
            <input type="text" autoComplete="name" value={value} maxLength={100} disabled={!me} onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="submit" className="primary" disabled={busy || !me || !value.trim() || value.trim() === me.display_name}>
            Enregistrer
          </button>
        </form>
        <dl>
          <dt>Adresse e-mail</dt>
          <dd>{me?.email ?? (session.kind === "supabase" ? session.label : "Non connue avec un jeton d'API")}</dd>
        </dl>
      </section>
      <section className="space-card space-row">
        <div>
          <h2>Apparence</h2>
          <p>Le soleil pour le jour, la lune pour la nuit. Vos écrans dessinés ne changent pas.</p>
        </div>
        <AppearanceSwitch />
      </section>
      <section className="space-card space-row">
        <div>
          <h2>Cet appareil</h2>
          <p>Vos projets en ligne restent dans votre compte.</p>
        </div>
        <button type="button" onClick={() => void auth.signOut()}>
          Se déconnecter
        </button>
      </section>
      {session.kind === "supabase" ? (
        <section className="space-card space-row">
          <div>
            <h2>Tous les appareils</h2>
            <p>Utile si vous avez perdu un téléphone ou prêté un ordinateur.</p>
          </div>
          <button type="button" className="danger" onClick={() => setEverywhere(true)}>
            Tout déconnecter
          </button>
        </section>
      ) : null}
      {everywhere ? (
        <Ask
          title="Déconnecter tous les appareils ?"
          confirm="Tout déconnecter"
          onClose={() => setEverywhere(false)}
          run={async () => {
            await api.logoutAll();
            await auth.signOut();
          }}
        >
          <p>Il faudra vous reconnecter partout, ici aussi.</p>
        </Ask>
      ) : null}
    </div>
  );
}
