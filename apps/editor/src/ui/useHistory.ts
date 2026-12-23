/**
 * Données de l'onglet « Historique » (étape 8) : révisions, versions nommées
 * et variantes du projet en ligne, et les deux états comparés.
 * Rien n'est lu tant que l'onglet est fermé.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { explain, type ApiClient, type VariantInfo, type VersionInfo } from "../api/client";
import { diffScreens, type ScreenDiff, type Snapshot } from "../model/history";
import { upgradeDesign } from "../model/motion";
import type { Design, Screen } from "../model/types";
import type { CloudLink } from "./CloudPanel";

const PAGE = 20;

/** Ce qu'on peut comparer : l'écran en cours, une révision, une variante. */
export type Source = { kind: "current" } | { kind: "version"; revision: number } | { kind: "variant"; id: string };

export function sourceKey(s: Source): string {
  return s.kind === "current" ? "current" : s.kind === "version" ? `r${s.revision}` : `v${s.id}`;
}

export interface Side {
  source: Source;
  label: string;
  /** Design entier de cet état (une variante n'a que son écran). */
  design: Design | null;
  /** `null` alors que `design` est là : l'écran n'existait pas. */
  snapshot: Snapshot | null;
}

export interface HistoryState {
  loading: boolean;
  error: string | null;
  versions: VersionInfo[];
  named: VersionInfo[];
  variants: VariantInfo[];
  hasMore: boolean;
  more: () => void;
  reload: () => void;
  /** L'état choisi, à gauche ; `null` : rien de choisi. */
  left: Side | null;
  right: Side;
  diff: ScreenDiff | null;
  choose: (s: Source | null) => void;
  compareWith: (s: Source) => void;
  /** Les actions disent si elles ont réussi ; l'erreur est dans `error`. */
  rename: (revision: number, label: string | null) => Promise<boolean>;
  keepVariant: (name: string, document: Design) => Promise<boolean>;
  removeVariant: (id: string) => Promise<boolean>;
}

interface Lists {
  versions: VersionInfo[];
  named: VersionInfo[];
  variants: VariantInfo[];
  hasMore: boolean;
}
const EMPTY: Lists = { versions: [], named: [], variants: [], hasMore: false };
const CURRENT: Source = { kind: "current" };

export function useHistory({ api, active, signedIn, link, design, screen }: { api: ApiClient; active: boolean; signedIn: boolean; link: CloudLink | null; design: Design; screen: Screen | undefined }): HistoryState {
  const projectId = signedIn ? link?.projectId : undefined;
  const [lists, setLists] = useState<Lists>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState<Source | null>(null);
  const [right, setRight] = useState<Source>(CURRENT);
  const [turn, setTurn] = useState(0);
  // Une révision et une variante ne changent jamais : on les garde une fois lues.
  const [docs, setDocs] = useState<ReadonlyMap<string, Design>>(new Map());

  // Projet affiché : une réponse arrivée trop tard, pour un autre, est ignorée.
  const shown = useRef(projectId);
  shown.current = projectId;
  useEffect(() => {
    setLists(EMPTY);
    setDocs(new Map());
    setLeft(null);
    setRight(CURRENT);
    setError(null);
  }, [projectId]);

  // Une variante n'a de sens que pour son écran ; une révision vaut pour tous.
  const screenId = screen?.id;
  useEffect(() => {
    setLeft((s) => (s?.kind === "variant" ? null : s));
    setRight((s) => (s.kind === "variant" ? CURRENT : s));
  }, [screenId]);

  const revision = link?.revision;
  useEffect(() => {
    if (!active || !projectId) return;
    let alive = true;
    setLoading(true);
    setError(null);
    Promise.all([api.versions(projectId, { limit: PAGE }), api.versions(projectId, { limit: 100, named: true }), api.variants(projectId)])
      .then(([versions, named, variants]) => alive && setLists({ versions, named, variants, hasMore: versions.length === PAGE }))
      .catch((e) => alive && setError(explain(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api, active, projectId, revision, turn]);

  const oldest = lists.versions.at(-1)?.revision;
  const more = useCallback(() => {
    if (!projectId || oldest === undefined) return;
    api
      .versions(projectId, { limit: PAGE, before: oldest })
      .then((next) => {
        if (shown.current !== projectId) return;
        // Deux clics rapides ne doublent pas la page.
        setLists((l) => (l.versions.at(-1)?.revision === oldest ? { ...l, versions: [...l.versions, ...next], hasMore: next.length === PAGE } : l));
      })
      .catch((e) => shown.current === projectId && setError(explain(e)));
  }, [api, projectId, oldest]);

  // Lit les documents choisis.
  useEffect(() => {
    if (!active || !projectId) return;
    for (const s of [left, right]) {
      if (!s || s.kind === "current" || docs.has(sourceKey(s))) continue;
      const read = s.kind === "version" ? api.versionDocument(projectId, s.revision) : api.variantDocument(projectId, s.id);
      read
        .then((d) => shown.current === projectId && setDocs((m) => new Map(m).set(sourceKey(s), upgradeDesign(d))))
        .catch((e) => shown.current === projectId && setError(explain(e)));
    }
    // `docs` est exclu : une lecture en échec ne doit pas repartir toute seule.
  }, [api, active, projectId, left, right, turn]);

  const side = (s: Source): Side => {
    if (s.kind === "current") return { source: s, label: "écran en cours", design, snapshot: screen ? { screen, tokens: design.tokens } : null };
    const d = docs.get(sourceKey(s)) ?? null;
    const found = s.kind === "variant" ? d?.screens[0] : d?.screens.find((x) => x.id === screen?.id);
    let label: string;
    if (s.kind === "variant") label = `variante « ${lists.variants.find((v) => v.id === s.id)?.name ?? "?"} »`;
    else {
      const name = [...lists.named, ...lists.versions].find((v) => v.revision === s.revision)?.label;
      label = name ? `« ${name} » (révision ${s.revision})` : `révision ${s.revision}`;
    }
    return { source: s, label, design: d, snapshot: d && found ? { screen: found, tokens: d.tokens } : null };
  };
  const leftSide = left && side(left);
  const rightSide = side(right);
  const [a, b] = [leftSide?.snapshot, rightSide.snapshot];
  const diff = useMemo(
    () => (active && a && b ? diffScreens(a, b) : null),
    // Les écrans et les tokens sont immuables : leur identité suffit.
    [active, a?.screen, a?.tokens, b?.screen, b?.tokens],
  );

  const reload = useCallback(() => setTurn((n) => n + 1), []);
  const act = async (run: (projectId: string) => Promise<void>): Promise<boolean> => {
    if (!projectId) return false;
    setError(null);
    try {
      await run(projectId);
      if (shown.current === projectId) reload();
      return true;
    } catch (e) {
      if (shown.current === projectId) setError(explain(e));
      return false;
    }
  };

  return {
    loading,
    error,
    ...lists,
    more,
    reload,
    left: leftSide,
    right: rightSide,
    diff,
    choose: (s) => {
      setLeft(s);
      // Jamais le même état des deux côtés.
      if (s && sourceKey(s) === sourceKey(right)) setRight(CURRENT);
    },
    compareWith: setRight,
    rename: (rev, label) => act((p) => api.labelVersion(p, rev, label)),
    keepVariant: (name, document) => act(async (p) => void (await api.createVariant(p, name, document))),
    removeVariant: (id) =>
      act(async (p) => {
        await api.deleteVariant(p, id);
        const gone = (s: Source | null) => s?.kind === "variant" && s.id === id;
        setLeft((s) => (gone(s) ? null : s));
        setRight((s) => (gone(s) ? CURRENT : s));
      }),
  };
}
