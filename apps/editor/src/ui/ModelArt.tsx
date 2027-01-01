/**
 * La couverture d'un modèle de départ : deux de ses vrais écrans, avec leurs
 * photos, sur la teinte douce du modèle. Purement décorative.
 */
import { memo } from "react";
import { sampleFor } from "../model/photos";
import { TEMPLATES } from "../model/templates";
import { SampleImage } from "../render/photos";
import { PageThumb } from "./PagesPanel";

/** La teinte du fond, reprise de la maquette « WordMobile Studio » (design/). */
const TINT: Record<string, string> = {
  ecommerce: "#FFDEBA",
  "ai-agent": "#E8DEFF",
  saas: "#D7E8FF",
  social: "#FFDAE4",
  messaging: "#D7E8FF",
  food: "#FFDAE4",
  banking: "#C5F1DE",
  tasks: "#FFDEBA",
  fitness: "#DFF0BE",
  travel: "#C6EEF6",
  learning: "#E3DEFE",
  health: "#C5F1DE",
  music: "#C6EEF6",
  "real-estate": "#FFDEBA",
};

export const ART_IDS = Object.keys(TINT);

const designs = new Map<string, ReturnType<(typeof TEMPLATES)[number]["make"]>>();

function designOf(id: string) {
  const known = designs.get(id);
  if (known) return known;
  const made = TEMPLATES.find((t) => t.id === id)?.make("iphone-15");
  if (made) designs.set(id, made);
  return made;
}

/** `width` : la largeur d'un écran dans la couverture. */
export const ModelArt = memo(function ModelArt({ id, width = 92 }: { id: string; width?: number }) {
  const design = designOf(id);
  if (!design) {
    return (
      <span className="model-art blank" aria-hidden="true">
        ＋
      </span>
    );
  }
  return (
    <span className="model-art" aria-hidden="true" style={{ background: TINT[id] }}>
      {design.screens.slice(0, 2).map((s) => (
        <PageThumb key={s.id} screen={s} tokens={design.tokens} theme="light" width={width} height={Math.round(width * 1.7)} />
      ))}
    </span>
  );
});

/** La photo du produit de la première visite. */
export function ProductPhoto() {
  const sample = sampleFor("Sac en toile");
  return <span className="model-art">{sample ? <SampleImage sample={sample} alt="" /> : null}</span>;
}
