/**
 * Suit le projet ouvert : un changement enregistré par Claude, ChatGPT ou une
 * autre fenêtre arrive tout seul (docs/57).
 *
 * On ne demande rien quand la page est cachée, ni quand personne n'y a touché
 * depuis dix minutes : le serveur gratuit doit pouvoir dormir.
 */
import { useEffect, useRef } from "react";
import type { ApiClient, StoredDesign } from "../api/client";
import type { CloudLink } from "./CloudPanel";

export const ONLINE_MS = 5_000;
const MAX_WAIT_MS = 60_000;
const IDLE_MS = 10 * 60_000;
const SIGNS = ["pointerdown", "pointermove", "keydown", "focus"] as const;

/** `take` reçoit une version plus récente que celle ouverte ; tant qu'elle n'est pas prise, elle est redemandée. */
export function useOnline({ api, link, active, take }: { api: ApiClient; link: CloudLink | null; active: boolean; take: (stored: StoredDesign) => Promise<void> }) {
  const now = useRef({ link, take });
  now.current = { link, take };
  const projectId = active && link?.revision ? link.projectId : null;
  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    let busy = false;
    let wait = ONLINE_MS;
    let touched = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const plan = () => {
      clearTimeout(timer);
      timer = setTimeout(read, wait);
    };
    const read = async () => {
      timer = undefined;
      if (!alive || busy || document.visibilityState === "hidden" || Date.now() - touched > IDLE_MS) return;
      busy = true;
      try {
        const stored = await api.newerDesign(projectId, now.current.link?.revision ?? 0);
        const open = now.current.link;
        if (alive && stored && open?.projectId === projectId && open.revision !== null && stored.revision > open.revision) await now.current.take(stored);
        wait = ONLINE_MS;
      } catch {
        // Hors ligne ou serveur endormi : on espace, sans déranger.
        wait = Math.min(MAX_WAIT_MS, wait * 2);
      } finally {
        busy = false;
      }
      if (alive) plan();
    };
    const wake = () => {
      touched = Date.now();
      if (timer === undefined && !busy) plan();
    };
    // De retour sur la page, sans doute depuis Claude : on regarde tout de suite.
    const back = () => {
      if (document.visibilityState === "hidden") return;
      touched = Date.now();
      clearTimeout(timer);
      void read();
    };
    plan();
    for (const s of SIGNS) window.addEventListener(s, wake, { passive: true });
    document.addEventListener("visibilitychange", back);
    return () => {
      alive = false;
      clearTimeout(timer);
      for (const s of SIGNS) window.removeEventListener(s, wake);
      document.removeEventListener("visibilitychange", back);
    };
  }, [api, projectId]);
}
