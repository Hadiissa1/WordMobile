/**
 * Écrit le projet dans un dossier de l'ordinateur, à chaque changement : Expo ou
 * Flutter, lancé dans ce dossier, recharge alors la vraie application.
 *
 * WordMobile ne touche qu'à ce qu'il a écrit. `wordmobile.generated.json` garde
 * l'empreinte de chaque fichier écrit : un fichier changé ailleurs (par la
 * personne ou par Claude Code) n'est ni remplacé ni supprimé.
 */
import { fileBytes, type GeneratedProject } from "./common";

type Bytes = Uint8Array<ArrayBuffer>;

export const MANIFEST = "wordmobile.generated.json";
const FORMAT = "wordmobile-generated/1";

interface Manifest {
  format: typeof FORMAT;
  target: string;
  slug: string;
  /** Empreintes acceptées. Deux pendant une écriture : l'ancienne et la nouvelle. */
  files: Record<string, string[]>;
}

export interface Synced {
  written: string[];
  removed: string[];
  /** Fichiers changés hors de WordMobile, laissés tels quels. */
  kept: string[];
}

/** Refus que la personne peut comprendre et corriger. */
export class FolderError extends Error {}

/** Là où le projet est écrit : un dossier de l'ordinateur, ou un dépôt GitHub (`github.ts`). */
export interface Disk {
  read: (path: string) => Promise<Bytes | null>;
  write: (path: string, content: Bytes) => Promise<void>;
  remove: (path: string) => Promise<void>;
}

const missing = (e: unknown) => e instanceof Error && e.name === "NotFoundError";

async function hash(data: Bytes): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Les morceaux d'un chemin du projet, qui ne sort jamais de son dossier. */
export function pathParts(path: string): string[] {
  const parts = path.split("/");
  if (parts.some((p) => !p || p === "." || p === ".." || /[\\:]/.test(p))) throw new FolderError(`Chemin refusé : ${path}`);
  return parts;
}

/** Dossier du fichier et nom ; `null` si le dossier manque et qu'on ne le crée pas. */
async function locate(root: FileSystemDirectoryHandle, path: string, create: boolean): Promise<[FileSystemDirectoryHandle, string] | null> {
  const parts = pathParts(path);
  const name = parts.pop()!;
  let dir = root;
  for (const p of parts) {
    try {
      dir = await dir.getDirectoryHandle(p, { create });
    } catch (e) {
      if (!create && missing(e)) return null;
      throw e;
    }
  }
  return [dir, name];
}

async function read(root: FileSystemDirectoryHandle, path: string): Promise<Bytes | null> {
  const at = await locate(root, path, false);
  if (!at) return null;
  try {
    return new Uint8Array(await (await (await at[0].getFileHandle(at[1])).getFile()).arrayBuffer());
  } catch (e) {
    if (missing(e)) return null;
    throw e;
  }
}

async function write(root: FileSystemDirectoryHandle, path: string, content: Bytes): Promise<void> {
  const [dir, name] = (await locate(root, path, true))!;
  const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await out.write(content);
  await out.close();
}

const folderDisk = (root: FileSystemDirectoryHandle): Disk => ({
  read: (path) => read(root, path),
  write: (path, content) => write(root, path, content),
  remove: async (path) => {
    const at = await locate(root, path, false);
    await at?.[0].removeEntry(at[1]);
  },
});

export async function readManifest(disk: Pick<Disk, "read">): Promise<Manifest | null> {
  const data = await disk.read(MANIFEST);
  if (data === null) return null;
  try {
    const m = JSON.parse(new TextDecoder().decode(data)) as Manifest;
    const hashes = (v: unknown) => Array.isArray(v) && v.every((h) => typeof h === "string");
    if (m?.format === FORMAT && typeof m.slug === "string" && m.files && typeof m.files === "object" && Object.values(m.files).every(hashes)) return m;
  } catch {
    // Illisible : même refus que ci-dessous.
  }
  throw new FolderError(`Le fichier ${MANIFEST} de ce dossier est illisible. Choisissez un autre dossier.`);
}

async function isEmpty(dir: FileSystemDirectoryHandle): Promise<boolean> {
  // `keys` manque encore aux types de TypeScript.
  for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) if (![".git", ".DS_Store"].includes(name)) return false;
  return true;
}

/**
 * Où écrire quand la personne choisit `picked` : ce dossier s'il est vide ou s'il
 * contient déjà ce projet, sinon un sous-dossier au nom du projet.
 */
export async function placeProject(picked: FileSystemDirectoryHandle, project: Pick<GeneratedProject, "slug" | "target">): Promise<FileSystemDirectoryHandle> {
  const same = (m: Manifest) => m.slug === project.slug && m.target === project.target;
  const here = await readManifest(folderDisk(picked));
  if (here) {
    if (same(here)) return picked;
    throw new FolderError(`Ce dossier contient déjà un autre projet WordMobile (« ${here.slug} »). Choisissez un autre dossier.`);
  }
  if (await isEmpty(picked)) return picked;
  const inside = await picked.getDirectoryHandle(project.slug, { create: true });
  const there = await readManifest(folderDisk(inside));
  if (there ? same(there) : await isEmpty(inside)) return inside;
  throw new FolderError(`Ce dossier contient déjà un sous-dossier « ${project.slug} » que WordMobile n'a pas écrit. Choisissez un autre dossier.`);
}

/** Met le dossier au même point que le projet. */
export const syncFolder = (root: FileSystemDirectoryHandle, project: GeneratedProject): Promise<Synced> => syncFiles(folderDisk(root), project);

export async function syncFiles(disk: Disk, project: GeneratedProject): Promise<Synced> {
  const old = (await readManifest(disk))?.files ?? {};
  const result: Synced = { written: [], removed: [], kept: [] };
  const next: Manifest["files"] = {};
  const todo: { path: string; data: Bytes }[] = [];
  const known = (path: string) => (Object.hasOwn(old, path) ? old[path] : []);
  for (const f of project.files) {
    const [path, data] = [f.path, fileBytes(f)];
    const [mine, found] = [await hash(data), await disk.read(path)];
    const there = found === null ? null : await hash(found);
    if (there === mine) next[path] = [mine];
    else if (there === null || known(path).includes(there)) {
      next[path] = [...known(path), mine];
      todo.push({ path, data });
    } else {
      result.kept.push(path);
      if (known(path).length) next[path] = known(path);
    }
  }
  const wanted = new Set(project.files.map((f) => f.path));
  const gone: string[] = [];
  for (const path of Object.keys(old)) {
    if (wanted.has(path)) continue;
    const found = await disk.read(path);
    if (found === null) continue;
    if (old[path].includes(await hash(found))) {
      gone.push(path);
      next[path] = old[path];
    } else result.kept.push(path);
  }
  const save = (files: Manifest["files"]) => disk.write(MANIFEST, new TextEncoder().encode(`${JSON.stringify({ format: FORMAT, target: project.target, slug: project.slug, files } satisfies Manifest, null, 2)}\n`));
  // Avant d'écrire : si l'onglet se ferme au milieu, chaque fichier reste reconnu.
  if (todo.length || gone.length) await save(next);
  for (const f of todo) {
    await disk.write(f.path, f.data);
    next[f.path] = next[f.path].slice(-1);
    result.written.push(f.path);
  }
  for (const path of gone) {
    await disk.remove(path);
    delete next[path];
    result.removed.push(path);
  }
  if (JSON.stringify(next) !== JSON.stringify(old)) await save(next);
  return result;
}
