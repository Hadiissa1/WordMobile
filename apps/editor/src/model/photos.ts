/**
 * Photos d'exemple à la place de celles que le design n'a pas encore : les
 * mêmes dans l'éditeur et dans les applications générées. Choisies d'après la
 * description de l'image ; sans mot connu, l'image garde son cadre et sa
 * description. Auteurs et licences : `public/exemples/credits.json` (docs/60).
 */
import { placedPhotos } from "./photoFiles";
import type { Design } from "./types";

export interface SamplePhoto {
  /** Mots reconnus, en minuscules et sans accents : une expression régulière que les quatre langages lisent pareil. */
  words: string;
  /** Nom du fichier dans le dossier « photos » de l'application créée. */
  file: string;
}

const sample = (file: string, words: string): SamplePhoto => ({ words, file: `exemple-${file}.jpg` });

/** La première qui convient est prise : les mots les plus précis d'abord. */
export const PHOTOS: readonly SamplePhoto[] = [
  sample("sac", "\\bsac\\b"),
  sample("baskets", "basket|sneaker|chaussure"),
  sample("montre", "montre"),
  sample("pull", "pull|t-shirt|chemise"),
  sample("veste", "veste|manteau"),
  sample("lampe", "lampe"),
  sample("coussin", "coussin"),
  sample("gourde", "gourde|bouteille"),
  sample("tapis", "tapis"),
  sample("pizza", "pizza|four a bois"),
  sample("maki", "maki|sushi|ramen"),
  sample("pain", "\\bpain\\b"),
  sample("gateau", "gateau|dessert"),
  sample("terrasse", "cote jardin|terrasse"),
  sample("plat", "\\bplat\\b|burger|salade"),
  sample("restaurant", "restaurant|comptoir"),
  sample("marche", "marche"),
  sample("plan", "\\bcarte\\b|\\bplan\\b"),
  sample("residence", "residence"),
  sample("loft", "loft"),
  sample("appartement", "appartement|quais"),
  sample("chalet", "chalet"),
  sample("maison-port", "maison du port"),
  sample("maison", "maison|villa\\b"),
  sample("village", "village"),
  sample("sejour", "sejour|salon|logement"),
  sample("phare", "phare"),
  sample("maree", "maree"),
  sample("large", "grand large"),
  sample("ete", "plein ete"),
  sample("plage", "plage|\\bport\\b|\\bmer\\b"),
  sample("lac", "\\blac\\b"),
  sample("riviere", "riviere"),
  sample("voyage", "voyage"),
  sample("foret", "foret"),
  sample("jardin", "jardin"),
  sample("randonnee", "randonnee"),
  sample("colline", "colline"),
  sample("chat", "\\bchat\\b"),
  sample("velo", "velo"),
  sample("concert", "concert"),
  sample("ville-nuit", "minuit"),
  sample("disque", "pochette"),
  sample("pompes", "pompes"),
  sample("squats", "squats"),
  sample("cardio", "cardio"),
  sample("musculation", "haut du corps|musculation"),
  sample("etirement", "etirement|yoga"),
  sample("espagnol", "espagnol"),
  sample("lecon", "cours|lecon"),
];

const KNOWN = PHOTOS.map((p) => new RegExp(p.words));
const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** La photo qui correspond à la description, sinon rien. */
export function sampleFor(alt: string): SamplePhoto | null {
  const words = plain(alt);
  return PHOTOS[KNOWN.findIndex((k) => k.test(words))] ?? null;
}

/** Les photos d'exemple dont l'application a besoin : celles que ses textes peuvent appeler (description d'une image, nom d'un article). */
export function samplesIn(design: Design): SamplePhoto[] {
  const used = new Set<SamplePhoto | null>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") used.add(sampleFor(value));
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(design.screens);
  // Une photo de la personne au même nom garde sa place.
  const own = placedPhotos(design);
  return PHOTOS.filter((p) => used.has(p) && !own.has(p.file));
}

const FOLDER = "/exemples/";
/** Où l'éditeur prend une photo d'exemple ; `small` : 320 pixels, pour les vignettes. */
export const sampleUrl = (file: string, small = false) => `${FOLDER}${small ? "petit/" : ""}${file.replace(/^exemple-/, "")}`;
