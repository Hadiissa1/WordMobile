/**
 * Envoie le projet dans un dépôt GitHub, sans serveur ni service payant : le
 * navigateur parle directement à l'API de GitHub, avec un jeton limité au
 * dépôt que la personne choisit (donné par le lien permanent, ou collé).
 *
 * Rien n'arrive sur la branche principale sans la personne : le code va sur une
 * branche à part, avec une pull request à accepter. Tant qu'elle est ouverte,
 * les envois suivants s'y ajoutent. Comme pour un dossier relié, un fichier
 * changé ailleurs n'est ni remplacé ni supprimé (`folder.ts`).
 */
import { fileBytes, type GeneratedProject } from "./common";
import { FolderError, MANIFEST, pathParts, readManifest, syncFiles, type Disk } from "./folder";

const API = "https://api.github.com";
/** Page de GitHub qui crée le jeton, déjà remplie. */
export const TOKEN_PAGE = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: "WordMobile", description: "WordMobile envoie le code de mon application", expires_in: "30", contents: "write", pull_requests: "write" })}`;
/** Ce qu'un dépôt neuf peut contenir sans être un projet. */
const FRESH = new Set(["README.md", "LICENSE", ".gitignore", ".gitattributes"]);

/** Refus que la personne peut comprendre et corriger. */
export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

export interface Sent {
  /** La pull request ; `null` si le dépôt a déjà ce code. */
  url: string | null;
  /** Vrai si elle vient d'être ouverte. */
  opened: boolean;
  changed: number;
  /** Fichiers changés ailleurs, laissés tels quels. */
  kept: string[];
}

/** `moi/mon-app`, ou l'adresse du dépôt collée depuis le navigateur. */
export function parseRepo(text: string): string | null {
  const m = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(text.trim());
  return m && !/^\.{1,2}$/.test(m[2]) ? `${m[1]}/${m[2]}` : null;
}

function explain(status: number, limited: boolean): string {
  if (status === 401) return "GitHub refuse ce jeton : il est faux ou expiré. Créez-en un autre.";
  if (limited || status === 429) return "GitHub demande d'attendre un peu. Réessayez dans quelques minutes.";
  if (status === 403) return "Ce jeton n'a pas le droit d'écrire ici. Il lui faut « Contents » et « Pull requests » en écriture sur ce dépôt.";
  if (status === 404) return "Dépôt introuvable. Vérifiez son nom, et que le jeton a été créé pour ce dépôt.";
  return `GitHub a refusé l'envoi (erreur ${status}).`;
}

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

function caller(root: string, token: string): Call {
  return async <T>(method: string, path: string, body?: unknown) => {
    let res: Response;
    try {
      res = await fetch(`${API}${root}${path}`, {
        method,
        cache: "no-store",
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new GitHubError("GitHub ne répond pas. Vérifiez votre connexion et réessayez.");
    }
    if (!res.ok) throw new GitHubError(explain(res.status, res.headers.get("x-ratelimit-remaining") === "0" || res.headers.has("retry-after")), res.status);
    return (await res.json()) as T;
  };
}

export interface Repo {
  name: string;
  private: boolean;
}

/** Les dépôts que la personne a choisis pour WordMobile, et où elle peut écrire. */
export async function listRepos(token: string): Promise<Repo[]> {
  const call = caller("/user/installations", token);
  const pages = async <T>(path: string, read: (page: Record<string, unknown>) => T[]): Promise<T[]> => {
    const all: T[] = [];
    // Mille dépôts suffisent pour une liste à l'écran.
    for (let n = 1; n <= 10; n++) {
      const page = read(await call("GET", `${path}?per_page=100&page=${n}`));
      all.push(...page);
      if (page.length < 100) break;
    }
    return all;
  };
  type Raw = { full_name: string; private: boolean; archived: boolean; permissions?: { push?: boolean } };
  const places = await pages("", (p) => p.installations as { id: number; suspended_at: string | null }[]);
  const lists = await Promise.all(places.filter((i) => !i.suspended_at).map((i) => pages(`/${i.id}/repositories`, (p) => p.repositories as Raw[])));
  return lists
    .flat()
    .filter((r) => !r.archived && r.permissions?.push !== false)
    .map((r) => ({ name: r.full_name, private: r.private }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const bytes = (text: string) => new TextEncoder().encode(text);
const base64 = (data: Uint8Array) => btoa(Array.from(data, (b) => String.fromCharCode(b)).join(""));

/** Empreinte que git donne à un fichier : dit s'il a changé sans le télécharger. */
export async function blobSha(data: Uint8Array): Promise<string> {
  const head = bytes(`blob ${data.length}\0`);
  const all = new Uint8Array(head.length + data.length);
  all.set(head);
  all.set(data, head.length);
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", all)), (b) => b.toString(16).padStart(2, "0")).join("");
}

interface Entry {
  path: string;
  type: string;
  sha: string;
}

/** Lit le dépôt à un commit ; les écritures attendent dans `changes`. */
async function repoDisk(call: Call, tree: Entry[], project: GeneratedProject): Promise<Disk & { changes: Map<string, Uint8Array | null> }> {
  const there = new Map(tree.map((e) => [e.path, e]));
  const wanted = new Map(project.files.map((f) => [f.path, fileBytes(f)]));
  const changes = new Map<string, Uint8Array | null>();
  return {
    changes,
    read: async (path) => {
      pathParts(path);
      const entry = there.get(path);
      if (!entry) return null;
      if (entry.type !== "blob") throw new FolderError(`« ${path} » est un dossier dans ce dépôt : WordMobile ne peut pas y écrire son fichier.`);
      const mine = wanted.get(path);
      if (mine !== undefined && (await blobSha(mine)) === entry.sha) return mine;
      const blob = await call<{ content: string }>("GET", `/git/blobs/${entry.sha}`);
      return Uint8Array.from(atob(blob.content.replace(/\s/g, "")), (c) => c.charCodeAt(0));
    },
    write: async (path, content) => {
      pathParts(path);
      changes.set(path, content);
    },
    remove: async (path) => void changes.set(path, null),
  };
}

/** Le projet, rangé dans un sous-dossier du dépôt. */
const inside = (dir: string, p: GeneratedProject, tree: Entry[]) => ({
  project: p,
  tree: dir ? tree.filter((e) => e.path.startsWith(`${dir}/`)).map((e) => ({ ...e, path: e.path.slice(dir.length + 1) })) : tree,
});

/**
 * Le dossier du projet dans le dépôt : la racine si elle est libre ou si le
 * projet y est déjà, sinon un dossier à son nom.
 */
async function place(call: Call, tree: Entry[], project: GeneratedProject): Promise<string> {
  for (const dir of ["", project.slug]) {
    const here = inside(dir, project, tree).tree;
    const manifest = await readManifest(await repoDisk(call, here, project));
    if (manifest?.slug === project.slug && manifest.target === project.target) return dir;
    if (!manifest && here.every((e) => !dir && FRESH.has(e.path))) return dir;
  }
  throw new GitHubError(`Ce dépôt a déjà un dossier « ${project.slug} » que WordMobile n'a pas écrit. Choisissez un autre dépôt.`);
}

/** Envoie le projet. `title` : le nom de l'application, pour la pull request. */
export async function sendToGitHub(repo: string, token: string, project: GeneratedProject, title: string, now = new Date()): Promise<Sent> {
  const call = caller(`/repos/${repo}`, token);
  const info = await call<{ default_branch: string; archived: boolean }>("GET", "");
  if (info.archived) throw new GitHubError("Ce dépôt est archivé : GitHub n'y accepte plus de changement.");
  const branchHead = async (name: string) => (await call<{ object: { sha: string } }>("GET", `/git/ref/heads/${name.split("/").map(encodeURIComponent).join("/")}`)).object.sha;

  const prefix = `wordmobile/${project.slug}-${project.target}`;
  let main: string;
  try {
    main = await branchHead(info.default_branch);
  } catch (e) {
    // 409 : dépôt sans aucun commit. Une pull request a besoin d'un premier fichier.
    if (!(e instanceof GitHubError && e.status === 409)) throw e;
    const readme = project.files.find((f) => f.path === "README.md")?.content ?? `# ${title}\n`;
    const first = await call<{ commit: { sha: string } }>("PUT", "/contents/README.md", { message: "Premier fichier", content: base64(bytes(readme)) });
    main = first.commit.sha;
  }

  const pulls = await call<{ html_url: string; base: { ref: string }; head: { ref: string; sha: string; repo: { full_name: string } | null } }[]>("GET", "/pulls?state=open&per_page=100");
  const open = pulls.find((p) => p.base.ref === info.default_branch && (p.head.ref === prefix || p.head.ref.startsWith(`${prefix}-`)) && p.head.repo?.full_name.toLowerCase() === repo.toLowerCase());
  const parent = open?.head.sha ?? main;

  const commit = await call<{ tree: { sha: string } }>("GET", `/git/commits/${parent}`);
  const listed = await call<{ tree: Entry[]; truncated: boolean }>("GET", `/git/trees/${commit.tree.sha}?recursive=1`);
  if (listed.truncated) throw new GitHubError("Ce dépôt est trop gros pour être lu en une fois. Choisissez un dépôt pour cette application.");

  const dir = await place(call, listed.tree, project);
  const disk = await repoDisk(call, inside(dir, project, listed.tree).tree, project);
  const { written, removed, kept } = await syncFiles(disk, project);
  if (!disk.changes.size) return { url: open?.html_url ?? null, opened: false, changed: 0, kept };

  // Un texte part avec l'arbre ; une photo a besoin de son propre envoi.
  const photos = new Set(project.files.filter((f) => f.bytes).map((f) => f.path));
  const entry = async (path: string, data: Uint8Array | null) => {
    if (data === null) return { sha: null };
    if (!photos.has(path)) return { content: new TextDecoder().decode(data) };
    return { sha: (await call<{ sha: string }>("POST", "/git/blobs", { content: base64(data), encoding: "base64" })).sha };
  };
  const at = (path: string) => (dir ? `${dir}/${path}` : path);
  const entries = [];
  for (const [path, data] of disk.changes) entries.push({ path: at(path), mode: "100644", type: "blob", ...(await entry(path, data)) });
  const tree = await call<{ sha: string }>("POST", "/git/trees", {
    base_tree: commit.tree.sha,
    tree: entries,
  });
  const made = await call<{ sha: string }>("POST", "/git/commits", { message: `WordMobile : ${title}`, tree: tree.sha, parents: [parent] });
  const changed = written.length + removed.length;
  if (open) {
    try {
      await call("PATCH", `/git/refs/heads/${open.head.ref}`, { sha: made.sha, force: false });
    } catch (e) {
      if (e instanceof GitHubError && e.status === 422) throw new GitHubError("Quelqu'un vient de changer cette branche. Réessayez : rien n'a été écrasé.");
      throw e;
    }
    return { url: open.html_url, opened: false, changed, kept };
  }
  const branch = `${prefix}-${now.toISOString().replace(/\D/g, "").slice(0, 14)}`;
  await call("POST", "/git/refs", { ref: `refs/heads/${branch}`, sha: made.sha });
  const pull = await call<{ html_url: string }>("POST", "/pulls", {
    title: `WordMobile : ${title}`,
    head: branch,
    base: info.default_branch,
    body: `Le code de l'application, écrit par WordMobile${dir ? ` dans \`${dir}/\`` : ""}.\n\nPour la lancer${dir ? `, dans \`${dir}/\`` : ""} :\n\n\`\`\`sh\n${project.run.join("\n")}\n\`\`\`\n\nTant que cette pull request est ouverte, les prochains envois s'y ajoutent. Un fichier changé ici à la main n'est plus remplacé ; \`${MANIFEST}\` garde la trace de ce que WordMobile a écrit.`,
  });
  return { url: pull.html_url, opened: true, changed, kept };
}
