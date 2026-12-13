/**
 * Glisser-déposer : depuis la palette (nouvel élément) ou depuis le
 * téléphone et les calques (déplacement). La logique de placement est
 * dans model/tree.ts (dropPlacement, moveElementTo, zoneAt), testée seule.
 *
 * Ce qui est glissé est gardé ici, pas seulement dans `dataTransfer` :
 * le navigateur ne laisse pas lire ces données pendant le survol.
 */
import { useCallback, useMemo, useRef, useState, type DragEvent } from "react";
import { dropPlacement, isInside, zoneAt, type DropZone } from "../model/tree";
import type { Element } from "../model/types";

export type Dragged = { kind: "new"; key: string } | { kind: "move"; id: string };

export interface DragHandlers {
  rootId: string;
  indicator: { id: string; zone: DropZone } | null;
  dragging: string | null;
  startNew: (key: string, e: DragEvent) => void;
  startMove: (id: string, e: DragEvent) => void;
  over: (id: string, container: boolean, parentDir: "row" | "column" | null, e: DragEvent) => void;
  drop: (e: DragEvent) => void;
  end: () => void;
}

const MIME = "application/x-wordmobile";

export function useDragDrop(
  root: Element,
  onDrop: (dragged: Dragged, place: { parentId: string; index: number }) => void,
): DragHandlers {
  const dragged = useRef<Dragged | null>(null);
  const [indicator, setIndicator] = useState<{ id: string; zone: DropZone } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const begin = useCallback((d: Dragged, e: DragEvent) => {
    dragged.current = d;
    // Firefox exige des données pour lancer le glisser.
    e.dataTransfer?.setData(MIME, d.kind === "new" ? `new:${d.key}` : `move:${d.id}`);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = d.kind === "new" ? "copy" : "move";
    setDragging(d.kind === "move" ? d.id : null);
  }, []);

  const end = useCallback(() => {
    dragged.current = null;
    setIndicator(null);
    setDragging(null);
  }, []);

  const over = useCallback(
    (id: string, container: boolean, parentDir: "row" | "column" | null, e: DragEvent) => {
      const d = dragged.current;
      if (!d) return;
      // On ne lâche pas un élément dans lui-même ni dans ses enfants.
      if (d.kind === "move" && isInside(root, d.id, id)) {
        setIndicator(null);
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = d.kind === "new" ? "copy" : "move";
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const zone = id === root.id ? "inside" : zoneAt(rect, e.clientX, e.clientY, container, parentDir);
      setIndicator((cur) => (cur && cur.id === id && cur.zone === zone ? cur : { id, zone }));
    },
    [root],
  );

  const drop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      const d = dragged.current;
      const ind = indicator;
      end();
      if (!d || !ind) return;
      const place = dropPlacement(root, ind.id, ind.zone);
      if (place) onDrop(d, place);
    },
    [indicator, root, onDrop, end],
  );

  return useMemo(
    () => ({
      rootId: root.id,
      indicator,
      dragging,
      startNew: (key: string, e: DragEvent) => begin({ kind: "new", key }, e),
      startMove: (id: string, e: DragEvent) => begin({ kind: "move", id }, e),
      over,
      drop,
      end,
    }),
    [root.id, indicator, dragging, begin, over, drop, end],
  );
}
