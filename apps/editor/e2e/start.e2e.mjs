// Démarrer un projet : langage, modèle, puis enregistrement en ligne.
// Mêmes réglages que editor.e2e.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;

test("choisir Flutter et le modèle e-commerce, le parcourir, l'enregistrer", { timeout: 60_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && problems.push(m.text()));

    // La première visite s'ouvre sur l'accueil : les vidéos, l'exemple, puis « Créer ».
    await p.goto(EDITOR);
    await p.getByRole("button", { name: "Dessiner", exact: true }).click();
    await p.getByRole("button", { name: /^Changer une page/ }).click();
    await p.waitForFunction(() => document.querySelector("video")?.currentTime > 0.3);
    const visit = p.getByRole("region", { name: "Première visite ?" });
    await visit.getByRole("button", { name: "Appliquer le style", exact: true }).click();
    await visit.getByRole("button", { name: "Ajouter au panier" }).scrollIntoViewIfNeeded();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/accueil.png` });
    await p.getByRole("link", { name: "Créer mon application" }).first().click();
    await p.waitForURL("**/langage");
    const go = p.getByRole("button", { name: "Commencer", exact: true });
    assert.equal(await go.count(), 0);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/langage.png` });
    // Au clavier : les langages sont des boutons, les modèles de vrais boutons radio.
    await p.getByRole("button", { name: /Flutter/ }).focus();
    await p.keyboard.press("Enter");
    await p.waitForURL("**/modeles");
    await p.goBack();
    await p.waitForURL("**/langage");
    await p.goForward();
    await p.getByRole("radio", { name: /^Exemple blanc/ }).focus();
    await p.keyboard.press("ArrowDown");
    assert.equal(await p.getByRole("radio", { name: /^E-commerce/ }).isChecked(), true);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/demarrage.png` });
    const name = `Boutique ${Date.now()}`;
    await p.getByLabel("Nom du projet").fill(name);
    await go.click();
    await p.locator(".badge.ok").waitFor();

    // Les filtres d'un long écran gardent leur hauteur.
    await p.getByRole("navigation", { name: "Écrans" }).getByRole("button", { name: "Catalogue" }).click();
    const chips = await p.locator('.phone [data-wm-id="filtres"]').evaluate((el) => el.offsetHeight);
    assert.ok(chips >= 44, `filtres écrasés : ${chips}`);

    // Les écrans sont déjà reliés.
    await p.getByRole("tab", { name: "Parcours" }).click();
    await p.locator('.flow-layer [data-wm-id="carte-produit"]').first().click();
    await p.locator('.flow-layer [data-wm-id="ajouter-au-panier"]').waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/demarrage-parcours.png` });

    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByLabel("Nom du nouveau projet").fill(name);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    // Le serveur garde le langage : get_screen donnera le profil Flutter.
    const get = async (path) => (await fetch(`${API}/v1${path}`, { headers: { authorization: `Bearer ${TOKEN}` } })).json();
    const [org] = await get("/orgs");
    const project = (await get(`/orgs/${org.id}/projects`)).items.find((x) => x.name === name);
    const stored = await get(`/projects/${project.id}/design`);
    assert.equal(stored.document.target, "flutter");
    assert.equal(stored.document.project, name);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});

test("sur un téléphone, rien n'est recouvert et le studio tient dans l'écran", { timeout: 60_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true });
    await p.goto(`${EDITOR}/langage`);
    // Un vrai toucher : Playwright refuse si un autre élément est posé dessus.
    await p.getByRole("button", { name: "Se connecter" }).tap({ timeout: 5_000 });
    await p.getByRole("dialog", { name: "Projets en ligne" }).waitFor();
    await p.getByRole("button", { name: "Fermer" }).tap();

    // Le studio montre l'écran d'abord, puis une partie à la fois, sans déborder.
    await p.getByText("React Native").first().tap();
    await p.getByRole("radio", { name: /^E-commerce/ }).check();
    await p.getByRole("button", { name: "Commencer", exact: true }).tap();
    const parts = p.getByRole("navigation", { name: "Parties du studio" });
    const header = p.locator('.phone [data-wm-id="header"]');
    await header.waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/studio-telephone.png` });
    await parts.getByRole("button", { name: "Éléments" }).tap();
    await p.getByRole("tab", { name: "Ajouter", exact: true }).tap();
    await p.locator('[data-palette="chip"]').tap();
    await header.waitFor(); // L'ajout se voit tout de suite.
    await parts.getByRole("button", { name: "Réglages" }).tap();
    await p.getByRole("tab", { name: "Thème" }).tap();
    assert.equal(await header.isVisible(), false);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
  } finally {
    await browser.close();
  }
});

test("dans une petite fenêtre d'ordinateur, la gauche et la droite restent visibles", { timeout: 60_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 435 } });
    await p.goto(`${EDITOR}/langage`);
    await p.getByText("Je ne sais pas").click();
    await p.getByRole("radio", { name: /^E-commerce/ }).check();
    await p.getByRole("button", { name: "Commencer", exact: true }).click();
    await p.locator(".badge.ok").waitFor();
    for (const part of [".left-panel", ".stage-main .phone", ".workspace > .right", ".workspace > .rail"]) {
      const box = await p.locator(part).boundingBox();
      assert.ok(box && box.width > 40 && box.x >= 0 && box.x + box.width <= 801, `${part} ${JSON.stringify(box)}`);
    }
    assert.equal(await p.locator(".pane-nav").isVisible(), false);
  } finally {
    await browser.close();
  }
});

test("les pages en images et la petite barre de l'élément choisi", { timeout: 60_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    await p.goto(`${EDITOR}/langage`);
    await p.getByText("Je ne sais pas").click();
    await p.getByRole("radio", { name: /^E-commerce/ }).check();
    await p.getByRole("button", { name: "Commencer", exact: true }).click();

    const pages = p.getByRole("navigation", { name: "Écrans" });
    await pages.locator(".page-thumb-screen").first().waitFor();
    await pages.getByRole("button", { name: "Panier", exact: true }).click();
    assert.equal(await pages.getByRole("button", { name: "Panier", exact: true }).getAttribute("aria-current"), "true");
    await pages.getByRole("button", { name: "Accueil", exact: true }).click();

    const title = p.locator('.phone [data-wm-id="30-sur-la-rentree"]');
    const bar = p.getByRole("toolbar", { name: "Élément choisi" });
    await title.click();
    // Posée au-dessus, sans couvrir l'élément.
    const [over, under] = [await bar.boundingBox(), await title.boundingBox()];
    assert.ok(over.y + over.height <= under.y, JSON.stringify([over, under]));
    await bar.getByRole("button", { name: "Écrire dedans" }).click();
    await p.keyboard.type("Soldes");
    await p.keyboard.press("Enter");
    assert.equal(await title.textContent(), "Soldes");
    await bar.getByRole("button", { name: "Changer la couleur" }).click();
    await bar.getByRole("button", { name: "Mettre : Texte", exact: true }).click();
    assert.equal(await title.evaluate((el) => getComputedStyle(el).color), "rgb(20, 22, 28)");
    await bar.getByRole("button", { name: "Faire une copie" }).click();
    assert.equal(await p.locator(".phone").getByText("Soldes", { exact: true }).count(), 2);
    await bar.getByRole("button", { name: "Enlever de la page" }).click();
    assert.equal(await p.locator(".phone").getByText("Soldes", { exact: true }).count(), 1);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
