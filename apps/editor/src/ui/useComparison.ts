/**
 * Comparaison de l'écran ouvert avec sa capture (étape 7) : lit la capture
 * envoyée par Claude Code (ou un fichier choisi), peint le design, compare.
 * Rien ne tourne tant que l'onglet « Comparer » est fermé.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { explain, type ApiClient, type CaptureInfo } from "../api/client";
import { compareScreens, type Box, type Comparison, type Raster } from "../compare/diff";
import { hasFont, measure, RasterError, rasterizeCapture, rasterizeDesign, SCALE } from "../compare/raster";
import type { Theme } from "../model/tokens";
import type { Screen, Tokens } from "../model/types";
import type { CloudLink } from "./CloudPanel";

export interface CaptureSource {
  blob: Blob;
  /** Capture envoyée par Claude Code ; absent : fichier de cet ordinateur. */
  info?: CaptureInfo;
  fileName?: string;
}

export interface Compared {
  design: Raster;
  real: Raster;
  boxes: Box[];
  result: Comparison;
  /** La police du design est installée ici. */
  exactFont: boolean;
}

export interface ComparisonState {
  /** À poser sur l'aperçu caché, à sa taille réelle. */
  source: RefObject<HTMLDivElement | null>;
  loading: boolean;
  error: string | null;
  capture: CaptureSource | null;
  compared: Compared | null;
  openFile: (file: File) => void;
  reload: () => void;
  remove: () => Promise<void>;
}

const MAX_FILE = 20 * 1024 * 1024;

export function useComparison({ api, active, signedIn, link, screen, tokens, theme }: { api: ApiClient; active: boolean; signedIn: boolean; link: CloudLink | null; screen: Screen | undefined; tokens: Tokens; theme: Theme }): ComparisonState {
  const source = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La capture est liée à un écran et un thème : `key` évite d'en montrer une autre.
  const [held, setHeld] = useState<{ key: string; capture: CaptureSource | null } | null>(null);
  const [compared, setCompared] = useState<Compared | null>(null);
  const [turn, setTurn] = useState(0);

  const projectId = signedIn ? link?.projectId : undefined;
  const screenId = screen?.id ?? "";
  const key = JSON.stringify([projectId, screenId, theme]);
  const capture = held?.key === key ? held.capture : null;

  useEffect(() => {
    if (!active) return;
    setError(null);
    if (!projectId) return;
    let alive = true;
    setLoading(true);
    (async () => {
      const info = (await api.captures(projectId)).find((c) => c.screen_id === screenId && c.theme === theme);
      const blob = info ? await api.captureImage(projectId, screenId, theme) : null;
      if (alive) setHeld((h) => (info && blob ? { key, capture: { blob, info } } : h?.key === key && !h.capture?.info ? h : { key, capture: null }));
    })()
      .catch((e) => alive && setError(explain(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api, active, projectId, screenId, theme, key, turn]);

  // Compare après l'affichage, et de nouveau quand le design change.
  const root = screen?.root;
  const device = screen?.device;
  useEffect(() => {
    setCompared(null);
    if (!active || !capture) return;
    let alive = true;
    const t = setTimeout(async () => {
      const el = source.current?.querySelector<HTMLElement>(".wm-screen");
      if (!el) return;
      try {
        const boxes = measure(el);
        const design = await rasterizeDesign(el);
        const real = await rasterizeCapture(capture.blob, el.offsetWidth);
        if (!alive) return;
        const exactFont = hasFont(tokens.font.family);
        const result = compareScreens(design, real, boxes, { scale: SCALE, exactFont });
        setError(null);
        setCompared({ design, real, boxes, result, exactFont });
      } catch (e) {
        if (alive) setError(e instanceof RasterError ? e.message : "La comparaison a échoué.");
      }
    }, 150);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [active, capture, root, tokens, theme, device]);

  const openFile = useCallback(
    (file: File) => {
      if (file.size > MAX_FILE) return setError("Image trop lourde (20 Mio au plus).");
      setError(null);
      setHeld({ key, capture: { blob: file, fileName: file.name } });
    },
    [key],
  );
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  const remove = useCallback(async () => {
    if (!capture) return;
    try {
      if (capture.info && projectId) await api.deleteCapture(projectId, screenId, theme);
      setHeld({ key, capture: null });
      if (!capture.info) reload();
    } catch (e) {
      setError(explain(e));
    }
  }, [api, capture, projectId, screenId, theme, key, reload]);

  return { source, loading, error, capture, compared, openFile, reload, remove };
}
