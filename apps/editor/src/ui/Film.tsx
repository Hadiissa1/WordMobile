/**
 * Les vidéos d'explication : la fenêtre qui en joue une avec ses étapes
 * écrites, et le bouton « Voir en vidéo » posé là où l'on se pose la question.
 */
import { useEffect, useRef, useState } from "react";
import { draftName } from "../model/draft";
import { clock, stepsOf, timeOf, VIDEOS, type Video } from "../model/videos";
import { UiIcon } from "./Brand";
import "./film.css";

export function Film({ id, from = 0, onChange, onClose }: { id: Video["id"]; /** Seconde où commencer. */ from?: number; onChange: (id: Video["id"]) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(from);
  const at = VIDEOS.findIndex((v) => v.id === id);
  const video = VIDEOS[at];
  const steps = stepsOf(id);
  const current = steps.filter(([t]) => now >= t - 0.05).length - 1;
  const next = VIDEOS[at + 1];

  // La fenêtre du navigateur garde le clavier et se ferme avec Échap.
  useEffect(() => {
    const el = box.current!;
    if (el.showModal) el.showModal();
    else el.setAttribute("open", "");
    return () => el.close?.();
  }, []);

  const seek = (t: number) => {
    const el = player.current;
    if (!el) return;
    el.currentTime = t;
    setNow(t);
    void el.play()?.catch(() => undefined);
  };
  const change = (to: Video["id"]) => {
    setNow(0);
    onChange(to);
  };

  return (
    <dialog
      className="film"
      ref={box}
      aria-label={video.title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === box.current && onClose()}
      // Les raccourcis du studio (annuler, supprimer…) ne jouent pas derrière la vidéo.
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="film-box">
        <header>
          <div>
            <h2>{video.title}</h2>
            <p>{video.detail}</p>
          </div>
          <button type="button" className="film-close" onClick={onClose} aria-label="Fermer la vidéo">
            ×
          </button>
        </header>
        <video
          key={id}
          ref={player}
          src={`/videos/${id}.mp4`}
          poster={`/videos/${id}.jpg`}
          aria-label={video.title}
          controls
          autoPlay
          playsInline
          onLoadedMetadata={(e) => {
            if (from) e.currentTarget.currentTime = from;
          }}
          onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
        />
        <ol className="film-steps" aria-label="Les étapes">
          {steps.map(([t, text], i) => (
            <li key={t}>
              <button type="button" aria-current={i === current ? "step" : undefined} onClick={() => seek(t)}>
                <span className="film-time">{clock(t)}</span>
                <span>{text}</span>
              </button>
            </li>
          ))}
        </ol>
        <footer>
          <a className="film-go" href={video.go === "espace" ? "/espace" : draftName() ? "/" : "/langage"}>
            Essayer maintenant
          </a>
          {next ? (
            <button type="button" onClick={() => change(next.id)}>
              Suivante : {next.title}
            </button>
          ) : null}
        </footer>
      </div>
    </dialog>
  );
}

/** Un bouton qui ouvre une vidéo à l'endroit où la question se pose. */
export function Watch({ id, label, onWatch }: { id: Video["id"]; /** Ce que la vidéo montre ici. */ label: string; onWatch: (id: Video["id"]) => void }) {
  return (
    <button type="button" className="watch" onClick={() => onWatch(id)}>
      <span className="watch-play">
        <UiIcon name="play" size={14} />
      </span>
      {label}
      <span className="film-time">{timeOf(id)}</span>
    </button>
  );
}
