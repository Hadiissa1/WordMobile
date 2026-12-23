/**
 * Les données d'exemple (étape 19) : celles du projet en ligne, ou celles
 * ouvertes ici. Un fichier ouvert ne part jamais tout seul au serveur : il
 * reste dans ce navigateur jusqu'à « Enregistrer avec le projet ».
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { explain, type ApiClient } from "../api/client";
import { measureScreen } from "./useCheck";
import type { Finding } from "../check/rules";
import { fillScreen, viewsOf, type SampleData, type SampleView, type StoredSampleData } from "../model/samples";
import type { Screen, Tokens } from "../model/types";

export interface SamplesState {
  data: SampleData | null;
  /** Données ouvertes ici, pas encore enregistrées avec le projet. */
  local: SampleData | null;
  stored: StoredSampleData | null;
  busy: boolean;
  error: string | null;
  open: (data: SampleData | null) => void;
  reload: () => void;
  save: () => void;
  erase: () => void;
}

export function useSamples({ api, projectId, active, start }: { api: ApiClient; projectId?: string; active: boolean; start: SampleData | null }): SamplesState {
  const [local, setLocal] = useState(start);
  const [online, setOnline] = useState<{ projectId: string; stored: StoredSampleData | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Une réponse arrivée après un changement de projet, ou après une autre demande, ne compte plus.
  const turn = useRef(0);

  const ask = useCallback(
    (what: (projectId: string) => Promise<StoredSampleData | null>, done?: () => void) => {
      const mine = ++turn.current;
      setError(null);
      setBusy(!!projectId);
      if (!projectId) return;
      what(projectId)
        .then((stored) => {
          if (mine !== turn.current) return;
          setOnline({ projectId, stored });
          done?.();
        })
        .catch((e) => mine === turn.current && setError(explain(e)))
        .finally(() => mine === turn.current && setBusy(false));
    },
    [projectId],
  );
  const reload = useCallback(() => ask((id) => api.getSampleData(id)), [ask, api]);
  useEffect(() => {
    if (active) reload();
  }, [active, reload]);

  const stored = online && online.projectId === projectId ? online.stored : null;
  return {
    data: local ?? stored?.data ?? null,
    local,
    stored,
    busy,
    error,
    open: setLocal,
    reload,
    save: () => local && ask((id) => api.saveSampleData(id, local), () => setLocal(null)),
    erase: () => (local ? setLocal(null) : ask((id) => api.deleteSampleData(id).then(() => null))),
  };
}

export interface SampleCheck {
  views: SampleView[];
  /** Ce que ces données cassent, et que les textes du design ne cassaient pas ; `null` : en cours. */
  findings: ReadonlyMap<SampleView, Finding[]> | null;
}

/** Mesure l'écran rempli de chaque façon, et ne garde que les débordements nouveaux. */
export function useSampleCheck(screen: Screen | undefined, tokens: Tokens, data: SampleData | null, active: boolean): SampleCheck {
  const views = useMemo(() => (active && screen ? viewsOf(screen.root, data) : []), [active, screen, data]);
  const [held, setHeld] = useState<{ views: SampleView[]; tokens: Tokens; findings: Map<SampleView, Finding[]> } | null>(null);
  useEffect(() => {
    if (!screen || !data || !views.length) return;
    let stopped = false;
    const cuts = async (root: Screen["root"]) => (await measureScreen({ ...screen, root }, tokens, () => stopped))?.filter((f) => f.kind === "cut");
    const t = setTimeout(async () => {
      const before = await cuts(screen.root);
      const known = new Set(before?.map((f) => f.key));
      const findings = new Map<SampleView, Finding[]>();
      for (const view of views) findings.set(view, (await cuts(fillScreen(screen.root, data, view).root))?.filter((f) => !known.has(f.key)) ?? []);
      if (!stopped) setHeld({ views, tokens, findings });
    }, 200);
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [screen, tokens, data, views]);
  return { views, findings: held && held.views === views && held.tokens === tokens ? held.findings : null };
}
