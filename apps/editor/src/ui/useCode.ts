/** Le code de l'application, réécrit à chaque changement du design. Voir docs/41-code-en-direct.md. */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { codeTargetOf, generateProject, type CodeTarget, type GeneratedProject } from "../codegen";
import { FolderError, placeProject, syncFolder } from "../codegen/folder";
import { zip } from "../codegen/zip";
import { withPhotos } from "../photos/export";
import { usePhotos } from "../photos/folder";
import { keepCode, mergeProject, type EditedCode, type MergedProject } from "../codegen/merge";
import { readCode } from "../codegen/read";
import type { Design } from "../model/types";
import { findTarget } from "../model/targets";
import { validateDesign } from "../validator";

const VIEW_KEY = "wordmobile.view";
/** En dessous, le téléphone et le code sont à l'étroit côte à côte. */
const WIDE = 1360;
/** Attente après le dernier changement avant d'écrire sur le disque. */
const QUIET_MS = 300;

/** Ce que montre le milieu du studio. */
export type StudioView = "phone" | "both" | "code";
export const VIEWS: { id: StudioView; label: string; title: string }[] = [
  { id: "phone", label: "Téléphone", title: "Voir seulement l'écran du téléphone" },
  { id: "both", label: "Les deux", title: "Voir l'écran et son code en même temps" },
  { id: "code", label: "Code", title: "Voir seulement le code de l'application" },
];

function firstView(): StudioView {
  try {
    const kept = VIEWS.find((v) => v.id === localStorage.getItem(VIEW_KEY));
    if (kept) return kept.id;
  } catch {
    // Stockage refusé : on décide selon la place.
  }
  return window.innerWidth >= WIDE ? "both" : "phone";
}

export interface FolderState {
  name: string;
  /** Fichiers changés ailleurs, que WordMobile ne remplace pas. */
  kept: string[];
  saving: boolean;
}

export interface CodeState {
  view: StudioView;
  setView: (view: StudioView) => void;
  /** Le projet, avec ce que la personne y a écrit. */
  project: MergedProject | null;
  /** Vrai quand `project` dit le design d'aujourd'hui, et pas celui d'il y a un instant. */
  current: boolean;
  /** Le code vient d'être changé : l'écran suit. `false` : il manque une parenthèse ou un guillemet, rien n'est changé. */
  write: (path: string, text: string, asIs?: boolean) => Design | false;
  /** Oublie ce qui a été écrit à la main dans ce fichier. */
  reset: (path: string) => void;
  /** Le design a un problème : le code montré est celui d'avant. */
  stale: boolean;
  /** Techno choisie, si WordMobile n'écrit pas encore son code. */
  unwritten: string | null;
  showAs: (target: CodeTarget) => void;
  download: () => void;
  /** Faux si le navigateur ne sait pas écrire dans un dossier. */
  canLink: boolean;
  folder: FolderState | null;
  link: () => Promise<void>;
  unlink: () => void;
  error: string | null;
}

/** Le projet écrit d'après le dernier design valide. */
function useProject(design: Design, valid: boolean, target: CodeTarget | null, needed: boolean): { project: GeneratedProject | null; stale: boolean } {
  const last = useRef<{ design: Design; project: GeneratedProject } | null>(null);
  return useMemo(() => {
    if (!target || !needed) return { project: null, stale: false };
    if (valid && (last.current?.design !== design || last.current.project.target !== target)) {
      try {
        last.current = { design, project: generateProject(design, target) };
      } catch (e) {
        // Un design que le générateur ne sait pas écrire ne doit pas fermer l'éditeur.
        console.error(e);
      }
    }
    const project = last.current?.project.target === target ? last.current.project : null;
    return { project, stale: !!project && last.current?.design !== design };
  }, [design, valid, target, needed]);
}

export function useCode({ design, valid, exporting, edits, onEdit }: { design: Design; valid: boolean; exporting: boolean; edits: EditedCode; onEdit: (design: Design, code: EditedCode, mergeKey?: string) => void }): CodeState {
  const [view, show] = useState(firstView);
  const [other, setOther] = useState<CodeTarget | null>(null);
  const [folder, setFolder] = useState<FolderState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<FileSystemDirectoryHandle | null>(null);
  const own = codeTargetOf(design.target);
  const target = own ?? other;
  // Le téléphone se redessine d'abord ; le code suit dès que le navigateur respire.
  const later = useDeferredValue(useMemo(() => ({ design, valid, edits }), [design, valid, edits]));
  const { project: written, stale } = useProject(later.design, later.valid, target, view !== "phone" || exporting || !!folder);
  const project = useMemo(() => written && mergeProject(written, later.edits[written.target]), [written, later.edits]);

  const write = (path: string, text: string, asIs = false): Design | false => {
    const file = target && valid ? generateProject(design, target).files.find((f) => f.path === path) : undefined;
    if (!file || !target) return design;
    const before = project?.files.find((f) => f.path === path)?.content;
    const r = readCode({ design, target, path, base: file, text, before, valid: (d) => validateDesign(d).ok });
    if (r.unfinished && !asIs) return false;
    const now = r.design === design ? file : (generateProject(r.design, target).files.find((f) => (file.screenId ? f.screenId === file.screenId : f.path === path)) ?? file);
    // Seul ce que l'écran ne dit pas est gardé : le reste reprend la mise en forme de l'application.
    const mine = r.complete ? now.content : r.text;
    onEdit(r.design, keepCode(edits, target, now, mine === now.content ? null : { base: now.content, mine }), `code ${path}`);
    return r.design;
  };
  const reset = (path: string) => {
    const file = project?.files.find((f) => f.path === path) ?? { path, content: "" };
    if (target) onEdit(design, keepCode(edits, target, file, null));
  };

  const setView = (next: StudioView) => {
    show(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Sans stockage, le choix vaut jusqu'à la fermeture de la page.
    }
  };

  const unlink = useCallback(() => {
    root.current = null;
    setFolder(null);
  }, []);
  const fail = useCallback((e: unknown) => {
    unlink();
    setError(e instanceof FolderError ? e.message : `Écriture arrêtée : ${e instanceof Error ? e.message : "le dossier ne répond plus"}`);
  }, [unlink]);

  /** Une écriture à la fois ; seul le dernier projet compte. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const wanted = useRef<GeneratedProject | null>(null);
  const push = useCallback(
    (p: GeneratedProject) => {
      wanted.current = p;
      queue.current = queue.current.then(async () => {
        const dir = root.current;
        if (!dir || wanted.current !== p) return;
        setFolder((f) => f && { ...f, saving: true });
        try {
          const { kept } = await syncFolder(dir, await withPhotos(p));
          if (root.current === dir) setFolder((f) => f && { ...f, kept, saving: false });
        } catch (e) {
          if (root.current === dir) fail(e);
        }
      });
    },
    [fail],
  );
  const linked = folder !== null;
  // Une photo qui arrive après coup va aussi dans le dossier.
  const pictures = usePhotos();
  /** Ce que contient le dossier : un autre design ou une autre techno n'y va pas. */
  const holds = useRef<{ target: CodeTarget; screens: Set<string> } | null>(null);
  useEffect(() => {
    if (!linked || !project) return;
    const before = holds.current;
    const screens = new Set(design.screens.map((s) => s.id));
    if (before && (before.target !== project.target || ![...screens].some((id) => before.screens.has(id)))) {
      unlink();
      setError("Le design ouvert a changé : le dossier n'est plus relié.");
      return;
    }
    holds.current = { target: project.target, screens };
    const timer = setTimeout(() => push(project), QUIET_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, linked, push, unlink, pictures]);

  const pick = (window as { showDirectoryPicker?: (o: { id: string; mode: "readwrite" }) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
  const link = async () => {
    if (!project || !pick) return;
    setError(null);
    let picked: FileSystemDirectoryHandle;
    try {
      picked = await pick.call(window, { id: "wordmobile", mode: "readwrite" });
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setError("Le navigateur n'a pas ouvert ce dossier. Choisissez-en un autre.");
      return;
    }
    try {
      const dir = await placeProject(picked, project);
      root.current = dir;
      holds.current = null;
      setFolder({ name: dir === picked ? picked.name : `${picked.name}/${dir.name}`, kept: [], saving: true });
    } catch (e) {
      fail(e);
    }
  };

  const download = async () => {
    if (!project) return;
    const { files } = await withPhotos(project);
    const url = URL.createObjectURL(new Blob([zip(files.map((f) => ({ ...f, path: `${project.slug}/${f.path}` })))], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.slug}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return {
    view, setView, project, stale, write, reset, download, folder, link, unlink, error,
    unwritten: own ? null : (findTarget(design.target)?.name ?? design.target ?? null),
    showAs: setOther,
    current: later.design === design && later.edits === edits && !stale,
    canLink: !!pick,
  };
}
