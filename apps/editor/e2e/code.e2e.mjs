// Essai de bout en bout du code en direct : un bouton ajouté à l'écran arrive
// dans le code au même moment, et dans le dossier relié. Voir
// docs/41-code-en-direct.md.
//
//   WM_TOKEN : jeton wm_ d'un compte, pour l'essai en ligne
//   WM_EDITOR_URL, CHROMIUM_PATH, WM_SCREENSHOTS : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const SHOTS = process.env.WM_SCREENSHOTS;
const TOKEN = process.env.WM_TOKEN;

async function openShop(browser, language) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const problems = [];
  p.on("pageerror", (e) => problems.push(e.message));
  p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await p.goto(`${EDITOR}/langage`);
  await p.getByText(language, { exact: true }).first().click();
  await p.getByText(/E-commerce/).first().click();
  await p.getByRole("button", { name: "Commencer", exact: true }).click();
  await p.waitForSelector(".badge.ok");
  return { p, problems, pane: p.getByRole("region", { name: "Code de l'application" }) };
}
/** Le champ où l'on écrit est posé sur les lignes : on clique à travers. */
const OVER = { force: true };
const file = (pane) => pane.getByLabel("Fichier").inputValue();
/** Ajoute un bouton après la bannière, avec la palette. */
async function addButton(p) {
  await p.locator('.canvas [data-wm-id="banniere-promotionnelle"]').click({ position: { x: 8, y: 8 } });
  await p.getByRole("tab", { name: "Ajouter", exact: true }).click();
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
    await pane.locator(".code-line", { hasText: "'Voir les offres'" }).click(OVER);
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
    await pane.locator(".code-line", { hasText: "'Voir les offres'" }).click(OVER);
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

/** Remplace un texte dans le champ du code, comme au clavier. */
async function retype(p, pane, from, to) {
  await pane.locator("textarea").evaluate((el, was) => {
    const at = el.value.indexOf(was);
    if (at < 0) throw new Error(`absent du code : ${was}`);
    el.focus();
    el.setSelectionRange(at, at + was.length);
  }, from);
  if (to) await p.keyboard.insertText(to);
  else await p.keyboard.press("Delete");
}

for (const [language, words] of [
  ["Flutter", { add: "AppButton(label: 'Mon bouton'),\n", before: "AppButton(\n", own: "import 'dart:math';\n", first: "import '../navigation.dart';\n", theme: "lib/theme.dart" }],
  ["React Native", { add: '<Button label="Mon bouton" />\n', before: "<Button\n", own: "// Ma note\n", first: "/** Écran", theme: "src/theme/tokens.ts" }],
  ["SwiftUI", { add: 'AppButton(label: "Mon bouton")\n', before: "AppButton(\n", own: "import Charts\n", first: "/// Écran", theme: "App/Theme/Theme.swift" }],
  ["Jetpack Compose", { add: 'AppButton(label = "Mon bouton")\n', before: "AppButton(\n", own: "// Ma note\n", first: "/** Écran", theme: "app/src/main/kotlin/com/example/maboutique/theme/Theme.kt" }],
]) {
  test(`le code se modifie et l'écran suit, ${language}`, { timeout: 90_000 }, async () => {
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try {
      const { p, problems, pane } = await openShop(browser, language);
      const phone = p.locator('.canvas [data-wm-id="page"]');
      const said = pane.locator(".code-said");
      const undo = p.getByRole("button", { name: "Annuler (Ctrl+Z)" });

      // Un texte.
      await retype(p, pane, "Voir les offres", "Tout voir");
      await phone.getByText("Tout voir", { exact: true }).waitFor();
      await said.getByText("L'écran suit votre code").waitFor();

      // Un bouton de plus, écrit à la main.
      const buttons = await phone.locator("[data-wm-id]").count();
      await retype(p, pane, words.before, words.add + words.before);
      await phone.getByText("Mon bouton", { exact: true }).waitFor();
      assert.equal(await phone.locator("[data-wm-id]").count(), buttons + 1);
      await phone.getByText("Mon bouton", { exact: true }).click();
      await pane.locator(".code-line.picked", { hasText: "Mon bouton" }).waitFor();
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/modifier-le-code-${language.toLowerCase().replace(" ", "-")}.png` });

      // Une parenthèse en moins : l'écran attend, rien ne disparaît.
      await retype(p, pane, "Mon bouton", "Mon joli bouton");
      await phone.getByText("Mon joli bouton", { exact: true }).waitFor();
      const quote = language === "Flutter" ? "'" : '"';
      const there = [`Mon joli bouton${quote}`, "Mon joli bouton"];
      await retype(p, pane, there[0], there[1]);
      await said.getByText("l'écran attend").waitFor();
      assert.equal(await phone.getByText("Mon joli bouton", { exact: true }).count(), 1);
      await retype(p, pane, there[1], there[0]);
      await said.getByText("L'écran suit votre code").waitFor();

      // Ce que l'écran ne montre pas est gardé, même quand l'écran change après.
      await retype(p, pane, words.first, words.own + words.first);
      await said.getByText("1 ligne à vous").waitFor();
      await phone.getByText("Mon joli bouton", { exact: true }).click();
      await p.getByLabel("Libellé").fill("Depuis l'écran");
      await pane.locator(".code-line", { hasText: /Depuis l/ }).waitFor();
      assert.ok((await pane.locator("textarea").inputValue()).includes(words.own));
      await pane.locator(".code-line.own").waitFor();
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/code-garde.png` });

      // Et retrouvé quand on rouvre la page.
      await p.waitForTimeout(600);
      await p.reload();
      await p.waitForSelector(".badge.ok");
      await pane.locator(".code-line.own").waitFor();
      await pane.getByRole("button", { name: "Reprendre l'écran" }).click();
      await p.waitForFunction((own) => !document.querySelector(".code-pane textarea").value.includes(own), words.own);
      await undo.click();
      await pane.locator(".code-line.own").waitFor();

      // Le thème aussi : une couleur change partout.
      await pane.getByLabel("Fichier").selectOption({ label: words.theme });
      const theme = await pane.locator("textarea").inputValue();
      const primary = theme.match(/\bprimary(?:: '#|: Color\(0xFF|: Color\(rgba: 0x| = Color\(0xFF)([0-9A-F]{6})/i)[1];
      await retype(p, pane, primary, "0A7D55");
      await p.waitForFunction(() => [...document.querySelectorAll(".canvas [data-wm-id]")].some((el) => getComputedStyle(el).backgroundColor === "rgb(10, 125, 85)"));
      assert.deepEqual(problems, []);
    } finally {
      await browser.close();
    }
  });
}

async function connect(p) {
  await p.getByRole("button", { name: "Se connecter" }).click();
  await p.getByLabel("Jeton wm_…").fill(TOKEN);
  await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
  await p.getByText("Connecté").waitFor();
}

test("le code écrit à la main s'enregistre en ligne et revient dans un autre navigateur", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const name = `Code ${Date.now()}`;
  const note = "// Remise de fidélité\n";
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const { p, problems, pane } = await openShop(browser, "Flutter");
    await connect(p);
    await p.getByLabel("Nom du nouveau projet").fill(name);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    // Seul le code change : il y a quand même quelque chose à enregistrer.
    await retype(p, pane, "import '../navigation.dart';\n", `${note}import '../navigation.dart';\n`);
    await pane.getByText("1 ligne à vous").waitFor();
    await p.keyboard.press("Control+s");
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();

    // Un autre ordinateur : rien n'est gardé dans ce navigateur-là.
    const other = await openShop(browser, "Flutter");
    await connect(other.p);
    await other.p.locator(`[data-open="${name}"]`).click();
    const replace = other.p.getByRole("button", { name: "Continuer", exact: true });
    await replace.or(other.p.locator(".toast", { hasText: "ouvert" })).first().waitFor();
    if (await replace.count()) await replace.click();
    await other.pane.locator(".code-line.own", { hasText: "Remise de fidélité" }).waitFor();
    if (SHOTS) await other.p.screenshot({ path: `${SHOTS}/code-en-ligne.png` });

    // Oublié là-bas, il l'est aussi ici.
    await other.pane.getByRole("button", { name: "Reprendre l'écran" }).click();
    await other.p.keyboard.press("Control+s");
    await other.p.locator(".toast", { hasText: "révision 3" }).waitFor();

    // Ici, on n'écrase pas ce qui a été enregistré là-bas.
    await retype(p, pane, note, "// Autre note\n");
    await p.keyboard.press("Control+s");
    await p.getByRole("button", { name: /Charger la version en ligne/ }).click();
    await p.waitForFunction(() => !/fidélité|Autre note/.test(document.querySelector(".code-pane textarea").value));
    assert.deepEqual(problems.filter((m) => !m.startsWith("Failed to load resource")), []);
    assert.deepEqual(other.problems, []);
  } finally {
    await browser.close();
  }
});
