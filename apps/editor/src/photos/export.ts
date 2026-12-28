/** Met les photos dans le projet créé, au moment de l'écrire. */
import type { GeneratedProject } from "../codegen/common";
import { sampleUrl } from "../model/photos";
import { photos, type Photo } from "./folder";

/** Un carré gris : une photo que ce navigateur n'a pas ne doit pas empêcher l'application de se construire. */
const MISSING = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAAAAADhZOFXAAAADklEQVR42mO4CQUMlDEAobE2QfMlDBUAAAAASUVORK5CYII=";
const missing = () => Uint8Array.from(atob(MISSING), (c) => c.charCodeAt(0));

type Bytes = Uint8Array<ArrayBuffer>;
const fetched = new Map<string, Promise<Bytes>>();

/** Une photo d'exemple, prise une fois sur le site. */
function fetchSample(name: string): Promise<Bytes> {
  let bytes = fetched.get(name);
  if (!bytes) {
    bytes = fetch(sampleUrl(name)).then(async (res) => {
      // Une page à la place de l'image : le site répond ainsi pour un fichier absent.
      if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) throw new Error(`photo d'exemple absente : ${name}`);
      return new Uint8Array(await res.arrayBuffer());
    });
    bytes.catch(() => fetched.delete(name));
    fetched.set(name, bytes);
  }
  return bytes;
}

export async function withPhotos<P extends GeneratedProject>(project: P, find: (name: string) => Pick<Photo, "bytes"> | null = photos.find, sample: (name: string) => Promise<Bytes> = fetchSample): Promise<P> {
  if (!project.files.some((f) => f.photo)) return project;
  const files = project.files.map(async (f) => {
    if (!f.photo) return f;
    return { ...f, bytes: f.sample ? await sample(f.photo).catch(missing) : (find(f.photo)?.bytes ?? missing()) };
  });
  return { ...project, files: await Promise.all(files) };
}

/** Les photos posées dans le design que ce navigateur n'a pas. */
export const missingPhotos = (project: GeneratedProject) => project.files.flatMap((f) => (f.photo && !f.sample && !photos.find(f.photo) ? [f.photo] : []));
