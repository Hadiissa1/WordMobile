// Un client dans l'application React Native générée (version web), avec le vrai
// serveur généré et sa base : il s'inscrit, renonce à payer, paie (faux Stripe), retrouve sa commande, se
// déconnecte, se trompe de mot de passe, se reconnecte et efface son compte.
//   DATABASE_URL=postgresql://... node scripts/check-account.mjs <dossier du projet ecommerce>
// Le projet vient de generate.mjs avec SERVICES=postgresql,render. Sa version web
// est assemblée avec EXPO_PUBLIC_API_URL=http://127.0.0.1:4390. La base donnée est remplie.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";
import { plans } from "../e2e/touch.mjs";
import { startShop } from "./shop-server.mjs";

const project = resolve(process.argv[2] ?? "");
const root = join(project, "dist");
if (!process.env.DATABASE_URL || !existsSync(root)) {
  console.error("usage : DATABASE_URL=postgresql://... node scripts/check-account.mjs <dossier du projet, déjà assemblé>");
  process.exit(2);
}
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".ttf": "font/ttf" };
const site = createServer((req, res) => {
  const path = join(root, normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
  const file = existsSync(path) && statSync(path).isFile() ? path : join(root, "index.html");
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((ok) => site.listen(0, "127.0.0.1", ok));
const home = `http://127.0.0.1:${site.address().port}`;

const shop = await startShop(project, { origin: home });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const page = await (await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: "reduce" })).newPage();
  page.setDefaultTimeout(10_000);
  const said = [];
  const photos = [];
  page.on("response", (r) => r.url().includes("/photos/") && photos.push(r.status()));
  page.on("dialog", (d) => (said.push(d.message()), void d.accept()));
  const plan = (await plans()).find((p) => p.id === "ecommerce");
  const at = (id) => page.locator(`[data-testid="${id}"]:visible`).first();
  const open = async (id) => {
    await page.goto(home);
    for (const o of plan.screens.find((s) => s.id === id).path)
      await (o.tab ? at(o.bar).getByText(o.tab, { exact: true }) : o.header ? at(o.header).getByLabel(o.icon, { exact: true }).first() : at(o.id)).click();
  };
  /** La page du paiement, où il dit qui il est et où livrer. */
  const checkout = async () => {
    await open("checkout");
    await type("Nom complet", "Lina Haddad");
    await type("Adresse", "12 rue des Lilas, Lyon");
  };
  const see = (text) => page.getByText(text).locator("visible=true").last().waitFor();
  const press = (text) => page.getByText(text, { exact: true }).locator("visible=true").last().click();
  const type = (label, text) => page.getByLabel(label, { exact: true }).locator("visible=true").last().fill(text);
  const add = async (title) => {
    await open("catalog");
    await press(title);
    await press("Ajouter au panier");
    await page.waitForTimeout(300);
  };
  const answer = async (n) => {
    while (said.length <= n) await page.waitForTimeout(50);
    return said[n];
  };

  // Personne n'est connecté : aucun nom ni aucune commande d'exemple.
  await open("orders");
  await see("Connectez-vous pour voir vos commandes.");
  assert.equal(await page.getByText("Commande nº 1041").locator("visible=true").count(), 0);
  await open("account");
  await see("Non connecté");

  const email = `client-${Date.now()}@exemple.com`;
  await press("Se connecter");
  await press("Créer un compte");
  await type("Nom complet", "Lina Haddad");
  await type("E-mail", email);
  await type("Mot de passe", "court");
  await press("Créer mon compte");
  assert.match(await answer(0), /8 caractères/);
  await type("Mot de passe", "un bon mot de passe");
  await press("Créer mon compte");
  await at("tabbar").waitFor();
  await open("account");
  await see("Lina Haddad");
  await see(email);
  await see("0 commande");

  // Sa photo : en longueur sur le téléphone, carrée et réduite chez le serveur.
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByLabel("Choisir votre photo").click()]);
  await chooser.setFiles({ name: "moi.png", mimeType: "image/png", buffer: await page.screenshot() });
  await page.getByLabel("Retirer votre photo").waitFor();
  const mine = page.locator('img[src*="/photos/"]').last();
  await page.waitForFunction((img) => img.naturalWidth > 0, await mine.elementHandle());
  assert.deepEqual(await mine.evaluate((img) => [img.naturalWidth, img.naturalHeight]), [400, 400]);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace(/\.png$/, "-photo.png") });

  // Un vrai client commence avec un panier vide, et le remplit.
  await open("cart");
  await see("Votre panier est vide.");
  await add("Coussin en lin");
  await add("Coussin en lin");
  await checkout();
  await page.getByText(/^Payer/).locator("visible=true").last().click();
  // Il renonce : le panier reste, et la commande n'est pas dans les siennes.
  await page.getByText("4980 eur").waitFor();
  await page.getByText("Annuler").click();
  await at("tabbar").waitFor();
  await open("account");
  await see("0 commande");
  await checkout();
  await page.getByText("Payer 49,80 €").locator("visible=true").last().click();
  await page.getByText("Payer", { exact: true }).click();
  const thanks = await answer(1);
  assert.match(thanks, /Merci/);
  const number = /\d+/.exec(thanks)[0];
  await open("cart");
  await see("Votre panier est vide.");
  await open("orders");
  await see(`Commande nº ${number}`);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await press(`Commande nº ${number}`);
  await see(/^Payée, passée le/);
  await see("49,80 €");

  await open("account");
  await see("1 commande");
  await press("Se déconnecter");
  await at("se-connecter").waitFor();
  await type("E-mail", email);
  await type("Mot de passe", "pas le bon mot");
  await at("se-connecter").click();
  assert.match(await answer(2), /incorrect/);

  // Il l'a oublié : le lien reçu par e-mail ouvre une page du serveur.
  await press("Mot de passe oublié ?");
  await type("E-mail", email);
  await press("Recevoir le lien");
  assert.match(await answer(3), /Regardez vos e-mails/);
  await at("se-connecter").waitFor();
  const mail = shop.stripe.mails.at(-1);
  assert.equal(mail.to[0].email, email);
  const inbox = await (await browser.newContext({ viewport: { width: 393, height: 852 }, javaScriptEnabled: false })).newPage();
  await inbox.goto(/http\S+/.exec(mail.textContent)[0]);
  if (process.env.SHOT) await inbox.screenshot({ path: process.env.SHOT.replace(/\.png$/, "-mot-de-passe.png") });
  await inbox.getByLabel("Mot de passe, 8 caractères au moins").fill("un tout nouveau");
  await inbox.getByLabel("Le même, encore une fois").fill("un tout nouvel");
  await inbox.getByRole("button").click();
  await inbox.getByRole("alert").getByText("différents").waitFor();
  await inbox.getByLabel("Mot de passe, 8 caractères au moins").fill("un tout nouveau");
  await inbox.getByLabel("Le même, encore une fois").fill("un tout nouveau");
  await inbox.getByRole("button").click();
  await inbox.getByRole("heading", { name: "Mot de passe changé" }).waitFor();

  await type("Mot de passe", "un tout nouveau");
  await at("se-connecter").click();
  await at("tabbar").waitFor();
  await open("orders");
  await see(`Commande nº ${number}`);

  // À la livraison : pas de page de paiement.
  await open("catalog");
  await page.waitForFunction(() => [...document.images].some((i) => i.src.includes("/photos/") && i.naturalWidth > 0));
  await add("Coussin en lin");
  await checkout();
  await press("Paiement à la livraison");
  await page.getByText(/^Payer/).locator("visible=true").last().click();
  await see(/merci/i);
  await see("Commande nº " + (Number(number) + 1));

  await open("account");
  await page.getByLabel("Retirer votre photo").click();
  assert.match(await answer(4), /Retirer votre photo/);
  await page.getByLabel("Choisir votre photo").waitFor();
  assert.ok(photos.length && photos.every((s) => s === 200), `photos : ${photos}`);

  await open("settings");
  await press("Supprimer mon compte");
  assert.match(await answer(5), /définitive/);
  await at("se-connecter").waitFor();
  await open("account");
  await see("Non connecté");
  console.log("compte : inscription, photo, paiement abandonné, payé, à la livraison, mes commandes, déconnexion, mauvais mot de passe, mot de passe oublié, connexion, effacement");
} finally {
  await browser.close();
  shop.stop();
  site.close();
}
