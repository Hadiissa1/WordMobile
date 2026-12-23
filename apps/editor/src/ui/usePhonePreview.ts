/** Aperçu sur téléphone (étape 11), côté éditeur : ouvrir le lien et y envoyer chaque changement. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, explain, type ApiClient, type PreviewShown } from "../api/client";
import type { Theme } from "../model/tokens";
import type { Design } from "../model/types";

/** Attente après le dernier changement, pour ne pas envoyer chaque lettre tapée. */
const QUIET_MS = 400;
const STATUS_MS = 5000;
const RETRY_MS = 3000;

export interface LivePreview {
  projectId: string;
  id: string;
  /** Adresse du QR code. Le secret est après `#` : le navigateur ne l'envoie à aucun serveur de pages. */
  url: string;
  expiresAt: string;
  watching: boolean;
}

export interface PhonePreview {
  live: LivePreview | null;
  opening: boolean;
  error: string | null;
  open: () => Promise<void>;
  stop: () => void;
}

export function usePhonePreview({ api, projectId, design, screenId, theme, valid }: { api: ApiClient; projectId: string | undefined; design: Design; screenId: string; theme: Theme; valid: boolean }): PhonePreview {
  const [live, setLive] = useState<LivePreview | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const shown = useMemo<PreviewShown>(() => ({ document: design, screen_id: screenId, theme }), [design, screenId, theme]);
  /** Dernier état reçu par le serveur. */
  const sent = useRef<PreviewShown | null>(null);
  /** Un envoi à la fois : le dernier parti est toujours le dernier arrivé. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const project = useRef(projectId);
  project.current = projectId;

  const open = useCallback(async () => {
    if (!projectId) return;
    setOpening(true);
    setError(null);
    try {
      const { secret, preview } = await api.openPreview(projectId, shown);
      // Un autre projet a été ouvert pendant l'attente : ce lien ne sert plus.
      if (project.current !== projectId) return void api.stopPreview(projectId, preview.id).catch(() => undefined);
      sent.current = shown;
      setLive({ projectId, id: preview.id, url: `${window.location.origin}/telephone#${secret}`, expiresAt: preview.expires_at, watching: false });
    } catch (e) {
      setError(explain(e));
    } finally {
      setOpening(false);
    }
  }, [api, projectId, shown]);

  const stop = useCallback(() => {
    if (!live) return;
    setLive(null);
    setError(null);
    api.stopPreview(live.projectId, live.id).catch((e) => {
      if (!(e instanceof ApiError && e.code === "preview_ended")) setError(`Le lien n'a pas pu être arrêté : ${explain(e)} Il s'arrêtera seul à la fin de sa durée.`);
    });
  }, [api, live]);

  // Autre projet, ou déconnexion : le téléphone ne doit pas suivre.
  useEffect(() => {
    if (live && live.projectId !== projectId) stop();
  }, [live, projectId, stop]);

  /** Vrai si l'aperçu est fini. */
  const failed = useCallback((e: unknown, id: string): boolean => {
    setError(explain(e));
    const over = e instanceof ApiError && ["preview_ended", "unauthorized", "forbidden", "not_found"].includes(e.code);
    if (over) setLive((l) => (l?.id === id ? null : l));
    return over;
  }, []);

  const id = live?.id;
  const liveProject = live?.projectId;
  useEffect(() => {
    if (!id || !liveProject || !valid || sent.current === shown) return;
    let current = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (!current) return;
        try {
          const s = await api.updatePreview(liveProject, id, shown);
          sent.current = shown;
          if (current) setError(null);
          setLive((l) => (l?.id === id ? { ...l, watching: s.watching } : l));
        } catch (e) {
          if (!current) return;
          const temporary = e instanceof ApiError && ["network", "rate_limited", "unavailable"].includes(e.code);
          if (!failed(e, id) && temporary) again = setTimeout(() => setRetry((n) => n + 1), RETRY_MS);
        }
      });
    }, QUIET_MS);
    return () => {
      current = false;
      clearTimeout(timer);
      clearTimeout(again);
    };
  }, [api, id, liveProject, shown, valid, retry, failed]);

  // Un téléphone regarde-t-il ? Le lien est-il encore bon ?
  useEffect(() => {
    if (!id || !liveProject) return;
    let current = true;
    const timer = setInterval(() => {
      api
        .previewStatus(liveProject, id)
        .then((s) => current && setLive((l) => (l?.id === id ? { ...l, watching: s.watching } : l)))
        .catch((e) => {
          // Une coupure passagère se voit déjà à l'envoi.
          if (current && e instanceof ApiError && e.code !== "network") failed(e, id);
        });
    }, STATUS_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [api, id, liveProject, failed]);

  return { live, opening, error, open, stop };
}
