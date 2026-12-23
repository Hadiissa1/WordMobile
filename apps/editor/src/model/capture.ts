/**
 * Étape 16 : préparer une capture à recréer.
 *
 * L'image est redessinée dans le navigateur avant de partir : à la taille que
 * l'IA lit vraiment, en PNG, sans ses métadonnées (lieu, appareil).
 */

/** Plus grand côté envoyé, en pixels : au-delà, l'image coûte plus sans mieux se lire. */
const MAX_SIDE = 1568;
/** Le serveur refuse plus lourd (`MAX_IMAGE_BYTES`). */
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_FILE = 20 * 1024 * 1024;
const MIN_SIDE = 200;
const MAX_RATIO = 4;

/** Message à montrer tel quel. */
export class CaptureError extends Error {}

export interface Capture {
  name: string;
  /** PNG en base64, sans préfixe. */
  data: string;
}

export const captureUrl = (c: Capture) => `data:image/png;base64,${c.data}`;

/** Taille à envoyer, ou une `CaptureError` si l'image ne peut pas être un écran lisible. */
export function sentSize(width: number, height: number): { width: number; height: number } {
  const [small, large] = [Math.min(width, height), Math.max(width, height)];
  if (small < MIN_SIDE) throw new CaptureError(`Image trop petite pour être lue (${MIN_SIDE} pixels de côté au moins).`);
  if (large > small * MAX_RATIO) throw new CaptureError("Image trop allongée : gardez un seul écran à la fois.");
  const k = Math.min(1, MAX_SIDE / large);
  return { width: Math.round(width * k), height: Math.round(height * k) };
}

/** La première image d'un collage ou d'un dépôt. */
export function imageIn(data: DataTransfer | null): File | null {
  return Array.from(data?.files ?? []).find((f) => f.type.startsWith("image/")) ?? null;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new CaptureError("Image illisible."));
    reader.readAsDataURL(blob);
  });
}

export async function readCapture(file: File): Promise<Capture> {
  if (file.size > MAX_FILE) throw new CaptureError("Image trop lourde (20 Mio au plus).");
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new CaptureError("Image illisible : choisissez une capture PNG, JPEG ou WebP.");
  }
  try {
    let { width, height } = sentSize(bmp.width, bmp.height);
    // Une photo d'écran, pleine de grain, pèse bien plus qu'une capture : on réduit jusqu'à la limite.
    for (;;) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new CaptureError("Ce navigateur ne peut pas préparer l'image.");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bmp, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
      if (!blob) throw new CaptureError("Ce navigateur ne peut pas préparer l'image.");
      if (blob.size <= MAX_BYTES) return { name: file.name, data: await toBase64(blob) };
      width = Math.round(width * 0.8);
      height = Math.round(height * 0.8);
    }
  } finally {
    bmp.close();
  }
}
