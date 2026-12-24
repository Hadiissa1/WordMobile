// node --test crates/server/contract/check.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as zlib from "node:zlib";
import { compareImages } from "./compare.mjs";
import { readPng } from "./check.mjs";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const CAPTURE = here("../../../demos/react-native/captures/accueil-clair.png");
const DARK = here("../../../demos/react-native/captures/accueil-sombre.png");
const FLUTTER = here("../../../demos/flutter/captures/accueil-clair.png");
const home = readPng(readFileSync(CAPTURE));

/** Copie de l'écran, avec un rectangle repeint par `color(r, v, b, x, y)`. */
function paint(z, color) {
  const data = home.data.slice();
  for (let y = z.y; y < z.y + z.h; y++) {
    for (let x = z.x; x < z.x + z.w; x++) {
      const i = (y * home.width + x) * 4;
      data.set(color(...data.subarray(i, i + 3), x, y), i);
    }
  }
  return { ...home, data };
}
const covers = (a, b) => a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;

test("la même capture est identique, une autre app ne l'est pas", () => {
  assert.deepEqual(compareImages(home, home), { same: true, reason: null, zones: [] });
  assert.equal(compareImages(home, readPng(readFileSync(DARK))).same, false);
  assert.equal(compareImages(home, { ...home, height: home.height - 1 }).reason, "size");
});

test("un lissage un peu différent n'est pas un changement", () => {
  // Chaque pixel mélangé à 20 % avec son voisin, comme un autre rendu des bords.
  const data = home.data.slice();
  for (let i = 0; i + 4 < data.length; i++) if (i % 4 !== 3) data[i] = home.data[i] * 0.8 + home.data[i + 4] * 0.2;
  assert.equal(compareImages(home, { ...home, data }).same, true);
});

test("un petit carré, une teinte et un décalage se voient", () => {
  const dot = { x: 300, y: 700, w: 12, h: 12 };
  const r = compareImages(home, paint(dot, () => [0, 0, 0]));
  assert.equal(r.zones.length, 1);
  assert.ok(covers(r.zones[0], dot) && r.zones[0].w <= 32, JSON.stringify(r.zones));
  // Teinte à peine différente, mais sur une grande surface.
  const tint = paint({ x: 40, y: 200, w: 300, h: 60 }, (a, b, c) => [a, Math.max(0, b - 10), c]);
  assert.equal(compareImages(home, tint).same, false);
  // Tout l'écran descend de trois pixels.
  const moved = home.data.slice();
  moved.copyWithin(home.width * 4 * 3, 0);
  assert.equal(compareImages(home, { ...home, data: moved }).same, false);
});

test("une zone ignorée n'est pas comparée, et seulement elle", () => {
  const dot = { x: 300, y: 700, w: 12, h: 12 };
  const other = { x: 100, y: 1200, w: 20, h: 20 };
  const now = paint(dot, () => [0, 0, 0]);
  assert.equal(compareImages(home, now, [dot]).same, true);
  for (let y = other.y; y < other.y + other.h; y++) now.data.fill(0, (y * home.width + other.x) * 4, (y * home.width + other.x + other.w) * 4);
  const { zones } = compareImages(home, now, [dot]);
  assert.equal(zones.length, 1);
  assert.ok(covers(zones[0], other));
});

/** Petit PNG écrit à la main, pour les formats que l'app ne produit pas. */
function png({ width, height, depth, color, palette, rows }) {
  const chunk = (type, body) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, "latin1");
    body.copy(out, 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([depth, color, 0, 0, 0], 8);
  const raw = Buffer.concat(rows.map((r) => Buffer.from([0, ...r])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), ...(palette ? [chunk("PLTE", Buffer.from(palette))] : []), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

test("lit les autres formats de PNG", () => {
  const rgb = (p) => [...p.data].filter((_, i) => i % 4 !== 3);
  // Palette sur 1 bit : pixels 1, 0, 1.
  assert.deepEqual(rgb(readPng(png({ width: 3, height: 1, depth: 1, color: 3, palette: [1, 2, 3, 9, 8, 7], rows: [[0b10100000]] }))), [9, 8, 7, 1, 2, 3, 9, 8, 7]);
  // Gris sur 4 bits, puis RVB sur 16 bits.
  assert.deepEqual(rgb(readPng(png({ width: 2, height: 1, depth: 4, color: 0, rows: [[0xf0]] }))), [255, 255, 255, 0, 0, 0]);
  assert.deepEqual(rgb(readPng(png({ width: 1, height: 1, depth: 16, color: 2, rows: [[10, 99, 20, 99, 30, 99]] }))), [10, 20, 30]);
  // Transparent : blanc.
  assert.deepEqual(rgb(readPng(png({ width: 1, height: 1, depth: 8, color: 6, rows: [[5, 5, 5, 0]] }))), [255, 255, 255]);
  assert.throws(() => readPng(Buffer.from("pas une image, mais assez long pour en-tête")), /PNG/);
});

test("check.mjs dans un vrai dossier", () => {
  const root = mkdtempSync(join(tmpdir(), "contrat-"));
  const folder = join(root, "wordmobile/contract");
  const captures = join(root, "wordmobile/captures");
  mkdirSync(folder, { recursive: true });
  mkdirSync(captures);
  for (const f of ["check.mjs", "compare.mjs"]) copyFileSync(here(f), join(folder, f));
  copyFileSync(CAPTURE, join(folder, "home.light.png"));
  const sha256 = createHash("sha256").update(readFileSync(CAPTURE)).digest("hex");
  const manifest = { format: "wordmobile-contract/1", screens: [{ screen: "home", name: "Accueil", theme: "light", file: "home.light.png", sha256, ignore: [] }] };
  writeFileSync(join(folder, "contract.json"), JSON.stringify(manifest));
  const run = () => {
    const r = spawnSync(process.execPath, [join(folder, "check.mjs")], { cwd: root, encoding: "utf8" });
    return { code: r.status, out: r.stdout + r.stderr };
  };

  let r = run();
  assert.equal(r.code, 1);
  assert.match(r.out, /pas de capture/);
  const now = join(captures, "home.light.png");
  copyFileSync(CAPTURE, now);
  r = run();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /✓ Accueil \(clair\)/);

  copyFileSync(FLUTTER, now);
  r = run();
  assert.equal(r.code, 1);
  const diff = join(captures, "home.light.diff.png");
  if (/zone\(s\)/.test(r.out)) assert.equal(readPng(readFileSync(diff)).width, home.width);
  else assert.match(r.out, /même appareil/);
  copyFileSync(DARK, now);
  assert.match(run().out, /zone\(s\) ont changé/);
  assert.ok(existsSync(diff));

  // Refaire la référence pour faire passer le test ne marche pas.
  copyFileSync(DARK, join(folder, "home.light.png"));
  r = run();
  assert.equal(r.code, 1);
  assert.match(r.out, /modifiée hors de WordMobile/);
  assert.ok(!existsSync(diff));
  writeFileSync(join(folder, "contract.json"), "{}");
  assert.equal(run().code, 2);
});
