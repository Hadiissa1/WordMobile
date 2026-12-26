/** Met les photos du dossier dans le projet créé, au moment de l'écrire. */
import type { GeneratedProject } from "../codegen/common";
import { photos, type Photo } from "./folder";

/** Un carré gris : une photo que ce navigateur n'a pas ne doit pas empêcher l'application de se construire. */
const MISSING = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAAAAADhZOFXAAAADklEQVR42mO4CQUMlDEAobE2QfMlDBUAAAAASUVORK5CYII=";
const missing = () => Uint8Array.from(atob(MISSING), (c) => c.charCodeAt(0));

export function withPhotos<P extends GeneratedProject>(project: P, find: (name: string) => Pick<Photo, "bytes"> | null = photos.find): P {
  if (!project.files.some((f) => f.photo)) return project;
  return { ...project, files: project.files.map((f) => (f.photo ? { ...f, bytes: find(f.photo)?.bytes ?? missing() } : f)) };
}

/** Les photos posées dans le design que ce navigateur n'a pas. */
export const missingPhotos = (project: GeneratedProject) => project.files.flatMap((f) => (f.photo && !photos.find(f.photo) ? [f.photo] : []));
