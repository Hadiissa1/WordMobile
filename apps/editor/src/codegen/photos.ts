/** Les photos d'exemple dont une application a besoin, dans son langage. */
import { photoSrc, placedPhotos } from "../model/photoFiles";
import { samplesIn } from "../model/photos";
import type { Design } from "../model/types";
import { dartString, kotlinString, swiftString } from "./common";

const ABOUT = ["Photos d'exemple, choisies d'après la description d'une image qui n'a pas", "encore la sienne. Ce fichier ne sert plus dès que vos photos ont leur place."];
const file = (...lines: (string | string[])[]) => `${lines.flat().join("\n")}\n`;

export function tsPhotos(design: Design): string {
  const samples = samplesIn(design);
  const names = [...placedPhotos(design).keys(), ...samples.map((p) => p.file)].sort();
  return file(
    "/** Les images du dossier photos/. */",
    "export const PHOTO_FILES: Record<string, number> = {",
    names.map((name) => `  '${photoSrc(name)}': require('../${photoSrc(name)}'),`),
    "};", "",
    "/**", ABOUT.map((l) => ` * ${l}`), " */",
    "const SAMPLES: { words: RegExp; src: string }[] = [",
    samples.map((p) => `  { words: /${p.words}/, src: '${photoSrc(p.file)}' },`),
    "];", "",
    "/** La photo d'exemple qui correspond à la description d'une image. */",
    "export function sampleFor(alt: string): string | undefined {",
    "  const words = alt.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');",
    "  return SAMPLES.find((p) => p.words.test(words))?.src;",
    "}",
  );
}

export function dartPhotos(design: Design): string {
  return file(
    ABOUT.map((l) => `/// ${l}`),
    "const Map<String, String> samples = {",
    samplesIn(design).map((p) => `  r'${p.words}': ${dartString(photoSrc(p.file))},`),
    "};",
  );
}

export function swiftPhotos(design: Design): string {
  return file(
    ABOUT.map((l) => `/// ${l}`),
    "let samples: [(words: String, src: String)] = [",
    samplesIn(design).map((p) => `    (${swiftString(p.words)}, ${swiftString(photoSrc(p.file))}),`),
    "]",
  );
}

export function kotlinPhotos(design: Design): string {
  return file(
    "package com.example.app.data", "",
    "/**", ABOUT.map((l) => ` * ${l}`), " */",
    "val SAMPLES: List<Pair<Regex, String>> = listOf(",
    samplesIn(design).map((p) => `    Regex(${kotlinString(p.words)}) to ${kotlinString(photoSrc(p.file))},`),
    ")",
  );
}
