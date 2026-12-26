/** Les dessins d'exemple dont une application a besoin, écrits dans son langage. */
import { photoSrc, placedPhotos } from "../model/photoFiles";
import { photosIn, type PhotoShape } from "../model/photos";
import type { Design } from "../model/types";
import { dartString, kotlinString, swiftString, tsString } from "./common";

const ABOUT = ["Dessins montrés tant qu'une photo n'a pas d'adresse, choisis d'après sa", "description. Ce fichier ne sert plus dès que vos photos ont la leur."];
const hex = (color: string) => (color.length === 4 ? [...color.slice(1)].map((c) => c + c).join("") : color.slice(1)).toUpperCase();
const file = (...lines: (string | string[])[]) => `${lines.flat().join("\n")}\n`;

export function tsPhotos(design: Design): string {
  const shape = (s: PhotoShape) => `{ ${[`path: ${tsString(s.path)}`, s.fill && `fill: '${s.fill}'`, s.stroke && `stroke: '${s.stroke}'`, s.width && `width: ${s.width}`, s.opacity && `opacity: ${s.opacity}`].filter(Boolean).join(", ")} },`;
  return file(
    "import type { PhotoDrawingData } from './components/PhotoDrawing';", "",
    "/** Vos photos, rangées dans le dossier photos/. */",
    "export const PHOTO_FILES: Record<string, number> = {",
    [...placedPhotos(design).keys()].sort().map((name) => `  '${photoSrc(name)}': require('../${photoSrc(name)}'),`),
    "};", "",
    "/**", ABOUT.map((l) => ` * ${l}`), " */",
    "export const PHOTOS: PhotoDrawingData[] = [",
    photosIn(design).flatMap((p) => ["  {", `    words: /${p.words}/,`, `    sky: ['${p.sky[0]}', '${p.sky[1]}'],`, ...(p.scene ? ["    scene: true,"] : []), "    shapes: [", ...p.shapes.map((s) => `      ${shape(s)}`), "    ],", "  },"]),
    "];",
  );
}

export function dartPhotos(design: Design): string {
  const shape = (s: PhotoShape) => dartString(`<path d="${s.path}"${[["fill", s.fill], ["stroke", s.stroke], ["stroke-width", s.width], ["opacity", s.opacity]].map(([k, v]) => (v === undefined ? "" : ` ${k}="${v}"`)).join("")}/>`);
  const drawn = photosIn(design);
  return file(
    ...(drawn.length ? ["import 'package:material_ui/material_ui.dart';", ""] : []), "import 'widgets/photo_drawing.dart';", "",
    ABOUT.map((l) => `/// ${l}`),
    "const List<PhotoDrawingData> photos = [",
    drawn.flatMap((p) => ["  PhotoDrawingData(", `    words: r'${p.words}',`, `    sky: [Color(0xFF${hex(p.sky[0])}), Color(0xFF${hex(p.sky[1])})],`, ...(p.scene ? ["    scene: true,"] : []), "    shapes: [", ...p.shapes.map((s) => `      ${shape(s)},`), "    ],", "  ),"]),
    "];",
  );
}

export function swiftPhotos(design: Design): string {
  const color = (c: string) => `0x${hex(c)}FF`;
  const shape = (s: PhotoShape) => `PhotoShape(${[`path: ${swiftString(s.path)}`, s.fill && `fill: ${color(s.fill)}`, s.stroke && `stroke: ${color(s.stroke)}`, s.width && `width: ${s.width}`, s.opacity && `opacity: ${s.opacity}`].filter(Boolean).join(", ")}),`;
  return file(
    ABOUT.map((l) => `/// ${l}`),
    "let photos: [PhotoDrawingData] = [",
    photosIn(design).flatMap((p) => ["    PhotoDrawingData(", `        words: ${swiftString(p.words)},`, `        sky: [${p.sky.map(color).join(", ")}],`, ...(p.scene ? ["        scene: true,"] : []), "        shapes: [", ...p.shapes.map((s) => `            ${shape(s)}`), "        ]", "    ),"]),
    "]",
  );
}

export function kotlinPhotos(design: Design): string {
  const color = (c: string) => `Color(0xFF${hex(c)})`;
  const float = (v: number | undefined) => v && `${v}f`;
  const shape = (s: PhotoShape) => `PhotoShape(${[kotlinString(s.path), s.fill && `fill = ${color(s.fill)}`, s.stroke && `stroke = ${color(s.stroke)}`, s.width && `width = ${float(s.width)}`, s.opacity && `opacity = ${float(s.opacity)}`].filter(Boolean).join(", ")}),`;
  const drawn = photosIn(design);
  return file(
    "package com.example.app.data", "",
    ...(drawn.length ? ["import androidx.compose.ui.graphics.Color"] : []), "import com.example.app.components.PhotoDrawingData", ...(drawn.length ? ["import com.example.app.components.PhotoShape"] : []), "",
    "/**", ABOUT.map((l) => ` * ${l}`), " */",
    `val PHOTOS: List<PhotoDrawingData> = listOf(`,
    drawn.flatMap((p) => ["    PhotoDrawingData(", `        words = Regex(${kotlinString(p.words)}),`, `        sky = listOf(${p.sky.map(color).join(", ")}),`, ...(p.scene ? ["        scene = true,"] : []), "        shapes = listOf(", ...p.shapes.map((s) => `            ${shape(s)}`), "        ),", "    ),"]),
    ")",
  );
}
