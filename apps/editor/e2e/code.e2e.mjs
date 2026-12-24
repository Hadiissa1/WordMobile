// Essai de bout en bout du code en direct : un bouton ajouté à l'écran arrive
// dans le code au même moment, et dans le dossier relié. Voir
// docs/41-code-en-direct.md.
//
//   WM_EDITOR_URL, CHROMIUM_PATH, WM_SCREENSHOTS : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const SHOTS = process.env.WM_SCREENSHOTS;

async function openShop(browser, language) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const problems = [];
  p.on("pageerror", (e) => problems.push(e.message));
  p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await p.goto(EDITOR);
  await p.getByText(language, { exact: true }).first().click();
  await p.getByText(/E-commerce/).first().click();
  await p.getByRole("button", { name: "Commencer", exact: true }).click();
  await p.waitForSelector(".badge.ok");
  return { p, problems, pane: p.getByRole("region", { name: "Code de l'application" }) };
}
const file = (pane) => pane.getByLabel("Fichier").inputValue();
/** Ajoute un bouton après la bannière, avec la palette. */
async function addButton(p) {
  await p.locator('.canvas [data-wm-id="banniere-promotionnelle"]').click({ position: { x: 8, y: 8 } });
  await p.getByRole("tab", { name: "Composants" }).click();
  await p.locator(".palette-search").fill("bouton principal");
  await p.locator(".left button").filter({ hasText: "Bouton principal" }).click();
}

test("un bouton ajouté à l'écran est ajouté au code", { timeout: 90_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const { p, problems, pane } = await openShop(browser, "Flutter");
    assert.equal(await file(pane), "lib/screens/home_screen.dart");
    const count = () => pane.locator("pre").innerText().then((t) => t.match(/AppButton\(/g).length);
    const before = await count();

    await addButton(p);
    await pane.locator(".code-line.picked", { hasText: "'Continuer'" }).waitFor();
    assert.equal(await count(), before + 1);
    // Seules les lignes du bouton sont signalées, et on les voit.
    const [fresh, picked] = [await pane.locator(".fresh").allInnerTexts(), await pane.locator(".picked").allInnerTexts()];
    assert.deepEqual(fresh, picked);
    assert.match(fresh[0], /AppButton\(/);
    assert.ok(await pane.locator(".picked").first().isVisible());

    await p.getByLabel("Libellé").fill("J'achète");
    await pane.locator(".code-line", { hasText: "'J\\'achète'" }).waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/code-en-direct.png` });

    // Dans l'autre sens : une ligne de code choisit l'élément.
    await pane.locator(".code-line", { hasText: "'Voir les offres'" }).click();
    await p.locator('.canvas [data-wm-id="voir-les-offres"].wm-selected').waitFor();

    // Annuler retire le bouton du code.
    while (await p.getByRole("button", { name: "Annuler (Ctrl+Z)" }).isEnabled()) await p.getByRole("button", { name: "Annuler (Ctrl+Z)" }).click();
    await p.waitForFunction(() => !/achète|Continuer/.test(document.querySelector(".code-pane pre")?.textContent ?? ""));
    assert.equal(await count(), before);

    // L'écran ouvert est le fichier ouvert.
    await p.getByRole("navigation", { name: "Écrans" }).getByRole("button", { name: "Panier" }).click();
    await p.waitForFunction(() => document.querySelector(".code-pane select")?.value === "lib/screens/cart_screen.dart");

    await pane.getByRole("button", { name: "Masquer le code" }).click();
    assert.equal(await pane.count(), 0);
    await p.reload();
    await p.waitForSelector(".badge.ok");
    assert.equal(await pane.count(), 0, "le choix est gardé");
    // Trois vues : le téléphone, le code, les deux.
    const see = (name) => p.getByRole("group", { name: "Vue" }).getByRole("button", { name }).click();
    const phone = p.locator('.canvas [data-wm-id="page"]');
    await see("Code");
    await pane.waitFor();
    assert.equal(await phone.count(), 0);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/vue-code.png` });
    // Le code seul se modifie aussi : une ligne choisie, un réglage changé.
    await pane.locator(".code-line", { hasText: "'Voir les offres'" }).click();
    await p.getByLabel("Libellé").fill("Tout voir ici");
    await pane.locator(".code-line", { hasText: "'Tout voir ici'" }).waitFor();
    await see("Les deux");
    await phone.waitFor();
    await pane.waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/vue-deux.png` });
    // Petite fenêtre : l'un sous l'autre, tous les deux visibles.
    await p.setViewportSize({ width: 1100, height: 800 });
    const [top, bottom] = [await p.locator(".stage-main").boundingBox(), await pane.boundingBox()];
    assert.ok(top.height > 200 && bottom.y >= top.y + top.height - 1 && bottom.height > 200);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/vue-petite.png` });
    await p.setViewportSize({ width: 1440, height: 900 });
    await see("Téléphone");
    await phone.waitFor();
    assert.equal(await pane.count(), 0);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/vue-telephone.png` });
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});

test("le projet se télécharge et s'écrit dans un dossier à chaque changement", { timeout: 90_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const { p, problems, pane } = await openShop(browser, "React Native");
    const [download] = await Promise.all([p.waitForEvent("download"), pane.getByRole("button", { name: "Télécharger le projet" }).click()]);
    assert.equal(download.suggestedFilename(), "ma-boutique.zip");
    const zip = await readFile(await download.path());
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    assert.ok(zip.includes("ma-boutique/src/screens/HomeScreen.tsx"));

    // Un vrai dossier du navigateur, à la place de celui que la personne choisirait.
    await p.evaluate(() => {
      window.showDirectoryPicker = () => navigator.storage.getDirectory();
    });
    await p.getByRole("group", { name: "Vue" }).getByRole("button", { name: "Téléphone" }).click();
    await p.getByRole("group", { name: "Vue" }).getByRole("button", { name: "Les deux" }).click();
    await pane.getByRole("button", { name: "Relier un dossier" }).click();
    await pane.getByText("● À jour").waitFor();
    const read = (path) =>
      p.evaluate(async (parts) => {
        let dir = await navigator.storage.getDirectory();
        for (const d of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(d);
        return (await (await dir.getFileHandle(parts.at(-1))).getFile()).text();
      }, path.split("/"));
    assert.match(await read("package.json"), /"expo"/);
    assert.doesNotMatch(await read("src/screens/HomeScreen.tsx"), /Continuer/);

    await addButton(p);
    await pane.locator(".code-line", { hasText: "Continuer" }).waitFor();
    for (let i = 0; i < 40 && !/Continuer/.test(await read("src/screens/HomeScreen.tsx")); i++) await p.waitForTimeout(100);
    assert.match(await read("src/screens/HomeScreen.tsx"), /<Button[^>]*Continuer/);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/code-dossier.png` });
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});

for (const [language, home] of [
  ["SwiftUI", "App/Screens/HomeScreen.swift"],
  ["Jetpack Compose", "app/src/main/kotlin/com/example/"],
]) {
  test(`le bouton arrive aussi dans le code ${language}`, { timeout: 60_000 }, async () => {
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try {
      const { p, problems, pane } = await openShop(browser, language);
      assert.ok((await file(pane)).startsWith(home), await file(pane));
      await addButton(p);
      await pane.locator(".code-line.picked", { hasText: '"Continuer"' }).first().waitFor();
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/code-${language.toLowerCase().replace(" ", "-")}.png` });
      assert.deepEqual(problems, []);
    } finally {
      await browser.close();
    }
  });
}

test("sans générateur pour la techno, l'éditeur le dit et montre les autres", { timeout: 60_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const { p, problems, pane } = await openShop(browser, "Ionic / Capacitor");
    await pane.getByText(/n'écrit pas encore le code Ionic/).waitFor();
    await pane.getByRole("button", { name: "Flutter" }).click();
    assert.equal(await file(pane), "lib/screens/home_screen.dart");
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
