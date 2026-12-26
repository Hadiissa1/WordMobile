/** Les photos d'un projet en ligne : lues à l'ouverture, envoyées à l'enregistrement. */
import type { ApiClient } from "../api/client";
import { photoName, photoSrc } from "../model/photoFiles";
import { sha256, type Photo, type PhotoFolder } from "./folder";

/** Une photo lue sur le serveur ; son vrai format se lit dans ses premiers octets. */
export async function readPhoto(blob: Blob, about: { name: string; width: number; height: number; sha256?: string }): Promise<Photo> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { ...about, type: bytes[0] === 0x89 ? "image/png" : "image/jpeg", bytes, sha256: about.sha256 ?? (await sha256(bytes)) };
}

/** Quelques envois à la fois : ni un par un, ni tous ensemble. */
async function each<T>(items: readonly T[], run: (item: T) => Promise<void>, lanes = 4): Promise<number> {
  const left = [...items];
  let failed = 0;
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let item = left.shift(); item !== undefined; item = left.shift()) await run(item).catch(() => void failed++);
    }),
  );
  return failed;
}

/** Remplit le dossier avec les photos du projet, sauf si un autre projet a été ouvert entre-temps. Rend le nombre de photos manquées. */
export async function loadPhotos(api: ApiClient, projectId: string, folder: PhotoFolder, still: () => boolean): Promise<number> {
  const list = (await api.photos(projectId)).filter((p) => photoName(photoSrc(p.name)));
  return each(list, async ({ name, width, height, sha256: sha }) => {
    if (!still() || folder.find(name)?.sha256 === sha) return;
    const photo = await readPhoto(await api.photo(projectId, name), { name, width, height, sha256: sha });
    if (still() && !folder.find(name) && !folder.removed().has(name)) folder.add(photo);
  });
}

/** Envoie ce que le serveur n'a pas. `remove` : il oublie aussi ce qui a été retiré d'ici. */
export async function sendPhotos(api: ApiClient, projectId: string, folder: PhotoFolder, remove: boolean): Promise<void> {
  const [mine, gone] = [folder.list(), folder.removed()];
  if (!mine.length && !gone.size) return;
  const there = new Map((await api.photos(projectId)).map((p) => [p.name, p.sha256]));
  // D'abord les retraits : ils font de la place.
  if (remove) for (const name of gone) if (there.has(name) && !folder.find(name)) await api.deletePhoto(projectId, name);
  for (const p of mine) if (there.get(p.name) !== p.sha256) await api.savePhoto(projectId, p);
}
