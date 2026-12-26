/**
 * Le dossier « photos » du projet ouvert (docs/56) : les images de la personne,
 * gardées dans ce navigateur à côté du brouillon. Un projet en ligne les a
 * aussi sur le serveur ; `useOnlinePhotos` fait passer de l'un à l'autre.
 */
import { createContext, useContext, useSyncExternalStore } from "react";
import { photoName, photoSrc } from "../model/photoFiles";

export type PhotoType = "image/jpeg" | "image/png";
export interface Photo {
  name: string;
  type: PhotoType;
  width: number;
  height: number;
  bytes: Uint8Array<ArrayBuffer>;
  /** Empreinte : deux fois la même photo se reconnaît. */
  sha256: string;
}

/** Mêmes limites que le serveur (`routes/photos.rs`). */
export const MAX_PHOTOS = 40;
export const MAX_PHOTO_BYTES = 1024 * 1024;

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

const GONE_KEY = "wordmobile.photos.gone";
const STORE = "photos";

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("wordmobile", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: "name" });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

export class PhotoFolder {
  private photos: readonly Photo[] = [];
  /** Retirées pendant cette visite : Annuler les ramène. */
  private trash = new Map<string, Photo>();
  private urls = new WeakMap<Photo, string>();
  private listeners = new Set<() => void>();
  /** Retirées d'ici, peut-être encore en ligne. */
  private gone = new Set<string>();
  private writing: Promise<void> = Promise.resolve();
  /** Vrai si la personne a changé le dossier avant la fin de la première lecture. */
  private touched = false;
  /** Faux si ce navigateur refuse de garder les photos (navigation privée, place pleine). */
  kept = true;

  /** Remplace `list` par ce que la dernière visite a laissé. */
  readonly ready: Promise<void>;

  constructor(private readonly stored = typeof indexedDB !== "undefined") {
    this.ready = this.stored ? this.read() : Promise.resolve();
  }

  private async read() {
    try {
      this.gone = new Set(JSON.parse(localStorage.getItem(GONE_KEY) ?? "[]") as string[]);
      const db = await database();
      const found = await new Promise<Photo[]>((resolve, reject) => {
        const all = db.transaction(STORE).objectStore(STORE).getAll();
        all.onsuccess = () => resolve(all.result as Photo[]);
        all.onerror = () => reject(all.error);
      });
      db.close();
      if (this.touched) return;
      this.photos = found.filter((p) => photoName(photoSrc(p.name)) && p.bytes instanceof Uint8Array);
      this.tell();
    } catch {
      this.kept = false;
    }
  }

  private tell() {
    this.listeners.forEach((f) => f());
  }

  private set(next: readonly Photo[]) {
    this.touched = true;
    const before = this.photos;
    this.photos = next;
    this.tell();
    if (!this.stored) return;
    const [old, now] = [new Set(before), new Set(next)];
    const names = new Set(next.map((p) => p.name));
    this.writing = this.writing.then(async () => {
      try {
        localStorage.setItem(GONE_KEY, JSON.stringify([...this.gone]));
        const db = await database();
        await new Promise<void>((resolve, reject) => {
          const change = db.transaction(STORE, "readwrite");
          for (const p of old) if (!names.has(p.name)) change.objectStore(STORE).delete(p.name);
          for (const p of now) if (!old.has(p)) change.objectStore(STORE).put(p);
          change.oncomplete = () => resolve();
          change.onerror = change.onabort = () => reject(change.error);
        });
        db.close();
      } catch {
        this.kept = false;
        this.tell();
      }
    });
  }

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  };
  /** Toujours le même tableau tant que rien ne change. */
  list = () => this.photos;
  find = (name: string) => this.photos.find((p) => p.name === name) ?? null;
  removed = (): ReadonlySet<string> => this.gone;

  add(...more: Photo[]) {
    const names = new Set(more.map((p) => p.name));
    names.forEach((n) => this.gone.delete(n));
    this.set([...this.photos.filter((p) => !names.has(p.name)), ...more]);
  }

  remove(name: string) {
    const photo = this.find(name);
    if (!photo) return;
    this.trash.set(name, photo);
    this.gone.add(name);
    this.set(this.photos.filter((p) => p !== photo));
  }

  rename(name: string, to: string) {
    const photo = this.find(name);
    if (!photo || this.find(to)) return;
    this.trash.set(name, photo);
    this.gone.add(name);
    this.gone.delete(to);
    this.set(this.photos.map((p) => (p === photo ? { ...p, name: to } : p)));
  }

  /** Un autre projet est ouvert : ses photos, et rien de l'ancien. */
  open(photos: readonly Photo[]) {
    this.trash.clear();
    this.gone.clear();
    this.set(photos);
  }

  /** Annuler a remis une photo retirée dans le design : elle revient dans le dossier. */
  revive(placed: ReadonlyMap<string, number>) {
    const back = [...placed.keys()].filter((n) => !this.find(n) && this.trash.has(n)).map((n) => this.trash.get(n)!);
    if (!back.length) return;
    const same = new Set(back.map((p) => p.sha256));
    // Un changement de nom annulé : le nouveau nom s'en va.
    const extra = this.photos.filter((p) => same.has(p.sha256) && !placed.has(p.name));
    for (const p of extra) {
      this.trash.set(p.name, p);
      this.gone.add(p.name);
    }
    back.forEach((p) => this.gone.delete(p.name));
    this.set([...this.photos.filter((p) => !extra.includes(p)), ...back]);
  }

  /** L'image à montrer dans la page. En `data:` : la règle de sécurité du site n'en accepte pas d'autres. */
  url(photo: Photo): string {
    let url = this.urls.get(photo);
    if (!url) {
      let text = "";
      for (let i = 0; i < photo.bytes.length; i += 0x8000) text += String.fromCharCode(...photo.bytes.subarray(i, i + 0x8000));
      this.urls.set(photo, (url = `data:${photo.type};base64,${btoa(text)}`));
    }
    return url;
  }
}

export const photos = new PhotoFolder();

/** Le dossier que montre la page : celui du projet ouvert, ou celui reçu par un téléphone. */
export const ShownPhotos = createContext(photos);

export const usePhotos = (folder: PhotoFolder = photos) => useSyncExternalStore(folder.subscribe, folder.list, folder.list);

/** L'adresse de la photo que désigne `src`, si elle est dans le dossier. */
export function usePhotoUrl(src: string | undefined): string | null {
  const folder = useContext(ShownPhotos);
  usePhotos(folder);
  const name = photoName(src);
  const photo = name && folder.find(name);
  return photo ? folder.url(photo) : null;
}
