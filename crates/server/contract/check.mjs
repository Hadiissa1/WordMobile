#!/usr/bin/env node
// Contrat de design WordMobile : vérifie que les écrans validés n'ont pas
// changé. Fichier fourni par WordMobile (get_design_contract), à ne pas modifier.
//
//   node wordmobile/contract/check.mjs [dossier des captures]
//
// Pour chaque écran de contract.json, la capture du même nom (par défaut dans
// wordmobile/captures/) est comparée à l'image de référence voisine. Une image
// <nom>.diff.png montre ce qui a changé. Sans dépendance, Node 18 ou plus.
//
// Sortie : 0 tout est identique, 1 un écran a changé ou manque, 2 mauvais usage.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as zlib from "node:zlib";
import { compareImages } from "./compare.mjs";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_SIDE = 4096;
/** Octets utiles par pixel, selon le type de couleur du PNG. */
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** Lit un PNG en RVBA, 8 bits par canal. Le fond transparent devient blanc. */
export function readPng(file) {
  if (file.length < 33 || !file.subarray(0, 8).equals(SIGNATURE)) throw new Error("ce n'est pas une image PNG");
  let head;
  let palette;
  let alpha;
  const parts = [];
  for (let at = 8; at + 12 <= file.length; ) {
    const length = file.readUInt32BE(at);
    const type = file.toString("latin1", at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (body.length !== length) throw new Error("PNG coupé");
    if (type === "IHDR") head = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12] };
    else if (type === "PLTE") palette = body;
    else if (type === "tRNS") alpha = body;
    else if (type === "IDAT") parts.push(body);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  const channels = head && CHANNELS[head.color];
  if (!channels || ![1, 2, 4, 8, 16].includes(head.depth) || (head.color === 3 && !palette)) throw new Error("PNG illisible");
  if (head.interlace) throw new Error("PNG entrelacé : enregistrez-le sans entrelacement");
  const { width, height, depth, color } = head;
  if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) throw new Error(`image trop grande (${MAX_SIDE} pixels de côté au plus)`);

  const stride = Math.ceil((width * channels * depth) / 8);
  const step = Math.max(1, (channels * depth) >> 3);
  const raw = zlib.inflateSync(Buffer.concat(parts), { maxOutputLength: (stride + 1) * height + 1 });
  if (raw.length < (stride + 1) * height) throw new Error("PNG incomplet");
  const data = new Uint8Array(width * height * 4);
  let before = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    const line = raw.subarray(start + 1, start + 1 + stride);
    for (let i = 0; i < stride; i++) {
      const left = i >= step ? line[i - step] : 0;
      const up = before[i];
      const corner = i >= step ? before[i - step] : 0;
      if (filter === 1) line[i] += left;
      else if (filter === 2) line[i] += up;
      else if (filter === 3) line[i] += (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [pl, pu, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        line[i] += pl <= pu && pl <= pc ? left : pu <= pc ? up : corner;
      } else if (filter !== 0) throw new Error("PNG illisible");
    }
    before = line;
    // Valeur d'un canal ; en 16 bits, l'octet de poids fort suffit.
    const value = (n) => {
      if (depth === 8) return line[n];
      if (depth === 16) return line[n * 2];
      return (line[(n * depth) >> 3] >> (8 - depth - ((n * depth) & 7))) & ((1 << depth) - 1);
    };
    const full = depth < 8 && color === 0 ? 255 / ((1 << depth) - 1) : 1;
    for (let x = 0; x < width; x++) {
      let [r, g, b, a] = [0, 0, 0, 255];
      if (color === 3) {
        const n = value(x);
        [r, g, b, a] = [palette[n * 3] ?? 0, palette[n * 3 + 1] ?? 0, palette[n * 3 + 2] ?? 0, alpha?.[n] ?? 255];
      } else if (color === 0 || color === 4) {
        r = g = b = value(x * channels) * full;
        if (color === 4) a = value(x * channels + 1);
      } else {
        [r, g, b] = [value(x * channels), value(x * channels + 1), value(x * channels + 2)];
        if (color === 6) a = value(x * channels + 3);
      }
      const at = (y * width + x) * 4;
      const over = (c) => Math.round((c * a + 255 * (255 - a)) / 255);
      data[at] = over(r);
      data[at + 1] = over(g);
      data[at + 2] = over(b);
      data[at + 3] = 255;
    }
  }
  return { width, height, data };
}

/** Somme de contrôle d'un PNG ; `zlib.crc32` n'existe pas avant Node 20.15. */
function crc32(bytes) {
  if (zlib.crc32) return zlib.crc32(bytes);
  let c = ~0;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
}

function writePng({ width, height, data }) {
  const chunk = (type, body) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, "latin1");
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return Buffer.concat([SIGNATURE, chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

/** La capture, pâlie, avec un cadre rouge autour de chaque changement. */
function picture(capture, zones) {
  const { width, height } = capture;
  const data = capture.data.map((v, i) => (i % 4 === 3 ? 255 : 255 - ((255 - v) >> 1)));
  for (const z of zones) {
    for (let y = z.y; y < z.y + z.h; y++) {
      for (let x = z.x; x < z.x + z.w; x++) {
        const i = (y * width + x) * 4;
        const edge = x < z.x + 3 || x >= z.x + z.w - 3 || y < z.y + 3 || y >= z.y + z.h - 3;
        data.set(edge ? [220, 38, 38] : capture.data.subarray(i, i + 3), i);
      }
    }
  }
  return { width, height, data };
}

/** Vérifie un dossier de contrat ; renvoie une ligne de résultat par écran. */
export function checkContract(folder, captures) {
  const contract = JSON.parse(readFileSync(join(folder, "contract.json"), "utf8"));
  if (contract.format !== "wordmobile-contract/1" || !Array.isArray(contract.screens)) throw new Error("contract.json illisible : redemandez le contrat avec get_design_contract");
  return contract.screens.map((s) => {
    const name = `${s.name} (${s.theme === "dark" ? "sombre" : "clair"})`;
    const fail = (why) => ({ name, ok: false, why });
    if (basename(s.file) !== s.file) return fail("nom de fichier refusé");
    const reference = join(folder, s.file);
    const file = join(captures, s.file);
    const diff = file.replace(/\.png$/, ".diff.png");
    rmSync(diff, { force: true });
    if (!existsSync(reference)) return fail(`référence ${s.file} absente : redemandez le contrat avec get_design_contract`);
    const bytes = readFileSync(reference);
    // Une référence refaite ici ferait passer n'importe quel écran.
    if (createHash("sha256").update(bytes).digest("hex") !== s.sha256) return fail(`référence ${s.file} modifiée hors de WordMobile : redemandez le contrat avec get_design_contract`);
    if (!existsSync(file)) return fail(`pas de capture ${file}`);
    try {
      const wanted = readPng(bytes);
      const capture = readPng(readFileSync(file));
      const { same, reason, zones } = compareImages(wanted, capture, s.ignore);
      if (same) return { name, ok: true };
      if (reason === "size") return fail(`capture de ${capture.width} x ${capture.height} pixels, référence de ${wanted.width} x ${wanted.height} : reprenez-la sur le même appareil`);
      writeFileSync(diff, writePng(picture(capture, zones)));
      const where = zones.slice(0, 10).map((z) => `${z.w} x ${z.h} à (${z.x}, ${z.y})`);
      return fail(`${zones.length} zone(s) ont changé, en pixels : ${where.join(" ; ")}${zones.length > 10 ? " ; …" : ""}. Voir ${diff}`);
    } catch (e) {
      return fail(e.message);
    }
  });
}

function main() {
  const folder = dirname(fileURLToPath(import.meta.url));
  const args = process.argv.slice(2);
  if (args.length > 1 || args[0]?.startsWith("-")) {
    console.error("Usage : node check.mjs [dossier des captures]");
    return 2;
  }
  let results;
  try {
    results = checkContract(folder, resolve(args[0] ?? join(folder, "..", "captures")));
  } catch (e) {
    console.error(`Contrat de design : ${e.message}`);
    return 2;
  }
  for (const r of results) console.log(r.ok ? `✓ ${r.name}` : `✗ ${r.name} : ${r.why}`);
  const broken = results.filter((r) => !r.ok).length;
  if (!broken) console.log(`Contrat de design respecté : ${results.length} écran(s) validé(s).`);
  else console.log(`Contrat de design non respecté : ${broken} écran(s) sur ${results.length}. Corrigez le code, pas la référence. Si le changement est voulu, envoyez la capture à WordMobile : seule la personne peut la valider.`);
  return broken ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
