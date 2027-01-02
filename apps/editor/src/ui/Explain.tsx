/**
 * Le petit bouton vidéo d'une étape du travail : il ouvre tout de suite la
 * vidéo de cette étape. Réservé aux étapes nouvelles ; rien dans les parties simples.
 */
import { lazy, Suspense, useState } from "react";
import { timeOf, VIDEOS, type Video } from "../model/videos";
import { UiIcon } from "./Brand";
import "./film.css";

const Film = lazy(() => import("./Film").then((m) => ({ default: m.Film })));

export function Explain({ id, from }: { id: Video["id"]; /** Seconde où cette étape commence. */ from?: number }) {
  const [film, setFilm] = useState<{ id: Video["id"]; from?: number } | null>(null);
  const title = VIDEOS.find((v) => v.id === id)!.title;
  return (
    <>
      <button type="button" className="explain" aria-label={`Voir en vidéo : ${title}`} title={`${title} (${timeOf(id)})`} onClick={() => setFilm({ id, from })}>
        <span className="watch-play">
          <UiIcon name="play" size={11} />
        </span>
        <span>Voir en vidéo</span>
      </button>
      {film ? (
        <Suspense fallback={null}>
          <Film id={film.id} from={film.from} onChange={(next) => setFilm({ id: next })} onClose={() => setFilm(null)} />
        </Suspense>
      ) : null}
    </>
  );
}
