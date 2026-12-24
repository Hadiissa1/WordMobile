/**
 * Contrat de design (étape 20) : les écrans validés du projet, et pour l'écran
 * ouvert, la dernière capture face à sa référence. La comparaison est celle du
 * vérificateur donné à Claude Code : même code, même verdict.
 */
import { compareImages, type ContractResult, type ContractZone } from "@wordmobile/contract";
import { useCallback, useEffect, useState } from "react";
import { explain, type ApiClient, type CaptureInfo, type ContractInfo } from "../api/client";
import type { Raster } from "../compare/diff";
import { decodeImage, RasterError } from "../compare/raster";
import type { Theme } from "../model/tokens";
import type { CloudLink } from "./CloudPanel";

export interface ContractState {
  loading: boolean;
  busy: boolean;
  error: string | null;
  /** Écrans validés du projet ; `null` tant que rien n'est lu. */
  items: ContractInfo[] | null;
  captures: CaptureInfo[];
  /** L'écran ouvert, dans le thème affiché. */
  contract: ContractInfo | null;
  capture: CaptureInfo | null;
  reference: Raster | null;
  /** Capture à regarder : absente si c'est celle déjà validée. */
  current: Raster | null;
  /** Absent s'il n'y a rien à comparer. */
  result: ContractResult | null;
  reload: () => void;
  validate: () => Promise<boolean>;
  setIgnored: (zones: ContractZone[]) => Promise<void>;
  remove: () => Promise<void>;
}

/** Une capture est arrivée depuis la validation. */
export const hasNewer = (c: ContractInfo, captures: CaptureInfo[]) => captures.some((x) => x.screen_id === c.screen_id && x.theme === c.theme && x.uploaded_at !== c.capture_at);

export function useContract({ api, active, signedIn, link, screenId, theme }: { api: ApiClient; active: boolean; signedIn: boolean; link: CloudLink | null; screenId: string; theme: Theme }): ContractState {
  const projectId = signedIn ? link?.projectId : undefined;
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const [lists, setLists] = useState<{ projectId: string; items: ContractInfo[]; captures: CaptureInfo[] } | null>(null);
  // `key` évite de montrer les images d'un autre écran, ou d'une ancienne capture.
  const [images, setImages] = useState<{ key: string; reference: Raster | null; current: Raster | null } | null>(null);

  useEffect(() => {
    if (!active || !projectId) return;
    let alive = true;
    setLoading(true);
    setError(null);
    Promise.all([api.contract(projectId), api.captures(projectId)])
      .then(([items, captures]) => alive && setLists({ projectId, items, captures }))
      .catch((e) => alive && setError(explain(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api, active, projectId, turn]);

  const known = lists?.projectId === projectId ? lists : null;
  const mine = (x: { screen_id: string; theme: string }) => x.screen_id === screenId && x.theme === theme;
  const contract = known?.items.find(mine) ?? null;
  const capture = known?.captures.find(mine) ?? null;
  const newer = !!capture && capture.uploaded_at !== contract?.capture_at;
  const key = JSON.stringify([projectId, screenId, theme, contract?.sha256, newer && capture.uploaded_at]);
  const [hasContract, hasCurrent] = [!!contract, newer];

  useEffect(() => {
    if (!active || !projectId || (!hasContract && !hasCurrent)) return;
    let alive = true;
    (async () => {
      const [reference, current] = await Promise.all([
        hasContract ? api.contractImage(projectId, screenId, theme).then(decodeImage) : null,
        hasCurrent ? api.captureImage(projectId, screenId, theme).then(decodeImage) : null,
      ]);
      if (alive) setImages({ key, reference, current });
    })().catch((e) => alive && setError(e instanceof RasterError ? e.message : explain(e)));
    return () => {
      alive = false;
    };
  }, [api, active, projectId, screenId, theme, key, hasContract, hasCurrent]);

  const { reference, current } = images?.key === key ? images : { reference: null, current: null };
  const [result, setResult] = useState<ContractResult | null>(null);
  const ignore = contract?.ignore;
  useEffect(() => setResult(reference && current ? compareImages(reference, current, ignore) : null), [reference, current, ignore]);

  const reload = useCallback(() => setTurn((n) => n + 1), []);
  /** Fait une action, puis relit les listes. */
  const act = async (run: (projectId: string) => Promise<void>): Promise<boolean> => {
    if (!projectId || busy) return false;
    setBusy(true);
    setError(null);
    try {
      await run(projectId);
      return true;
    } catch (e) {
      setError(explain(e));
      return false;
    } finally {
      setBusy(false);
      reload();
    }
  };

  return {
    loading,
    busy,
    error,
    items: known?.items ?? null,
    captures: known?.captures ?? [],
    contract,
    capture,
    reference,
    current,
    result,
    reload,
    validate: () => act((p) => api.validateScreen(p, screenId, theme, capture!.uploaded_at)),
    setIgnored: async (zones) => void (await act((p) => api.setIgnoredZones(p, screenId, theme, zones))),
    remove: async () => void (await act((p) => api.deleteContract(p, screenId, theme))),
  };
}
