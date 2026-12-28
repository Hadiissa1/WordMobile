// Essai de bout en bout : le vrai éditeur (version publiée) dans Chromium,
// le vrai serveur Rust et PostgreSQL. Voir docs/17-editeur.md.
//
//   WM_EDITOR_URL   adresse de l'éditeur (vite preview), ex. http://localhost:4173
//   WM_API_URL      adresse du serveur, ex. http://127.0.0.1:8080
//   WM_TOKEN        jeton wm_... (wordmobile-server create-user)
//   CHROMIUM_PATH   (facultatif) navigateur à utiliser
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { openBlank } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;

async function openEditor(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  // Les réponses d'erreur attendues (412 du conflit) sont journalisées par le
  // navigateur comme « Failed to load resource » : seules les autres comptent.
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
  page.on("response", (r) => r.status() === 404 && problems.push(`404 : ${r.url()}`));
  await openBlank(page, EDITOR);
  return { page, problems };
}

async function signIn(page) {
  await page.getByRole("button", { name: /Se connecter|Projets en ligne/ }).click();
  await page.getByLabel("Jeton wm_…").fill(TOKEN);
  await page.getByRole("button", { name: "Utiliser ce jeton" }).click();
  await page.getByText("Connecté").waitFor();
}

test("concevoir un écran, l'enregistrer en ligne, gérer un conflit", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const a = await openEditor(browser);
    const p = a.page;

    // La politique de sécurité du contenu est bien posée.
    const csp = await p.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
    assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'/);

    // Construire un écran à la main.
    for (const key of ["header", "title", "search", "banner", "product-card", "tabbar"]) {
      await p.locator(".canvas").click({ position: { x: 20, y: 20 } }); // rien de sélectionné
      await p.locator(`[data-palette="${key}"]`).click();
    }
    const ids = await p.locator(".phone [data-wm-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-wm-id")));
    assert.deepEqual(ids.slice(0, 3), ["page", "header", "content"]);
    assert.equal(ids.at(-1), "tabbar");

    // Glisser-déposer : une puce de la palette dans la bannière...
    await p.locator('[data-palette="chip"]').dragTo(p.locator('.phone [data-wm-id="banner"]'));
    const inBanner = await p.locator('.phone [data-wm-id="banner"] > [data-wm-id]').evaluateAll((els) => els.map((e) => e.getAttribute("data-wm-id")));
    // Lâchée au centre de la bannière, donc près du bouton : avant ou après lui, toujours dans la bannière.
    assert.deepEqual([...inBanner].sort(), ["banner-cta", "banner-title", "chip"]);
    // ... puis la recherche tout en bas de la zone de contenu (bord bas de la carte produit).
    const product = p.locator('.phone [data-wm-id="product"]');
    const box = await product.boundingBox();
    await p.locator('.phone [data-wm-id="search"]').dragTo(product, { targetPosition: { x: box.width / 2, y: box.height - 4 } });
    const inContent = await p.locator('.phone [data-wm-id="content"] > [data-wm-id]').evaluateAll((els) => els.map((e) => e.getAttribute("data-wm-id")));
    assert.deepEqual(inContent, ["title", "banner", "product", "search"]);
    await p.locator(".badge.ok").waitFor();

    await p.locator('.phone [data-wm-id="title"]').click();
    await p.locator(".inspector textarea").fill("Bonjour Hadi");
    assert.equal(await p.locator('.phone [data-wm-id="title"]').textContent(), "Bonjour Hadi");

    // Animer la bannière : apparition « grandit », puis rejouer dans le vrai navigateur.
    await p.locator('.phone [data-wm-id="banner"]').click({ position: { x: 4, y: 4 } });
    await p.getByRole("tab", { name: "Animation" }).click();
    await p.getByLabel("Apparition").selectOption("scaleIn");
    await p.getByLabel("Rétrécit un peu au toucher").check();
    await p.locator(".badge.ok").waitFor();
    await p.getByRole("button", { name: /Rejouer les animations/ }).click();
    const running = await p.locator('.phone [data-wm-id="banner"]').evaluate((el) => el.getAnimations().map((x) => x.animationName));
    assert.deepEqual(running, ["wm-scale-in"]);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/animation.png` });
    await p.getByRole("tab", { name: "Thème" }).click();
    await p.locator('[data-preset="dark-premium"]').click();
    await p.locator(".badge.ok").waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/editeur.png` });

    // Créer le projet en ligne avec ce design.
    await signIn(p);
    const name = `Essai ${Date.now()}`;
    await p.getByLabel("Nom du nouveau projet").fill(name);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    // Une deuxième personne ouvre le même projet et enregistre.
    const b = await openEditor(browser);
    await signIn(b.page);
    await b.page.locator(`[data-open="${name}"]`).click();
    await b.page.locator(".toast", { hasText: "révision 1" }).waitFor();
    assert.equal(await b.page.locator('.phone [data-wm-id="title"]').textContent(), "Bonjour Hadi");
    // La première change ce titre aussi, sans enregistrer encore.
    await p.getByRole("tab", { name: "Style" }).click();
    // La bannière est choisie : sa petite barre couvre la droite du titre, le début reste libre.
    await p.locator('.phone [data-wm-id="title"]').click({ position: { x: 8, y: 8 } });
    await p.locator(".inspector textarea").fill("Version de A");

    await b.page.locator('.phone [data-wm-id="title"]').click();
    await b.page.getByRole("tab", { name: "Style" }).click();
    await b.page.locator(".inspector textarea").fill("Version de B");
    await b.page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await b.page.locator(".toast", { hasText: "révision 2" }).waitFor();

    // Le même texte changé des deux côtés : la première est prévenue, rien n'est écrasé.
    await p.getByText("Rien n'a été écrasé").waitFor();
    assert.equal(await p.locator('.phone [data-wm-id="title"]').textContent(), "Version de A");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/conflit.png` });
    await p.getByRole("button", { name: /Charger la version en ligne/ }).click();
    await p.locator(".toast", { hasText: "Version du serveur chargée" }).waitFor();
    assert.equal(await p.locator('.phone [data-wm-id="title"]').textContent(), "Version de B");

    // Le serveur a bien la version de B, validée par le même validateur.
    const projects = await (await fetch(`${API}/v1/orgs`, { headers: { Authorization: `Bearer ${TOKEN}` } })).json();
    const list = await (await fetch(`${API}/v1/orgs/${projects[0].id}/projects?limit=100`, { headers: { Authorization: `Bearer ${TOKEN}` } })).json();
    const proj = list.items.find((x) => x.name === name);
    const design = await (await fetch(`${API}/v1/projects/${proj.id}/design`, { headers: { Authorization: `Bearer ${TOKEN}` } })).json();
    assert.equal(design.revision, 2);
    const title = JSON.stringify(design.document).includes("Version de B");
    assert.ok(title);

    assert.deepEqual(a.problems, []);
    assert.deepEqual(b.problems, []);
  } finally {
    await browser.close();
  }
});
