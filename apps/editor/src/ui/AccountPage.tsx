/**
 * L'espace client (`/espace`) : les projets de la personne, les applications
 * reliées à son compte, ce qui s'est passé, et ses réglages. Voir docs/58.
 * Le même serveur et la même connexion que l'éditeur ; rien n'est chargé avant.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiClient, ApiError, explain, type Activity, type InvitationLook, type Me, type Org, type Project } from "../api/client";
import { copyProject, renameProject } from "../api/projects";
import { Auth, readAuthConfig, type OAuthGrant, type SessionInfo } from "../auth/session";
import { activityLines, ago } from "../model/activity";
import { fileName } from "../model/brief";
import { CONNECTORS, sortGrants, type ConnectorId } from "../model/connectors";
import { DRAFT_KEY } from "../model/draft";
import { forgetInvitation, takeInvitation } from "../model/invitation";
import { upgradeDesign } from "../model/motion";
import type { Design } from "../model/types";
import { Explain } from "./Explain";
import { AppearanceSwitch } from "./AppearanceSwitch";
import { HomeLink, UiIcon, type UiIconName } from "./Brand";
import { SignIn } from "./SignIn";
import { REPO_KEY } from "./GitHubSend";
import { HowTo } from "./HowTo";
import { LINK_PAGE, useGitHubLink } from "./useGitHubLink";
import { PageThumb } from "./PagesPanel";
import { Ask, Copy, Rename } from "./SpaceDialogs";
import { homeOf, InvitationCard, isPrivate, RIGHTS, ShareDialog, TeamPage } from "./TeamPage";
import "./account.css";

type Section = "projets" | "equipe" | "connecteurs" | "activite" | "compte";
const SECTIONS: { id: Section; label: string; icon: UiIconName }[] = [
  { id: "projets", label: "Projets", icon: "project" },
  { id: "equipe", label: "Équipe", icon: "team" },
  { id: "connecteurs", label: "Connecteurs", icon: "plug" },
  { id: "activite", label: "Activité", icon: "history" },
  { id: "compte", label: "Compte", icon: "user" },
];
const sectionAt = (): Section => SECTIONS.find((s) => `#${s.id}` === window.location.hash)?.id ?? "projets";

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
  const [invitation, setInvitation] = useState(() => takeInvitation(example));
  const endInvitation = useCallback(() => {
    if (!example) forgetInvitation();
    setInvitation(null);
  }, [example]);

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
    const moved = () => {
      // Un lien d'invitation ouvert dans le même onglet ne change que la fin de l'adresse.
      if (window.location.hash.startsWith("#invitation=")) setInvitation(takeInvitation(example));
      setSection(sectionAt());
    };
    window.addEventListener("hashchange", moved);
    return () => window.removeEventListener("hashchange", moved);
  }, [example]);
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
        <Space key={session.label} auth={auth} api={api} session={session} me={me} onMe={setMe} section={section} example={example} say={say} invitation={invitation} onInvitationEnd={endInvitation} />
      ) : ready ? (
        <SignedOut auth={auth} server={apiUrl} invited={!!invitation} />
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

function SignedOut({ auth, server, invited }: { auth: Auth; server: string; invited: boolean }) {
  const draft = useMemo(readDraft, []);
  return (
    <main className="space-out">
      <section>
        <h1>{invited ? "Une invitation vous attend" : "Votre espace"}</h1>
        <p className="space-lead">{invited ? "Connectez-vous pour voir qui vous invite et sur quel projet. Rien n'est accepté avant votre accord." : "Tous vos projets, vos connecteurs et vos réglages au même endroit, sur chacun de vos appareils."}</p>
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

/** Les projets de toutes ses équipes : ceux qu'on partage sont à côté des siens. */
async function readProjects(api: ApiClient, orgs: readonly Org[]): Promise<Project[]> {
  const lists = await Promise.all(
    orgs.map(async (o) => {
      const all: Project[] = [];
      let after: string | undefined;
      do {
        const page = await api.projects(o.id, after);
        all.push(...page.items);
        after = page.next ?? undefined;
      } while (after);
      return all;
    }),
  );
  return lists.flat();
}

interface SpaceProps {
  auth: Auth;
  api: ApiClient;
  session: SessionInfo;
  me: Me | null;
  onMe: (me: Me | null) => void;
  section: Section;
  example: boolean;
  say: Say;
  invitation: string | null;
  onInvitationEnd: () => void;
}

function Space({ auth, api, session, me, onMe, section, example, say, invitation, onInvitationEnd }: SpaceProps) {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [slow, setSlow] = useState(false);
  const [round, setRound] = useState(0);
  const [sharing, setSharing] = useState<{ project?: Project; org?: Org } | null>(null);

  useEffect(() => {
    let alive = true;
    setError(null);
    Promise.all([api.me(), api.orgs().then(async (o) => [o, await readProjects(api, o)] as const)])
      .then(([m, [o, p]]) => {
        if (!alive) return;
        onMe(m);
        setOrgs(o);
        setProjects(p);
      })
      .catch((e: Error) => alive && setError(e));
    return () => {
      alive = false;
    };
  }, [api, onMe, round]);

  /** Relit les équipes et les projets, sans vider la page. Après un geste réussi : une panne ne dit pas qu'il a échoué. */
  const refresh = useCallback(async () => {
    try {
      const o = await api.orgs();
      const p = await readProjects(api, o);
      setOrgs(o);
      setProjects(p);
    } catch (e) {
      setError(e as Error);
    }
  }, [api]);

  const joined = async (look: InvitationLook) => {
    onInvitationEnd();
    await refresh();
    window.location.hash = "#projets";
    say(look.projects.length === 1 ? `« ${look.projects[0]} » est maintenant dans vos projets.` : `Vous êtes dans l'équipe « ${look.team} ».`);
  };

  // Le serveur gratuit s'endort : le premier appel peut attendre une minute.
  const waiting = !error && projects === null;
  useEffect(() => {
    if (!waiting) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, [waiting]);

  const body = (): ReactNode => {
    if (section === "connecteurs") return <Connectors auth={auth} api={api} session={session} address={`${api.baseUrl.replace(/\/+$/, "")}/mcp`} say={say} />;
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
    if (section === "activite") return <ActivityPage api={api} orgs={orgs} projects={projects} />;
    if (section === "equipe") return <TeamPage api={api} me={me} orgs={orgs} projects={projects} onChange={refresh} onShare={(org) => setSharing({ org })} say={say} />;
    return <Projects api={api} projects={projects} orgs={orgs} example={example} say={say} onChange={setProjects} onRefresh={refresh} onShare={(project) => setSharing({ project })} />;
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
        {invitation ? <InvitationCard api={api} token={invitation} onJoined={joined} onClose={onInvitationEnd} onSignOut={() => void auth.signOut()} /> : null}
        <div className="space-head">
          <h1>{section === "projets" ? "Mes projets" : SECTIONS.find((s) => s.id === section)!.label}</h1>
          {section === "projets" ? <Explain id="espace" /> : section === "equipe" ? <Explain id="equipe" /> : null}
        </div>
        {body()}
      </main>
      {sharing && projects ? <ShareDialog api={api} example={example} orgs={orgs} projects={projects} {...sharing} onMoved={refresh} onInvited={() => void refresh()} onClose={() => setSharing(null)} /> : null}
    </div>
  );
}

/* ---------- Projets ---------- */

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const screensOf = (d: Design) => `${d.screens.length} écran${d.screens.length > 1 ? "s" : ""}`;

function Projects({ api, projects, orgs, example, say, onChange, onRefresh, onShare }: { api: ApiClient; projects: Project[]; orgs: Org[]; example: boolean; say: Say; onChange: (projects: Project[]) => void; onRefresh: () => Promise<void>; onShare: (project: Project) => void }) {
  const home = homeOf(orgs);
  const orgOf = (p: Project) => orgs.find((o) => o.id === p.org_id);
  const [search, setSearch] = useState("");
  const [asked, setAsked] = useState<{ do: "rename" | "delete" | "unshare"; project: Project } | null>(null);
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
      const made = await copyProject(api, p, home?.id);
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
        {!wanted ? (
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
        {shown.map((p) => {
          const org = orgOf(p);
          const role = org?.role;
          const shared = !isPrivate(org, orgs);
          return (
            <ProjectCard
              key={p.id}
              api={api}
              project={p}
              busy={copying === p.id}
              tag={role === "viewer" ? RIGHTS.viewer.name : shared ? "Partagé" : undefined}
              onOpen={example ? () => say("C'est un projet d'exemple : connectez-vous pour ouvrir les vôtres.") : undefined}
              actions={[
                ...(role === "owner" ? [{ label: shared ? "Inviter quelqu'un" : "Partager", run: () => onShare(p) }] : []),
                ...(role !== "viewer" ? [{ label: "Renommer", run: () => setAsked({ do: "rename" as const, project: p }) }] : []),
                ...(role !== "viewer" ? [{ label: "Faire une copie", run: () => void copy(p) }] : []),
                { label: "Télécharger le fichier", run: () => void download(p) },
                ...(role === "owner" && shared && home && home.id !== p.org_id ? [{ label: "Arrêter de partager", run: () => setAsked({ do: "unshare" as const, project: p }) }] : []),
                ...(role === "owner" ? [{ label: "Supprimer", danger: true, run: () => setAsked({ do: "delete" as const, project: p }) }] : []),
              ]}
            />
          );
        })}
      </ul>
      {!shown.length && !local && wanted ? <p className="muted">Aucun projet ne s'appelle ainsi.</p> : null}
      {asked?.do === "rename" ? (
        <Rename
          what="le projet"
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
      {asked?.do === "unshare" && home ? (
        <Ask
          title={`Arrêter de partager « ${asked.project.name} » ?`}
          confirm="Arrêter de partager"
          onClose={() => setAsked(null)}
          run={async () => {
            await api.moveProject(asked.project.id, home.id);
            setAsked(null);
            say(`« ${asked.project.name} » n'est plus partagé.`);
            await onRefresh();
          }}
        >
          <p>Les autres personnes n'y auront plus accès, tout de suite. Le projet et leurs changements restent chez vous.</p>
        </Ask>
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

function ProjectCard({ api, project, busy, tag, onOpen, actions }: { api: ApiClient; project: Project; busy: boolean; /** « Partagé », ou les droits qu'on y a. */ tag?: string; /** À la place de l'ouverture dans le studio. */ onOpen?: () => void; actions: MenuAction[] }) {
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
      <p>
        {tag && !busy ? <span className="pill">{tag}</span> : null}
        {busy ? "Copie en cours…" : [design ? screensOf(design) : null, `modifié ${ago(project.updated_at)}`].filter(Boolean).join(" · ")}
      </p>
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

/* ---------- Connecteurs ---------- */

const since = (at: string) => new Date(at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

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

function Connectors({ auth, api, session, address, say }: { auth: Auth; api: ApiClient; session: SessionInfo; address: string; say: Say }) {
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
  const github = useGitHubLink(api, known);
  const [unlinking, setUnlinking] = useState(false);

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
      <HowTo video="claude" title="Voir comment faire avec Claude" time="1:14" />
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
            {github?.login ? (
              <span className="space-state on">Relié</span>
            ) : github ? (
              <a className="button primary" href={LINK_PAGE} target="_blank" rel="noreferrer">
                Relier<span className="sr-only"> GitHub</span>
              </a>
            ) : (
              <span className="space-state">À la demande</span>
            )}
          </div>
          {github ? <HowTo video="github" title="Voir comment faire avec GitHub" time="1:00" /> : null}
          {github?.login ? (
            <p className="space-access">
              <span>
                Compte {github.login}, relié le {since(github.linkedAt!)}.{" "}
                <a href={github.chooseUrl} target="_blank" rel="noreferrer">
                  Choisir les dépôts
                </a>
              </span>
              <button type="button" className="quiet danger" aria-label="Retirer l'accès à GitHub" onClick={() => setUnlinking(true)}>
                Retirer l'accès
              </button>
            </p>
          ) : null}
          {github?.login && !repo ? null : <p className="space-access">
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
          </p>}
        </li>
      </ul>
      <p className="muted">La base de données et l'hébergement se choisissent dans chaque projet, bouton « Exporter » puis « Mettre en ligne ».</p>
      {unlinking && github ? (
        <Ask
          title="Retirer l'accès à GitHub ?"
          confirm="Retirer l'accès"
          onClose={() => setUnlinking(false)}
          run={async () => {
            const { revoked } = await github.unlink();
            setUnlinking(false);
            if (revoked) say("GitHub n'est plus relié.");
            else say("WordMobile a oublié le lien, mais GitHub n'a pas répondu. Retirez aussi WordMobile dans GitHub : Settings, Applications.", true);
          }}
        >
          <p>WordMobile ne pourra plus envoyer votre code. Vos dépôts et le code déjà envoyé restent comme ils sont.</p>
        </Ask>
      ) : null}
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

function ActivityPage({ api, orgs, projects }: { api: ApiClient; orgs: Org[]; projects: Project[] }) {
  const [picked, setPicked] = useState("");
  const org = orgs.find((o) => o.id === picked) ?? orgs[0];
  return (
    <>
      {orgs.length > 1 ? (
        <label className="space-org">
          <span>Équipe</span>
          <select value={org?.id} onChange={(e) => setPicked(e.target.value)}>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {isPrivate(o, orgs) ? "Mes projets privés" : o.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {org ? <ActivityList key={org.id} api={api} org={org} projects={projects} /> : <p className="muted">Rien pour l'instant.</p>}
    </>
  );
}

function ActivityList({ api, org, projects }: { api: ApiClient; org: Org; projects: Project[] }) {
  const owner = org.role === "owner";
  const [entries, setEntries] = useState<Activity[] | null>(null);
  const [people, setPeople] = useState<ReadonlyMap<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    // Seul, il est inutile de dire qui.
    const names = owner && (org.members ?? 1) > 1 ? api.members(org.id) : [];
    Promise.all([owner ? api.orgActivity(org.id, 100) : [], api.myActivity(20), names]).then(
      ([team, mine, all]) => {
        if (!alive) return;
        setPeople(new Map(all.map((m) => [m.user_id, m.display_name])));
        setEntries([...team, ...mine]);
      },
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
  const lines = activityLines(entries, new Map(projects.map((p) => [p.id, p.name])), people).slice(0, 40);
  return (
    <>
      <p className="space-lead">{owner ? "Ce qui a changé dans ces projets, fait par une personne ou par une application reliée." : "Vos propres actions. Le journal de l'équipe est réservé à ses propriétaires."}</p>
      {lines.length ? (
        <ul className="space-activity">
          {lines.map((l) => (
            <li key={l.id}>
              <span>
                {l.who ? <strong>{l.who} : </strong> : null}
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
