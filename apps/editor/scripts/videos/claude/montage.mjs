// Monte une vidéo dessinée par un film.html, image par image, puis le son.
//   node montage.mjs <dossier des prises> <vidéo.mp4> [instant...]
// Le film est celui d'à côté (« Travailler avec Claude »), ou FILM=../github/film.html.
// Avec des instants (en secondes), ne rend que ces images, pour vérifier.
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const [from, to, ...only] = process.argv.slice(2);
if (!from || !to) throw new Error("Usage : node montage.mjs <prises> <vidéo.mp4> [instant...]");
const FPS = 30;
const here = path.dirname(fileURLToPath(import.meta.url));
const takes = path.resolve(from);
const boxes = JSON.parse(await readFile(path.join(takes, "prises.json"), "utf8"));
const work = await mkdtemp(path.join(os.tmpdir(), "montage-"));
// Un navigateur par image en cours : un onglet caché ne se dessine plus.
const browsers = [];

async function stage() {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  browsers.push(browser);
  const page = await browser.newPage({ viewport: { width: 1920, height: 1200 } });
  page.on("pageerror", (e) => { throw e; });
  await page.addInitScript(([b, d]) => Object.assign(window, { PRISES: b, DOSSIER: d }), [boxes, pathToFileURL(takes).href]);
  await page.goto(pathToFileURL(path.resolve(process.env.FILM ?? path.join(here, "film.html"))).href);
  await page.evaluate(() => window.ready);
  return page;
}
const draw = async (page, t, file) => {
  await page.evaluate((t) => window.render(t), t);
  await page.screenshot({ path: file, type: "jpeg", quality: 95 });
};
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status) throw new Error(`${cmd} : ${r.status}`);
};

if (only.length) {
  await mkdir(to, { recursive: true });
  const page = await stage();
  for (const t of only) await draw(page, Number(t), path.join(to, `${Number(t).toFixed(2).padStart(6, "0")}.jpg`));
} else {
  const pages = await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, stage));
  const sound = await pages[0].evaluate(() => window.SON);
  const count = Math.round(sound.seconds * FPS);
  let next = 0;
  await Promise.all(pages.map(async (page) => {
    for (let i = next++; i < count; i = next++) {
      await draw(page, i / FPS, path.join(work, `${String(i).padStart(5, "0")}.jpg`));
      if (i % 300 === 0) console.log(`${i} / ${count}`);
    }
  }));
  await writeFile(path.join(work, "son.json"), JSON.stringify(sound));
  const wav = path.join(work, "son.wav");
  run("python3", [path.join(here, "..", "son.py"), path.join(work, "son.json"), wav]);
  run("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(work, "%05d.jpg"), "-i", wav, "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", to]);
  console.log(`${to} : ${sound.seconds.toFixed(0)} s`);
}
await Promise.all(browsers.map((b) => b.close()));
await rm(work, { recursive: true });
