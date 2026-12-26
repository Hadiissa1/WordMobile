/**
 * La page `/telephone` (étape 11), ouverte par le QR code : le design en
 * taille réelle (1 point = 1 pixel CSS), ses liens et ses animations. Elle
 * suit l'éditeur, sans compte, et peut lui envoyer des demandes s'il les
 * accepte (étape 18). Le secret est après `#` dans l'adresse.
 */
import { useEffect, useMemo, useState } from "react";
import { ApiClient, ApiError, type PreviewWatched } from "../api/client";
import { DEVICES, type Design } from "../model/types";
import { placedPhotos } from "../model/photoFiles";
import { PhotoFolder, ShownPhotos } from "../photos/folder";
import { readPhoto } from "../photos/online";
import { FlowLayers } from "./FlowLayers";
import { PhoneAsk } from "./PhoneAsk";
import { useFlow } from "./useFlow";

const POLL_MS = 1000;
const MAX_WAIT_MS = 15_000;

type Shown = PreviewWatched & { document: Design };

/** Lit l'aperçu tant que la page est visible. */
function useWatched(api: ApiClient) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [state, setState] = useState<"ok" | "lost" | "ended">("ok");
  useEffect(() => {
    let alive = true;
    let busy = false;
    let wait = POLL_MS;
    let known: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      if (busy || !alive || document.visibilityState === "hidden") return;
      busy = true;
      clearTimeout(timer);
      try {
        const w = await api.watchPreview(known);
        if (!alive) return;
        if (w.document) {
          known = w.revision;
          setShown(w as Shown);
        } else {
          // Même design ; seule la demande en cours a pu avancer.
          setShown((s) =>
            s && (s.accepts_requests !== w.accepts_requests || s.request_id !== w.request_id || s.request_status !== w.request_status || s.request_message !== w.request_message)
              ? { ...s, accepts_requests: w.accepts_requests, request_id: w.request_id, request_status: w.request_status, request_message: w.request_message }
              : s,
          );
        }
        setState("ok");
        wait = POLL_MS;
      } catch (e) {
        if (!alive) return;
        if (e instanceof ApiError && e.code === "preview_ended") {
          alive = false;
          return setState("ended");
        }
        setState("lost");
        wait = Math.min(MAX_WAIT_MS, Math.max(wait * 2, ((e as ApiError).retryAfter ?? 0) * 1000));
      } finally {
        busy = false;
      }
      timer = setTimeout(read, wait);
    };
    void read();
    // Le téléphone se rallume : on relit tout de suite.
    document.addEventListener("visibilitychange", read);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [api]);
  return { shown, state };
}

const PHOTO_TRIES = 6;

/** Les photos de l'écran montré. L'éditeur les envoie juste après le design : une absente est redemandée. */
function useWatchedPhotos(api: ApiClient, design: Design | undefined): PhotoFolder {
  const folder = useMemo(() => new PhotoFolder(false), [api]);
  useEffect(() => {
    if (!design) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async (tries: number) => {
      const missing = [...placedPhotos(design).keys()].filter((n) => !folder.find(n));
      for (const name of missing) {
        try {
          const photo = await readPhoto(await api.watchedPhoto(name), { name, width: 0, height: 0 });
          if (!alive) return;
          folder.add(photo);
        } catch {
          if (!alive) return;
        }
      }
      if (tries > 1 && missing.some((n) => !folder.find(n))) timer = setTimeout(() => void read(tries - 1), 2000);
    };
    void read(PHOTO_TRIES);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [api, design, folder]);
  return folder;
}

export function PhonePage({ secret, apiUrl = import.meta.env.VITE_API_URL || "http://127.0.0.1:8080", fetchImpl }: { secret: string; apiUrl?: string; fetchImpl?: typeof fetch }) {
  const api = useMemo(() => new ApiClient(apiUrl, async () => secret, fetchImpl), [apiUrl, secret, fetchImpl]);
  const { shown, state } = useWatched(api);
  const folder = useWatchedPhotos(api, shown?.document);
  if (state === "ended") {
    return (
      <main className="phone-message">
        <h1>Aperçu terminé</h1>
        <p>Ce lien a expiré ou a été arrêté. Dans l'éditeur WordMobile, ouvrez « Sur téléphone » et visez le nouveau QR code.</p>
      </main>
    );
  }
  return (
    <ShownPhotos.Provider value={folder}>
      {shown ? (
        <Stage api={api} shown={shown} />
      ) : (
        <main className="phone-message">
          <p>Chargement de l'aperçu…</p>
        </main>
      )}
      {state === "lost" ? (
        <p className="phone-lost" role="status">
          Connexion perdue, nouvel essai…
        </p>
      ) : null}
    </ShownPhotos.Provider>
  );
}

function useWindowSize() {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const read = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return size;
}

function Stage({ api, shown }: { api: ApiClient; shown: Shown }) {
  const { document: design, screen_id, theme } = shown;
  // L'écran ouvert dans l'éditeur, ou celui choisi ici ; le dernier choix gagne.
  const [start, setStart] = useState({ asked: screen_id, id: screen_id });
  if (start.asked !== screen_id) setStart({ asked: screen_id, id: screen_id });
  const flow = useFlow(design, design.screens.find((s) => s.id === start.id) ?? design.screens[0], true);
  const [menu, setMenu] = useState(false);
  const [whole, setWhole] = useState(false);
  const window_ = useWindowSize();
  const device = DEVICES[flow.current.device] ?? DEVICES["iphone-15"];

  useEffect(() => {
    document.title = `${design.project} — aperçu WordMobile`;
  }, [design.project]);
  useEffect(() => {
    // Safari n'applique l'effet au toucher (:active) que si la page écoute les touchers.
    const listen = () => undefined;
    document.addEventListener("touchstart", listen, { passive: true });
    return () => document.removeEventListener("touchstart", listen);
  }, []);

  const scale = Math.min(window_.width / device.width, window_.height / device.height);
  const run = (f: () => void) => () => {
    f();
    setMenu(false);
  };
  return (
    <main className="phone-page">
      <div
        className={`phone-stage${flow.hint ? " flow-hint" : ""}`}
        data-theme={theme}
        style={whole ? { width: device.width, height: device.height, transform: `translate(-50%, -50%) scale(${scale})`, top: "50%", left: "50%" } : { width: "100%", height: "100%" }}
        onClick={flow.miss}
      >
        <FlowLayers state={flow} design={design} theme={theme} />
      </div>
      {flow.message ? (
        <p className="phone-lost" role="status">
          {flow.message}
        </p>
      ) : null}
      <button type="button" className="phone-menu-button" aria-label="Menu de l'aperçu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
        ⋮
      </button>
      <PhoneAsk api={api} watched={shown} screen={flow.current} />
      {menu ? (
        <div className="phone-sheet-backdrop" role="presentation" onClick={() => setMenu(false)}>
          <div className="phone-sheet" role="dialog" aria-modal="true" aria-label="Menu de l'aperçu" onClick={(e) => e.stopPropagation()}>
            <button type="button" disabled={flow.flow.stack.length < 2} onClick={run(() => flow.follow(null, {}))}>
              ← Écran précédent
            </button>
            <button type="button" onClick={run(() => setWhole(!whole))}>
              {whole ? "Taille réelle" : `Écran entier, réduit (${device.label})`}
            </button>
            {document.fullscreenEnabled ? (
              <button type="button" onClick={run(() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined))}>
                {document.fullscreenElement ? "Quitter le plein écran" : "Plein écran"}
              </button>
            ) : null}
            {shown.accepts_requests ? null : <p className="muted small">Pour demander un changement à voix haute, cochez « Accepter les demandes de ce téléphone » à côté du QR code, dans l'éditeur.</p>}
            <h2>Écrans</h2>
            {design.screens.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-current={s.id === flow.current.id ? "page" : undefined}
                onClick={run(() => {
                  setStart({ asked: screen_id, id: s.id });
                  if (s.id === start.id) flow.restart();
                })}
              >
                {s.name}
              </button>
            ))}
            <button type="button" className="phone-sheet-close" onClick={() => setMenu(false)}>
              Fermer
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}
