/** « Voir comment faire » : la vidéo d'un sujet de l'accueil, à l'endroit où l'on en a besoin. */
import { useState } from "react";
import { UiIcon } from "./Brand";

export function HowTo({ video, title, time }: { /** Nom du fichier dans public/videos. */ video: string; title: string; time: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="how-to">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? null : <UiIcon name="play" size={16} />} {open ? "Fermer la vidéo" : `${title} (${time})`}
      </button>
      {open ? <video src={`/videos/${video}.mp4`} poster={`/videos/${video}.jpg`} aria-label={title} controls autoPlay playsInline /> : null}
    </div>
  );
}
