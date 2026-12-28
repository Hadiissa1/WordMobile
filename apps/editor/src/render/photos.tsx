/** Une image, dans l'éditeur et l'aperçu : la photo de la personne, sinon une photo d'exemple. */
import type { ReactNode } from "react";
import { sampleUrl, type SamplePhoto } from "../model/photos";
import { usePhotoUrl } from "../photos/folder";

/** La photo du dossier que désigne `src` ; `children` si elle n'y est pas. */
export function PhotoOr({ src, alt, fit = "cover", children }: { src?: string; alt: string; fit?: "cover" | "contain"; children: ReactNode }) {
  const url = usePhotoUrl(src);
  return url ? <img className="wm-photo wm-own-photo" src={url} alt={alt} draggable={false} style={{ objectFit: fit }} /> : children;
}

/** `lazy` et `sizes="auto"` : le navigateur prend la petite version pour une petite image. */
export function SampleImage({ sample, alt }: { sample: SamplePhoto; alt: string }) {
  return (
    <img
      className="wm-photo wm-sample"
      loading="lazy"
      decoding="async"
      sizes="auto, 160px"
      srcSet={`${sampleUrl(sample.file, true)} 320w, ${sampleUrl(sample.file)} 1000w`}
      src={sampleUrl(sample.file)}
      alt={alt}
      draggable={false}
    />
  );
}
