/**
 * Dessins d'exemple à la place d'une photo que le design n'a pas encore :
 * les mêmes dans l'éditeur et dans les applications générées.
 * Choisis d'après la description de l'image ; sans mot connu, l'image garde
 * son cadre et sa description.
 */
import type { Design } from "./types";

export interface PhotoShape {
  /** Tracé SVG. Les bouts et les coins des traits sont ronds. */
  path: string;
  fill?: string;
  stroke?: string;
  /** Épaisseur du trait. */
  width?: number;
  opacity?: number;
}
export interface PhotoDrawing {
  /** Mots reconnus, en minuscules et sans accents : une expression régulière que les quatre langages lisent pareil. */
  words: string;
  /** Dégradé du fond. */
  sky: readonly [string, string];
  /** Le dessin remplit le cadre ; sinon c'est un objet, qui y tient en entier. */
  scene?: true;
  /** Dans un repère de 100 × 100. */
  shapes: readonly PhotoShape[];
}

/** Le premier qui convient est pris. */
export const PHOTOS: readonly PhotoDrawing[] = [
  {
    words: "\\bsac\\b",
    sky: ["#f6e7d3", "#e9cfae"],
    shapes: [
      { path: "M35 42c0-22 30-22 30 0", stroke: "#8a5a2b", width: 4 },
      { path: "M24 40h52l5 42a5 5 0 0 1-5 5H24a5 5 0 0 1-5-5z", fill: "#d9a566" },
      { path: "M24 40h52l1.5 12H22.5z", fill: "#c48c4a" },
      { path: "M44 58h12a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2Z", fill: "#f3d9b1" },
    ],
  },
  {
    words: "basket|sneaker|chaussure",
    sky: ["#e4ecf7", "#c3d4ec"],
    shapes: [
      { path: "M12 60c6 1 14-3 19-12l8-6c5 7 13 12 24 14 14 2 24 4 25 14v4H12z", fill: "#fff" },
      { path: "M12 60c6 1 14-3 19-12l5-4 6 9c-6 9-16 14-30 14z", fill: "#e8edf5" },
      { path: "M10 73h79v5a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z", fill: "#f97316" },
      { path: "M40 52l7-5M46 56l7-5M53 59l6-5", stroke: "#94a3b8", width: 2.5 },
    ],
  },
  {
    words: "montre",
    sky: ["#efe9f7", "#d5c8ea"],
    shapes: [
      { path: "M45 8h10a6 6 0 0 1 6 6v72a6 6 0 0 1 -6 6h-10a6 6 0 0 1 -6 -6v-72a6 6 0 0 1 6 -6Z", fill: "#6b3f2a" },
      { path: "M25 50a25 25 0 1 0 50 0a25 25 0 1 0 -50 0Z", fill: "#d4a94f" },
      { path: "M29 50a21 21 0 1 0 42 0a21 21 0 1 0 -42 0Z", fill: "#fffdf7" },
      { path: "M50 50V36M50 50l9 6", stroke: "#1f2937", width: 2.8 },
    ],
  },
  {
    words: "pull|t-shirt|chemise",
    sky: ["#fbe3e0", "#f3bdb6"],
    shapes: [
      { path: "M36 22l-20 14-6 40 12 3 6-24v31h44V55l6 24 12-3-6-40-20-14c-3 8-25 8-28 0z", fill: "#c2473a" },
      { path: "M28 78h44v8H28zM36 22c3 8 25 8 28 0l4 3c-4 11-32 11-36 0z", fill: "#a13529" },
      { path: "M30 58h4m3 0h4m3 0h4m3 0h4m3 0h4m3 0h4M30 64h4m3 0h4m3 0h4m3 0h4m3 0h4m3 0h4", stroke: "#f6c7c0", width: 2.5 },
    ],
  },
  {
    words: "veste|manteau",
    sky: ["#e3e9f5", "#bccbe6"],
    shapes: [
      { path: "M36 18l-18 12-7 46 12 3 5-26v35h44V53l5 26 12-3-7-46-18-12-14 14z", fill: "#3b5b92" },
      { path: "M36 18l14 14v56M64 18L50 32", stroke: "#e8eefa", width: 2.5 },
    ],
  },
  {
    words: "lampe",
    sky: ["#e2f3ee", "#b9dfd3"],
    shapes: [
      { path: "M50 84L38 48 60 30", stroke: "#1f3b36", width: 4 },
      { path: "M52 20l24 18-8 10-26-16z", fill: "#f2b632" },
      { path: "M30 86a20 5 0 1 0 40 0a20 5 0 1 0 -40 0Z", fill: "#1f3b36" },
    ],
  },
  {
    words: "coussin",
    sky: ["#f3eee6", "#ddd0bd"],
    shapes: [
      { path: "M20 24q30 8 60 0 6 26 0 52-30-8-60 0-6-26 0-52z", fill: "#a9b58f" },
      { path: "M36 28v43M50 29v42M64 28v43", stroke: "#dfe5cf", width: 3 },
    ],
  },
  {
    words: "gourde|bouteille",
    sky: ["#dff1f8", "#b2dcec"],
    shapes: [
      { path: "M44 28h12a9 9 0 0 1 9 9v42a9 9 0 0 1 -9 9h-12a9 9 0 0 1 -9 -9v-42a9 9 0 0 1 9 -9Z", fill: "#1f86ad" },
      { path: "M44 14h12a4 4 0 0 1 4 4v5a4 4 0 0 1 -4 4h-12a4 4 0 0 1 -4 -4v-5a4 4 0 0 1 4 -4Z", fill: "#0f4c63" },
      { path: "M43.5 38h0a2.5 2.5 0 0 1 2.5 2.5v33a2.5 2.5 0 0 1 -2.5 2.5h0a2.5 2.5 0 0 1 -2.5 -2.5v-33a2.5 2.5 0 0 1 2.5 -2.5Z", fill: "#8fd0e8" },
    ],
  },
  {
    words: "tapis",
    sky: ["#e9f5e1", "#c7e3b4"],
    shapes: [
      { path: "M28 42h44a12 12 0 0 1 12 12v0a12 12 0 0 1 -12 12h-44a12 12 0 0 1 -12 -12v0a12 12 0 0 1 12 -12Z", fill: "#5b9a3c" },
      { path: "M16 54a12 12 0 1 0 24 0a12 12 0 1 0 -24 0Z", fill: "#7dbb5c" },
      { path: "M22 54a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#5b9a3c" },
      { path: "M54 42v24M68 42v24", stroke: "#2f5d1c", width: 3.5 },
    ],
  },
  {
    words: "pizza|four a bois",
    sky: ["#ffe6cc", "#ffc58f"],
    shapes: [
      { path: "M12 50a38 38 0 1 0 76 0a38 38 0 1 0 -76 0Z", fill: "#d98a3d" },
      { path: "M18 50a32 32 0 1 0 64 0a32 32 0 1 0 -64 0Z", fill: "#f7c948" },
      { path: "M32 36a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#c8321f" },
      { path: "M56 38a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#c8321f" },
      { path: "M44 54a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#c8321f" },
      { path: "M28 60a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#c8321f" },
      { path: "M60 62a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#c8321f" },
      { path: "M46 40l4-5M58 50l5 2M42 66l5-1", stroke: "#3c7a2c", width: 3 },
    ],
  },
  {
    words: "maki|sushi|ramen",
    sky: ["#e6f0ee", "#bcd8d3"],
    shapes: [
      { path: "M10 72a40 7 0 1 0 80 0a40 7 0 1 0 -80 0Z", fill: "#1f3b36" },
      { path: "M22 46h12a4 4 0 0 1 4 4v16a4 4 0 0 1 -4 4h-12a4 4 0 0 1 -4 -4v-16a4 4 0 0 1 4 -4Z", fill: "#22352f" },
      { path: "M18 46a10 7 0 1 0 20 0a10 7 0 1 0 -20 0Z", fill: "#fff" },
      { path: "M24 46a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z", fill: "#f97352" },
      { path: "M44 46h12a4 4 0 0 1 4 4v16a4 4 0 0 1 -4 4h-12a4 4 0 0 1 -4 -4v-16a4 4 0 0 1 4 -4Z", fill: "#22352f" },
      { path: "M40 46a10 7 0 1 0 20 0a10 7 0 1 0 -20 0Z", fill: "#fff" },
      { path: "M46 46a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z", fill: "#7fb546" },
      { path: "M66 46h12a4 4 0 0 1 4 4v16a4 4 0 0 1 -4 4h-12a4 4 0 0 1 -4 -4v-16a4 4 0 0 1 4 -4Z", fill: "#22352f" },
      { path: "M62 46a10 7 0 1 0 20 0a10 7 0 1 0 -20 0Z", fill: "#fff" },
      { path: "M68 46a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z", fill: "#f2b632" },
      { path: "M20 26l62 6M20 31l62 5", stroke: "#8a5a2b", width: 2.5 },
    ],
  },
  {
    words: "\\bpain\\b",
    sky: ["#fbeedb", "#efd0a2"],
    shapes: [
      { path: "M14 58c0-20 18-26 36-26s36 6 36 26c0 14-10 16-36 16S14 72 14 58z", fill: "#c67f35" },
      { path: "M32 42l6 14M47 39l5 15M62 40l5 15", stroke: "#f5d9ae", width: 5 },
    ],
  },
  {
    words: "gateau|dessert",
    sky: ["#fde7ef", "#f7bfd2"],
    shapes: [
      { path: "M20 52h60v28H20z", fill: "#f4d3a4" },
      { path: "M20 44a6 6 0 0 1 6-6h48a6 6 0 0 1 6 6v14c-5 6-10 6-15 0-5 6-10 6-15 0-5 6-10 6-15 0-5 6-10 6-15 0z", fill: "#e6608a" },
      { path: "M50 38V24", stroke: "#fff", width: 4 },
      { path: "M46 19a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z", fill: "#f2b632" },
    ],
  },
  {
    words: "restaurant|comptoir|cote jardin|\\bplat\\b|burger|salade",
    sky: ["#eaf4df", "#c4dfa9"],
    shapes: [
      { path: "M12 50a38 38 0 1 0 76 0a38 38 0 1 0 -76 0Z", fill: "#fff" },
      { path: "M21 50a29 29 0 1 0 58 0a29 29 0 1 0 -58 0Z", fill: "#eef1ec" },
      { path: "M30 52c0-14 12-20 22-18 12 2 20 10 18 20-2 12-14 16-24 14-10-1-16-6-16-16z", fill: "#6aa84f" },
      { path: "M36 46a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#d8412f" },
      { path: "M52 56a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#d8412f" },
      { path: "M50 40l10 4M40 60l10 2", stroke: "#f2b632", width: 5 },
    ],
  },
  {
    words: "marche",
    sky: ["#fff0d6", "#ffd596"],
    scene: true,
    shapes: [
      { path: "M10 34h80v10H10z", fill: "#fff" },
      { path: "M10 30h10v14a5 5 0 0 1-10 0z", fill: "#d8412f" },
      { path: "M30 30h10v14a5 5 0 0 1-10 0z", fill: "#d8412f" },
      { path: "M50 30h10v14a5 5 0 0 1-10 0z", fill: "#d8412f" },
      { path: "M70 30h10v14a5 5 0 0 1-10 0z", fill: "#d8412f" },
      { path: "M14 46v40M86 46v40", stroke: "#8a5a2b", width: 3 },
      { path: "M10 64h80v22h-80Z", fill: "#a9713b" },
      { path: "M14 61a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#d8412f" },
      { path: "M26 61a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#f2b632" },
      { path: "M38 61a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#6aa84f" },
      { path: "M50 61a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#d8412f" },
      { path: "M62 61a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#f2b632" },
      { path: "M74 61a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z", fill: "#6aa84f" },
    ],
  },
  {
    words: "\\bcarte\\b|\\bplan\\b",
    sky: ["#eef3ea", "#dfe8d8"],
    scene: true,
    shapes: [
      { path: "M-40 70Q20 50 40 74T140 60V100H-40z", fill: "#b9dcef" },
      { path: "M-40 30L140 44M20-10L36 110M78-10L66 110", stroke: "#fff", width: 6 },
      { path: "M28 40l42 4-4 26", stroke: "#6245e7", width: 3.5 },
      { path: "M66 74c-8-10-10-13-10-18a10 10 0 0 1 20 0c0 5-2 8-10 18z", fill: "#d8412f" },
      { path: "M62.5 56a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0Z", fill: "#fff" },
    ],
  },
  {
    words: "appartement|loft|residence|quais",
    sky: ["#dbeafb", "#a9c9ee"],
    scene: true,
    shapes: [
      { path: "M-60 52h50v60h-50Z", fill: "#93a9c4" },
      { path: "M104 46h60v60h-60Z", fill: "#93a9c4" },
      { path: "M16 18h42v84h-42Z", fill: "#f3efe8" },
      { path: "M58 34h30v70h-30Z", fill: "#c9724a" },
      { path: "M24 26h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M24 42h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M24 58h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M24 74h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M36 26h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M36 42h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M36 58h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M36 74h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M47 26h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M47 42h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M47 58h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M47 74h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M65 42h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#ffe7a8" },
      { path: "M65 58h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#ffe7a8" },
      { path: "M65 74h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#ffe7a8" },
      { path: "M77 42h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#ffe7a8" },
      { path: "M77 58h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#ffe7a8" },
      { path: "M77 74h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#ffe7a8" },
      { path: "M-60 92h220v10H-60z", fill: "#5f8f56" },
    ],
  },
  {
    words: "chalet",
    sky: ["#dfeaf6", "#a8c4e2"],
    scene: true,
    shapes: [
      { path: "M-60 66L-20 40 8 58 40 28 74 58 104 38 160 70V100H-60z", fill: "#8fa9c6" },
      { path: "M-60 82Q-10 62 40 78T160 74V100H-60z", fill: "#eef4fa" },
      { path: "M28 56l24-20 24 20v30H28z", fill: "#8a5a2b" },
      { path: "M22 58l30-26 30 26", stroke: "#fff", width: 6 },
      { path: "M39 60h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#ffe7a8" },
      { path: "M59 60h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#ffe7a8" },
      { path: "M10 86l8-26 8 26zM80 86l8-30 8 30z", fill: "#2f6b4f" },
    ],
  },
  {
    words: "maison|villa",
    sky: ["#dff0fb", "#b2daf2"],
    scene: true,
    shapes: [
      { path: "M-60 78q110-14 220 0v24H-60z", fill: "#7dbb5c" },
      { path: "M28 46h46v38h-46Z", fill: "#fbf4ea" },
      { path: "M20 48l31-24 31 24z", fill: "#c9553a" },
      { path: "M46 62h11v22h-11Z", fill: "#7a4a26" },
      { path: "M34 56h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M63 56h5a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1Z", fill: "#7ea6cf" },
      { path: "M81 60a13 13 0 1 0 26 0a13 13 0 1 0 -26 0Z", fill: "#4f9150" },
      { path: "M94 62v24", stroke: "#7a4a26", width: 4 },
    ],
  },
  {
    words: "village",
    sky: ["#ffe9d6", "#ffc9a3"],
    scene: true,
    shapes: [
      { path: "M-60 66L-20 40 8 58 40 28 74 58 104 38 160 70V100H-60z", fill: "#c99a86" },
      { path: "M-60 82Q-10 62 40 78T160 74V100H-60z", fill: "#8fb56e" },
      { path: "M14 66h16v20h-16Z", fill: "#f3dcc0" },
      { path: "M11 66l11-10 11 10z", fill: "#c9553a" },
      { path: "M36 60h16v20h-16Z", fill: "#fff6ea" },
      { path: "M33 60l11-10 11 10z", fill: "#c9553a" },
      { path: "M60 64h16v20h-16Z", fill: "#f3dcc0" },
      { path: "M57 64l11-10 11 10z", fill: "#c9553a" },
      { path: "M80 68h16v20h-16Z", fill: "#fff6ea" },
      { path: "M77 68l11-10 11 10z", fill: "#c9553a" },
    ],
  },
  {
    words: "sejour|salon|logement",
    sky: ["#f5ece1", "#e6d3bd"],
    scene: true,
    shapes: [
      { path: "M-60 80h220v30H-60z", fill: "#c79a6b" },
      { path: "M54 16h32v34h-32Z", fill: "#bfe0f3", stroke: "#fff", width: 3 },
      { path: "M70 16v34M54 33h32", stroke: "#fff", width: 2 },
      { path: "M19 48h42a7 7 0 0 1 7 7v8a7 7 0 0 1 -7 7h-42a7 7 0 0 1 -7 -7v-8a7 7 0 0 1 7 -7Z", fill: "#4f7f86" },
      { path: "M14 60h52a6 6 0 0 1 6 6v6a6 6 0 0 1 -6 6h-52a6 6 0 0 1 -6 -6v-6a6 6 0 0 1 6 -6Z", fill: "#5f969e" },
      { path: "M86 82V62", stroke: "#7a4a26", width: 3 },
      { path: "M86 64c-12-4-10-16-8-18 4 4 8 8 8 18zm0 0c10-4 10-14 8-18-4 4-8 8-8 18z", fill: "#4f9150" },
    ],
  },
  {
    words: "phare",
    sky: ["#ffe3cf", "#f7ad9c"],
    scene: true,
    shapes: [
      { path: "M13 30a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z", fill: "#fff4cf" },
      { path: "M-60 72h220v30H-60z", fill: "#3f7fa6" },
      { path: "M46 78l4-46h12l4 46z", fill: "#fff" },
      { path: "M48.7 48h14.6l1 11H47.7z", fill: "#d8412f" },
      { path: "M48 23h16v10h-16Z", fill: "#f2b632" },
      { path: "M46 24l10-9 10 9z", fill: "#d8412f" },
      { path: "M30 86q26-18 56 0z", fill: "#5d5148" },
    ],
  },
  {
    words: "plage|\\bport\\b|maree|large|ete\\b",
    sky: ["#cdeefb", "#8fd3ee"],
    scene: true,
    shapes: [
      { path: "M67 22a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z", fill: "#fff4cf" },
      { path: "M-60 46h220v30H-60z", fill: "#2f9ac4" },
      { path: "M-60 56q14-5 28 0t28 0 28 0 28 0 28 0 28 0 28 0", stroke: "#bfe8f7", width: 2 },
      { path: "M-60 74q110-14 220 2v30H-60z", fill: "#f4dcab" },
      { path: "M36 50h26l-5 8H41zM49 48V26l14 20z", fill: "#fff" },
    ],
  },
  {
    words: "\\blac\\b|riviere|voyage",
    sky: ["#ffe2c7", "#f9b9a3"],
    scene: true,
    shapes: [
      { path: "M57 30a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z", fill: "#fff4cf" },
      { path: "M-60 60L-22 30 8 54 38 22 70 54 104 32 160 62z", fill: "#6f7fa8" },
      { path: "M38 22l10 10-6 3-4-3-6 4-4-4z", fill: "#fff" },
      { path: "M-60 58h220v44H-60z", fill: "#5a93b8" },
      { path: "M20 70h34M50 78h40M8 86h30", stroke: "#cfe6f2", width: 2.5 },
    ],
  },
  {
    words: "foret|jardin",
    sky: ["#e3f3dc", "#a9d49a"],
    scene: true,
    shapes: [
      { path: "M-60 82q110-12 220 0v20H-60z", fill: "#5f9a4c" },
      { path: "M-30 86L-17 34l13 52z", fill: "#3f8560" },
      { path: "M-8 86L5 26l13 60z", fill: "#2f6b4f" },
      { path: "M18 86L31 30l13 56z", fill: "#3f8560" },
      { path: "M42 86L55 18l13 68z", fill: "#2f6b4f" },
      { path: "M66 86L79 28l13 58z", fill: "#3f8560" },
      { path: "M90 86L103 22l13 64z", fill: "#2f6b4f" },
      { path: "M116 86L129 32l13 54z", fill: "#3f8560" },
    ],
  },
  {
    words: "colline|randonnee",
    sky: ["#dff0fb", "#b8dcf0"],
    scene: true,
    shapes: [
      { path: "M15 24a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z", fill: "#fff4cf" },
      { path: "M-60 66L-20 40 8 58 40 28 74 58 104 38 160 70V100H-60z", fill: "#8fb0a3" },
      { path: "M-60 82Q-10 62 40 78T160 74V100H-60z", fill: "#6aa84f" },
      { path: "M44 100q-6-12 8-18t4-12", stroke: "#f0ddb4", width: 4 },
    ],
  },
  {
    words: "\\bchat\\b",
    sky: ["#fdeedd", "#f8cfa2"],
    shapes: [
      { path: "M26 44L24 18l18 12h16l18-12-2 26q8 40-24 42-32-2-24-42z", fill: "#e08a3c" },
      { path: "M36 50a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z", fill: "#1f2937" },
      { path: "M56 50a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z", fill: "#1f2937" },
      { path: "M46 60h8l-4 4zM50 64q-4 6-9 3M50 64q4 6 9 3", fill: "#b4532a", stroke: "#b4532a", width: 2 },
    ],
  },
  {
    words: "velo",
    sky: ["#e6eefb", "#bfd2f2"],
    shapes: [
      { path: "M9 62a17 17 0 1 0 34 0a17 17 0 1 0 -34 0Z", stroke: "#1f2937", width: 4 },
      { path: "M57 62a17 17 0 1 0 34 0a17 17 0 1 0 -34 0Z", stroke: "#1f2937", width: 4 },
      { path: "M26 62l14-26h24L50 62H26zM40 36l10 26M74 62L62 28h9M34 34h12", stroke: "#d8412f", width: 4 },
    ],
  },
  {
    words: "concert|minuit",
    sky: ["#3b2a78", "#120b2e"],
    scene: true,
    shapes: [
      { path: "M20 0L-14 100H26zM80 0L74 100h40zM50 0L30 100h40z", fill: "#b18cff", opacity: 0.35 },
      { path: "M-60 88q8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0v20H-60z", fill: "#080414" },
      { path: "M39 34a11 11 0 1 0 22 0a11 11 0 1 0 -22 0Z", fill: "#ffd9f0", opacity: 0.8 },
    ],
  },
  {
    words: "pochette",
    sky: ["#f7b7d2", "#7a5cff"],
    scene: true,
    shapes: [
      { path: "M20 50a30 30 0 1 0 60 0a30 30 0 1 0 -60 0Z", fill: "#ffe08a" },
      { path: "M-40 62q22-14 45 0t45 0 45 0 45 0v40H-40z", fill: "#4326c9", opacity: 0.75 },
    ],
  },
  {
    words: "haut du corps|cardio|pompes|squats",
    sky: ["#e4f2d3", "#b5d98b"],
    shapes: [
      { path: "M26 50h48", stroke: "#1f2937", width: 6 },
      { path: "M18 30h4a4 4 0 0 1 4 4v32a4 4 0 0 1 -4 4h-4a4 4 0 0 1 -4 -4v-32a4 4 0 0 1 4 -4Z", fill: "#20633e" },
      { path: "M78 30h4a4 4 0 0 1 4 4v32a4 4 0 0 1 -4 4h-4a4 4 0 0 1 -4 -4v-32a4 4 0 0 1 4 -4Z", fill: "#20633e" },
      { path: "M8 38h2a3 3 0 0 1 3 3v18a3 3 0 0 1 -3 3h-2a3 3 0 0 1 -3 -3v-18a3 3 0 0 1 3 -3Z", fill: "#3f8f5f" },
      { path: "M90 38h2a3 3 0 0 1 3 3v18a3 3 0 0 1 -3 3h-2a3 3 0 0 1 -3 -3v-18a3 3 0 0 1 3 -3Z", fill: "#3f8f5f" },
    ],
  },
  {
    words: "etirement|yoga",
    sky: ["#fbe6ef", "#e6b8d2"],
    shapes: [
      { path: "M41 22a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z", fill: "#8a4b2f" },
      { path: "M50 34v26M50 40L28 54M50 40l22 14", stroke: "#6245e7", width: 8 },
      { path: "M50 62L24 74h30M50 62l26 12H46", stroke: "#2b2450", width: 8 },
    ],
  },
  {
    words: "cours|lecon",
    sky: ["#ffeec9", "#ffd07a"],
    shapes: [
      { path: "M50 30C40 22 26 22 14 26v48c12-4 26-4 36 4 10-8 24-8 36-4V26c-12-4-26-4-36 4z", fill: "#fff" },
      { path: "M50 30v48", stroke: "#d9b36a", width: 3 },
      { path: "M22 38c8-2 14-1 20 2M22 48c8-2 14-1 20 2M78 38c-8-2-14-1-20 2M78 48c-8-2-14-1-20 2", stroke: "#6245e7", width: 3 },
    ],
  },
];

const KNOWN = PHOTOS.map((p) => new RegExp(p.words));
const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Le dessin qui correspond à la description, sinon rien. */
export function drawingFor(alt: string): PhotoDrawing | null {
  const words = plain(alt);
  return PHOTOS[KNOWN.findIndex((k) => k.test(words))] ?? null;
}

/** Les dessins dont l'application a besoin : ceux que ses textes peuvent appeler (description d'une image, nom d'un article). */
export function photosIn(design: Design): PhotoDrawing[] {
  const used = new Set<PhotoDrawing | null>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") used.add(drawingFor(value));
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(design.screens);
  return PHOTOS.filter((p) => used.has(p));
}
