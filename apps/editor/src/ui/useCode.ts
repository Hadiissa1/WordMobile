/** Le code de l'application, réécrit à chaque changement du design. Voir docs/41-code-en-direct.md. */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { codeTargetOf, generateProject, type CodeTarget, type GeneratedProject } from "../codegen";
import { FolderError, placeProject, syncFolder } from "../codegen/folder";
import { zip } from "../codegen/zip";
import type { Design } from "../model/types";
import { findTarget } from "../model/targets";

const OPEN_KEY = "wordmobile.code.open";
/** En dessous, le téléphone et le code ne tiennent pas côte à côte. */
const WIDE = 1360;
/** Attente après le dernier changement avant d'écrire sur le disque. */
const QUIET_MS = 300;

function startsOpen(): boolean {
  try {
    const kept = localStorage.getItem(OPEN_KEY);
    if (kept) return kept === "1";
  } catch {
    // Stockage refusé : on décide selon la place.
  }
  return window.innerWidth >= WIDE;
}

export interface FolderState {
  name: string;
  /** Fichiers changés ailleurs, que WordMobile ne remplace pas. */
  kept: string[];
  saving: boolean;
}

export interface CodeState {
  open: boolean;
  setOpen: (open: boolean) => void;
  project: GeneratedProject | null;
  /** Le design a un problème : le code montré est celui d'avant. */
  stale: boolean;
  /** Techno choisie, si WordMobile n'écrit pas encore son code. */
  unwritten: string | null;
  view: (target: CodeTarget) => void;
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

export function useCode({ design, valid, exporting }: { design: Design; valid: boolean; exporting: boolean }): CodeState {
  const [open, show] = useState(startsOpen);
  const [other, setOther] = useState<CodeTarget | null>(null);
  const [folder, setFolder] = useState<FolderState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<FileSystemDirectoryHandle | null>(null);
  const own = codeTargetOf(design.target);
  const target = own ?? other;
  // Le téléphone se redessine d'abord ; le code suit dès que le navigateur respire.
  const later = useDeferredValue(useMemo(() => ({ design, valid }), [design, valid]));
  const { project, stale } = useProject(later.design, later.valid, target, open || exporting || !!folder);

  const setOpen = (next: boolean) => {
    show(next);
    try {
      localStorage.setItem(OPEN_KEY, next ? "1" : "0");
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
          const { kept } = await syncFolder(dir, p);
          if (root.current === dir) setFolder((f) => f && { ...f, kept, saving: false });
        } catch (e) {
          if (root.current === dir) fail(e);
        }
      });
    },
    [fail],
  );
  const linked = folder !== null;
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
  }, [project, linked, push, unlink]);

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

  const download = () => {
    if (!project) return;
    const url = URL.createObjectURL(new Blob([zip(project.files.map((f) => ({ path: `${project.slug}/${f.path}`, content: f.content })))], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.slug}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return {
    open, setOpen, project, stale, download, folder, link, unlink, error,
    unwritten: own ? null : (findTarget(design.target)?.name ?? design.target ?? null),
    view: setOther,
    canLink: !!pick,
  };
}
