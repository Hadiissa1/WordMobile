/**
 * L'adresse suit la page ouverte : le choix du langage, les modèles, le
 * scénario et le catalogue ont chacun la leur. On peut l'envoyer, et le bouton « Précédent »
 * du navigateur marche.
 */
import { useEffect, useRef } from "react";

export type Place = "studio" | "language" | "model" | "guide" | "catalog";

const PATHS: Record<Place, string> = { studio: "/", language: "/langage", model: "/modeles", guide: "/scenario", catalog: "/catalogue" };

export function placeAt(pathname = window.location.pathname): Place {
  const path = pathname.replace(/\/+$/, "") || "/";
  return (Object.keys(PATHS) as Place[]).find((p) => PATHS[p] === path) ?? "studio";
}

/** `onVisit` : la personne arrive sur une autre adresse (Précédent, Suivant). */
export function usePlace(place: Place, onVisit: (place: Place) => void): void {
  const first = useRef(true);
  useEffect(() => {
    const opening = first.current;
    first.current = false;
    if (window.location.pathname === PATHS[place]) return;
    // À l'ouverture, on garde la fin de l'adresse : le retour de connexion s'y trouve.
    if (opening) window.history.replaceState(null, "", PATHS[place] + window.location.search + window.location.hash);
    else window.history.pushState(null, "", PATHS[place]);
  }, [place]);

  const visit = useRef(onVisit);
  visit.current = onVisit;
  useEffect(() => {
    const back = () => visit.current(placeAt());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
}
