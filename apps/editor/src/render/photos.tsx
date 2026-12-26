/** Une image, dans l'éditeur et l'aperçu : la photo de la personne, sinon un dessin d'exemple. */
import type { ReactNode } from "react";
import type { PhotoDrawing as Drawing } from "../model/photos";
import { usePhotoUrl } from "../photos/folder";

/** La photo du dossier que désigne `src` ; `children` si elle n'y est pas. */
export function PhotoOr({ src, alt, fit = "cover", children }: { src?: string; alt: string; fit?: "cover" | "contain"; children: ReactNode }) {
  const url = usePhotoUrl(src);
  return url ? <img className="wm-photo wm-own-photo" src={url} alt={alt} draggable={false} style={{ objectFit: fit }} /> : children;
}

export function PhotoDrawing({ drawing, alt }: { drawing: Drawing; alt: string }) {
  return (
    <svg className="wm-photo" role="img" aria-label={alt} style={{ background: `linear-gradient(150deg, ${drawing.sky[0]}, ${drawing.sky[1]})` }} viewBox={drawing.scene ? "0 0 100 100" : "-8 -8 116 116"} preserveAspectRatio={drawing.scene ? "xMidYMid slice" : "xMidYMid meet"} strokeLinecap="round" strokeLinejoin="round">
      <title>{alt}</title>
      {drawing.shapes.map((s, i) => (
        <path key={i} d={s.path} fill={s.fill ?? "none"} stroke={s.stroke} strokeWidth={s.width} opacity={s.opacity} />
      ))}
    </svg>
  );
}
