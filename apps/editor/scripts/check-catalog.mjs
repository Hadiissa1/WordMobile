// Change des articles « dans la base » et regarde l'application React Native
// générée avec un serveur (version web) : prix, nom, article retiré, article
// ajouté, recherche, fiche, panier, puis la connexion coupée.
//   node scripts/check-catalog.mjs <dossier « dist » du modèle ecommerce>
// L'application est assemblée avec EXPO_PUBLIC_API_URL=http://127.0.0.1:4390.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";

const root = resolve(process.argv[2] ?? "");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".ttf": "font/ttf" };
const site = createServer((req, res) => {
  const path = join(root, normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
  const file = existsSync(path) && statSync(path).isFile() ? path : join(root, "index.html");
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((ok) => site.listen(0, "127.0.0.1", ok));

const row = (id, title, detail, price, cents) => ({ id, title, detail, price, price_cents: cents, currency: "EUR", image_url: null });
let rows = [];
let cut = false;
let asked = 0;
const api = createServer((req, res) => {
  asked++;
  if (cut) return res.destroy();
  res.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }).end(JSON.stringify({ articles: rows }));
});
await new Promise((ok) => api.listen(4390, "127.0.0.1", ok));

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const page = await (await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: "reduce" })).newPage();
  page.setDefaultTimeout(10_000);
  const see = (text) => page.getByText(text, { exact: true }).locator("visible=true").first();
  const gone = async (text) => assert.equal(await page.getByText(text, { exact: true }).locator("visible=true").count(), 0, `« ${text} » ne doit plus être là`);
  const open = async (tab) => {
    const before = asked;
    await page.goto(`http://127.0.0.1:${site.address().port}/`);
    while (asked === before) await page.waitForTimeout(50);
    if (tab) await page.locator('[data-testid="tabbar"]:visible').getByText(tab, { exact: true }).click();
  };

  // Une base vide ne vide pas l'application.
  await open("Catalogue");
  await see("Lampe de bureau").waitFor();

  const drawn = [
    row("coussin-en-lin", "Coussin en lin", "Maison", "24,90 €", 2490),
    row("halteres-en-fonte", "Haltères en fonte", "Sport", "19,90 €", 1990),
    row("tapis-de-sport", "Tapis de sport", "Sport", "34,00 €", 3400),
    row("veste-legere", "Veste en jean", "Mode", "89,00 €", 8900),
    // Le montant payé l'emporte sur le prix écrit.
    row("sac-en-toile", "Sac en toile", "Mode", "39,90 €", 4200),
  ];
  rows = [...drawn, row("theiere", "Théière", "Maison", null, 3150), row("bougie", "Bougie", "Maison", "12 €", 1200), row("ballon", "Ballon", "Sport", "15,00 €", 1500)];
  await open("Catalogue");
  await see("Théière").waitFor();
  await see(/^31,50\s€$/).waitFor();
  await see("42,00 €").waitFor();
  await see("Veste en jean").waitFor();
  await gone("Veste légère");
  await gone("Lampe de bureau");
  if (process.env.SHOT) await (await see("Ballon").scrollIntoViewIfNeeded(), page.screenshot({ path: process.env.SHOT }));

  // La recherche et les filtres trouvent aussi les nouveaux.
  const search = page.getByPlaceholder("Chercher un article").locator("visible=true").first();
  await search.fill("bougie");
  await see("Coussin en lin").waitFor({ state: "hidden" });
  await see("Bougie").waitFor();
  assert.equal(await page.getByText(/^Aucun résultat/).locator("visible=true").count(), 0);
  await search.fill("lampe");
  await page.getByText(/^Aucun résultat/).locator("visible=true").first().waitFor();
  await gone("Lampe de bureau");
  await search.fill("");

  // La fiche d'un nouvel article, puis le panier.
  await see("Bougie").click();
  await page.locator('[data-testid="photo-du-sac-en-toile"]:visible').waitFor();
  await see("12 €").waitFor();
  await gone("42,00 €");
  await page.getByText(/^Ajouter au panier/).locator("visible=true").first().click();
  await page.waitForTimeout(300);
  await open("Panier");
  await see("Bougie").waitFor();
  await gone("Sac en toile");

  // Sans connexion, les derniers articles lus restent.
  cut = true;
  await open("Catalogue");
  await see("Théière").waitFor();
  await see("42,00 €").waitFor();

  // Le serveur se réveille : l'écran ouvert se met à jour tout seul.
  rows = [...rows, row("plaid", "Plaid", "Maison", "49,00 €", 4900)];
  cut = false;
  await see("Plaid").waitFor({ timeout: 15_000 });
  console.log("articles de la base : prix, nom, retrait, ajout, recherche, fiche, panier, hors connexion, réveil du serveur");
} finally {
  await browser.close();
  site.close();
  api.close();
}
