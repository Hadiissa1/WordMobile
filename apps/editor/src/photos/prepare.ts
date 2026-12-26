/**
 * Une photo choisie sur l'appareil devient une photo du projet : redessinée à
 * la taille d'un téléphone, donc légère et sans ses données cachées (lieu,
 * appareil, date).
 */
import { freeName, plainName } from "../model/photoFiles";
import { MAX_PHOTO_BYTES, MAX_PHOTOS, sha256, type Photo, type PhotoFolder, type PhotoType } from "./folder";

/** Plus grand côté, en pixels : la largeur d'un grand téléphone, avec une marge. */
const MAX_SIDE = 1600;
const MAX_FILE = 40 * 1024 * 1024;

/** Message à montrer tel quel. */
export class PhotoError extends Error {}

/** Ce que le sélecteur de fichiers propose. Un iPhone convertit alors ses HEIC en JPEG. */
export const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif";

const encode = (canvas: HTMLCanvasElement, type: PhotoType, quality: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));

function transparent(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

export async function preparePhoto(file: File): Promise<Omit<Photo, "name">> {
  if (file.size > MAX_FILE) throw new PhotoError(`« ${file.name} » est trop lourde (40 Mo au plus).`);
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new PhotoError(/\.hei[cf]$/i.test(file.name) ? `« ${file.name} » est au format HEIC, que ce navigateur ne sait pas ouvrir. Importez-la depuis l'iPhone, ou enregistrez-la en JPEG.` : `« ${file.name} » n'est pas une image lisible (JPEG, PNG, WebP).`);
  }
  try {
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    let [width, height] = [Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k))];
    for (;;) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PhotoError("Ce navigateur ne peut pas préparer l'image.");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bmp, 0, 0, width, height);
      const type: PhotoType = file.type !== "image/jpeg" && transparent(ctx, width, height) ? "image/png" : "image/jpeg";
      for (const quality of type === "image/png" ? [1] : [0.84, 0.7]) {
        const blob = await encode(canvas, type, quality);
        if (!blob) throw new PhotoError("Ce navigateur ne peut pas préparer l'image.");
        if (blob.size > MAX_PHOTO_BYTES) continue;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return { type, width, height, bytes, sha256: await sha256(bytes) };
      }
      [width, height] = [Math.round(width * 0.8), Math.round(height * 0.8)];
    }
  } finally {
    bmp.close();
  }
}

export interface Imported {
  added: Photo[];
  /** Déjà dans le dossier. */
  same: Photo[];
  problems: string[];
}

export async function importPhotos(folder: PhotoFolder, files: readonly File[], prepare = preparePhoto): Promise<Imported> {
  const out: Imported = { added: [], same: [], problems: [] };
  await folder.ready;
  for (const file of files) {
    if (folder.list().length >= MAX_PHOTOS) {
      out.problems.push(`Le dossier est plein (${MAX_PHOTOS} photos). Retirez celles qui ne servent pas.`);
      break;
    }
    try {
      const made = await prepare(file);
      const there = folder.list().find((p) => p.sha256 === made.sha256);
      if (there) {
        out.same.push(there);
        continue;
      }
      const taken = new Set([...folder.list().map((p) => p.name), ...folder.removed()]);
      const photo: Photo = { ...made, name: freeName(plainName(file.name), made.type === "image/png" ? "png" : "jpg", taken) };
      folder.add(photo);
      out.added.push(photo);
    } catch (e) {
      out.problems.push(e instanceof PhotoError ? e.message : `« ${file.name} » n'a pas pu être importée.`);
    }
  }
  return out;
}
