// Achète dans l'application React Native générée avec un serveur (version web) :
// la commande part, un refus et une coupure laissent le panier, et renvoyer la
// même commande ne la double pas.
//   node scripts/check-order.mjs <dossier « dist »>
// L'application est assemblée avec EXPO_PUBLIC_API_URL=http://127.0.0.1:4390.
// API=http://... fait suivre les commandes au vrai serveur (check-server.mjs).
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";
import { plans } from "../e2e/touch.mjs";

const root = resolve(process.argv[2] ?? "");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".ttf": "font/ttf" };
const site = createServer((req, res) => {
  const path = join(root, normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
  const file = existsSync(path) && statSync(path).isFile() ? path : join(root, "index.html");
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((ok) => site.listen(0, "127.0.0.1", ok));

let mode = "refuse";
const received = [];
const answers = [];
const api = createServer(async (req, res) => {
  const head = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return res.writeHead(204, head).end();
  if (req.method === "GET") return res.writeHead(200, head).end(process.env.API ? await (await fetch(`${process.env.API}${req.url}`)).text() : '{"articles":[]}');
  let body = "";
  for await (const part of req) body += part;
  received.push(JSON.parse(body));
  if (mode === "refuse") return res.writeHead(409, head).end(JSON.stringify({ error: "Plus en vente." }));
  if (process.env.API) {
    const r = await fetch(`${process.env.API}/orders`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    const answer = await r.json();
    answers.push({ ...answer, http: r.status });
    if (mode === "cut") return res.destroy();
    return res.writeHead(r.status, head).end(JSON.stringify(answer));
  }
  if (mode === "cut") return res.destroy();
  res.writeHead(201, head).end(JSON.stringify({ id: "1", status: "pending", total_cents: 1, currency: "EUR" }));
});
await new Promise((ok) => api.listen(4390, "127.0.0.1", ok));

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const page = await (await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: "reduce" })).newPage();
  page.setDefaultTimeout(10_000);
  const said = [];
  page.on("dialog", (d) => (said.push(d.message()), void d.accept()));
  const home = `http://127.0.0.1:${site.address().port}/`;
  const plan = (await plans()).find((p) => p.id === "ecommerce");
  const at = (id) => page.locator(`[data-testid="${id}"]:visible`).first();
  const open = async (id) => {
    await page.goto(home);
    for (const o of plan.screens.find((s) => s.id === id).path)
      await (o.tab ? at(o.bar).getByText(o.tab, { exact: true }) : o.header ? at(o.header).getByLabel(o.icon, { exact: true }).first() : at(o.id)).click();
  };
  // Un vrai client commence avec un panier vide, et le remplit.
  await open("cart");
  await page.getByText("Votre panier est vide.").locator("visible=true").first().waitFor();
  await open("catalog");
  await page.getByText("Coussin en lin", { exact: true }).locator("visible=true").last().click();
  await page.getByText("Ajouter au panier", { exact: true }).locator("visible=true").last().click();
  await page.waitForTimeout(300);
  await open("checkout");
  const type = (label, text) => page.getByLabel(label, { exact: true }).locator("visible=true").last().fill(text);
  await type("Nom complet", "Lina Haddad");
  await type("Adresse", "12 rue de l'Église, Lyon");
  const button = page.getByText(/^Payer/).locator("visible=true").last();
  const paid = page.getByText(/merci|confirmée/i).locator("visible=true").first();

  const press = async (next) => {
    mode = next;
    const [n, words] = [received.length, said.length];
    await button.click();
    if (next === "ok") return paid.waitFor();
    while (said.length === words) await page.waitForTimeout(50);
    // Le navigateur renvoie parfois lui-même une demande coupée.
    assert.ok(received.length > n);
    assert.ok(await button.isVisible(), "on reste sur la page du paiement");
  };
  await press("refuse");
  assert.match(said[0], /Plus en vente\.$/);
  await press("cut");
  await press("ok");
  assert.ok(received[0].lines.length > 0 && received[0].lines.every((l) => l.title && l.quantity > 0));
  assert.deepEqual(received[0].details.map((d) => `${d.label} : ${d.text}`), ["Nom complet : Lina Haddad", "Adresse : 12 rue de l'Église, Lyon", "Moyens de paiement : Carte bancaire"]);
  assert.equal(new Set(received.map((r) => r.key)).size, 1, "la même commande garde sa clé");
  if (process.env.API) {
    assert.ok(answers.length > 1 && answers.every((a) => a.http === 201 && a.id === answers[0].id), JSON.stringify(answers));
  }
  console.log(`commande envoyée : ${received[0].lines.map((l) => `${l.quantity} × ${l.title}`).join(", ")}${answers[0] ? `, ${answers[0].total_cents / 100} ${answers[0].currency}` : ""}`);
} finally {
  await browser.close();
  site.close();
  api.close();
}
