// Le studio d'après la maquette : scénario guidé, zoom, aperçu plein écran, export.
// Mêmes réglages que editor.e2e.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const SHOTS = process.env.WM_SCREENSHOTS;

test("la boutique de Lina, du langage au brief", { timeout: 60_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });
    const p = await context.newPage();
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    const shot = async (name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });

    await p.goto(`${EDITOR}/langage`);
    await p.getByRole("button", { name: "Scénario guidé" }).click();
    await shot("guide");
    await p.getByRole("button", { name: /^Commencer le scénario/ }).click();
    await p.locator(".badge.ok").waitFor();
    // La police de la maquette est servie par l'éditeur (CSP : font-src 'self').
    assert.equal(await p.evaluate(() => document.fonts.load('600 14px "Inter Variable"').then((f) => f.length > 0)), true);

    // Tout tient dans la fenêtre : aucune colonne ne déborde.
    for (const width of [1440, 1280]) {
      await p.setViewportSize({ width, height: 900 });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `déborde à ${width}`);
      const phone = await p.locator(".phone").boundingBox();
      const dock = await p.locator(".dock").boundingBox();
      assert.ok(phone.y + phone.height <= dock.y, `le téléphone passe sous la barre à ${width}`);
      const coach = await p.locator(".coach").boundingBox();
      assert.ok(coach.x + coach.width <= phone.x && coach.y + coach.height <= dock.y, `la carte du scénario gêne à ${width}`);
    }
    await p.setViewportSize({ width: 1440, height: 900 });

    const button = p.locator('.phone [data-wm-id="ajouter-au-panier"]');
    await button.click();
    await shot("studio");
    await p.getByRole("button", { name: "Appliquer le style proposé" }).click();
    assert.equal(await button.evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(98, 69, 231)");

    // Le zoom agrandit, et la zone du téléphone défile.
    const before = (await p.locator(".phone").boundingBox()).width;
    for (let i = 0; i < 6; i++) await p.getByRole("button", { name: "Agrandir" }).click();
    assert.ok((await p.locator(".phone").boundingBox()).width > before * 1.4);
    assert.equal(await p.locator(".canvas").evaluate((c) => c.scrollHeight > c.clientHeight), true);
    await p.locator(".stage-zoom").getByText("%").click();

    await p.getByRole("button", { name: "Aperçu", exact: true }).click();
    const preview = p.getByRole("region", { name: "Aperçu plein écran" });
    await shot("apercu");
    await preview.locator('.flow-top [data-wm-id="ajouter-au-panier"]').click();
    await preview.locator('[data-flow-screen="cart"]').waitFor();

    await preview.getByRole("button", { name: "Exporter" }).click();
    await p.getByText("Scénario terminé").waitFor();
    await shot("export");
    await p.getByRole("button", { name: "Copier le brief" }).click();
    await p.getByRole("button", { name: "Brief copié ✓" }).waitFor();
    assert.match(await p.evaluate(() => navigator.clipboard.readText()), /Boutique de Lina/);
    const [download] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Télécharger le fichier" }).click()]);
    assert.equal(JSON.parse(await readFile(await download.path(), "utf8")).target, "react-native");
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
