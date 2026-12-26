/** Prendre une photo du dossier, puis la poser à l'endroit exact choisi sur l'écran. */
import { useCallback, useEffect, useState } from "react";
import { altOf, freeName, photoName, photoSrc, placedPhotos, placePhoto, renamePhoto, type PhotoTarget } from "../model/photoFiles";
import { findById, updateElement } from "../model/tree";
import { DEVICES, type Design, type Element, type Screen } from "../model/types";
import type { Place } from "../model/zone";
import { photos } from "../photos/folder";
import { importPhotos } from "../photos/prepare";
import { shownName } from "./zone";

export interface PhotoPlacing {
  held: string | null;
  waiting: { text: string; own: boolean } | null;
  busy: boolean;
  add: (files: File[]) => Promise<void>;
  pick: (name: string) => void;
  /** Pose la photo tenue, ou celle glissée ; `null` : on y renonce. */
  put: (target: PhotoTarget | null, dropped?: string | File[]) => void;
  /** La prochaine photo choisie ira dans cette image. */
  chooseFor: (id: string) => void;
  clear: (id: string) => void;
  cancel: () => void;
  rename: (name: string, to: string) => void;
  remove: (name: string) => void;
}

export function usePhotoPlacing({ design, screen, selected, place, commit, setRoot, say, onHold }: {
  design: Design;
  screen: Screen | undefined;
  selected: string | null;
  /** La place « + ici » déjà choisie. */
  place: Place | null;
  commit: (design: Design) => void;
  setRoot: (root: Element, mergeKey?: string, select?: string | null) => void;
  say: (text: string, failed?: boolean) => void;
  /** Une photo est prise : le téléphone doit être visible. */
  onHold: () => void;
}): PhotoPlacing {
  const [held, setHeld] = useState<string | null>(null);
  const [wanted, setWanted] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Annuler et Rétablir changent les photos posées : le dossier suit.
  useEffect(() => photos.revive(placedPhotos(design)), [design]);

  // Un autre élément choisi : l'image n'attend plus.
  const image = wanted && wanted === selected && screen ? findById(screen.root, wanted) : null;
  const goal = image?.type === "image" ? image : null;

  const lay = useCallback(
    (name: string, target: PhotoTarget) => {
      const photo = photos.find(name);
      if (!photo || !screen) return;
      const room = (DEVICES[screen.device] ?? DEVICES["iphone-15"]).width - 40;
      const r = placePhoto(screen.root, design.tokens, photo, target, room);
      if (!r) return say("Cet endroit n'existe plus : choisissez-en un autre.", true);
      setRoot(r.root, undefined, r.id);
      setHeld(null);
      setWanted(null);
      say(target.kind === "replace" ? "Photo mise dans l'image." : "Photo posée. Sa taille et son cadrage se règlent dans Style.");
    },
    [design.tokens, screen, setRoot, say],
  );

  const add = async (files: File[]) => {
    setBusy(true);
    try {
      const { added, same, problems } = await importPhotos(photos, files);
      const [n, m] = [added.length, same.length];
      const said = [n ? `${n} photo${n > 1 ? "s" : ""} dans le dossier.` : "", m ? (m > 1 ? `${m} y étaient déjà.` : `« ${same[0].name} » y était déjà.`) : "", ...problems].filter(Boolean).join(" ");
      say(said, !n && !m);
      // Une seule photo, et une place qui l'attend : elle y va.
      const [only] = added.length ? added : same;
      if (n + m === 1 && goal) lay(only.name, { kind: "replace", id: goal.id });
      else if (n + m === 1 && place) lay(only.name, { kind: "place", place });
    } finally {
      setBusy(false);
    }
  };

  const pick = (name: string) => {
    if (goal) return lay(name, { kind: "replace", id: goal.id });
    if (place) return lay(name, { kind: "place", place });
    setHeld(held === name ? null : name);
    if (held !== name) {
      say("");
      onHold();
    }
  };

  const put = (target: PhotoTarget | null, dropped?: string | File[]) => {
    if (!target) return setHeld(null);
    if (Array.isArray(dropped)) {
      setBusy(true);
      void importPhotos(photos, dropped)
        .then(({ added, same, problems }) => {
          const first = added[0] ?? same[0];
          if (first) lay(first.name, target);
          if (problems.length) say(problems.join(" "), true);
          else if (added.length > 1) say(`La première photo est posée. Les ${added.length} sont dans le dossier « Photos ».`);
        })
        .finally(() => setBusy(false));
      return;
    }
    const name = dropped ?? held;
    if (name) lay(name, target);
  };

  const waiting = goal ? { text: `Choisissez la photo pour « ${shownName(goal) === goal.id ? goal.alt : shownName(goal)} ».`, own: true } : place ? { text: "Choisissez la photo à mettre à la place « + ici ».", own: false } : null;

  return {
    held, waiting, busy, add, pick, put,
    chooseFor: (id) => {
      setHeld(null);
      setWanted(id);
    },
    clear: (id) => screen && setRoot(updateElement(screen.root, id, { src: undefined })),
    cancel: () => {
      setHeld(null);
      setWanted(null);
    },
    rename: (name, to) => {
      const kind = to.endsWith(".png") ? "png" : "jpg";
      const free = freeName(to, kind, new Set([...photos.list().map((p) => p.name), ...photos.removed()].filter((n) => n !== name)));
      photos.rename(name, free);
      commit(renameAlt(renamePhoto(design, name, free), name, free));
      if (held === name) setHeld(free);
    },
    remove: (name) => {
      const n = placedPhotos(design).get(name) ?? 0;
      photos.remove(name);
      if (held === name) setHeld(null);
      const next = renamePhoto(design, name, null);
      if (next !== design) commit(next);
      say(n ? `Photo retirée du dossier et de ${n > 1 ? `${n} endroits` : "l'écran"}. Annuler avec Ctrl+Z.` : "Photo retirée du dossier.");
    },
  };
}

/** La description écrite d'après l'ancien nom suit le nouveau ; celle de la personne reste. */
function renameAlt(design: Design, from: string, to: string): Design {
  const [old, next] = [altOf(from), altOf(to)];
  if (old === next) return design;
  const change = (el: Element): Element => {
    if (el.type === "image") return photoName(el.src) && el.src === photoSrc(to) && el.alt === old ? { ...el, alt: next } : el;
    return "children" in el && el.children ? ({ ...el, children: el.children.map(change) } as Element) : el;
  };
  return { ...design, screens: design.screens.map((s) => ({ ...s, root: change(s.root) })) };
}
