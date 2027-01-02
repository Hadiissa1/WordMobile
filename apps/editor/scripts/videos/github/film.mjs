// Filme « Envoyer son code sur GitHub » sur le vrai éditeur (docs/54).
//   node apps/editor/scripts/videos/github/film.mjs <éditeur> <dossier>
// La connexion, l'API WordMobile et GitHub sont simulés (e2e/fake-github.mjs) :
// aucun vrai compte n'est montré. Le code envoyé est celui que l'éditeur écrit.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { FakeGitHub } from "../../../e2e/fake-github.mjs";

const [url, out] = process.argv.slice(2);
if (!url || !out) throw new Error("Usage : node film.mjs <éditeur> <dossier>");
await mkdir(out, { recursive: true });

const gh = new FakeGitHub({ LICENSE: "MIT\n" }, { repo: "camille/ma-boutique" });
gh.chosen = false;
let linked = null;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "fr-FR" });
const user = { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "camille@exemple.fr", app_metadata: {}, user_metadata: {}, created_at: "2027-01-01T00:00:00Z" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 36_000;
const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, exp })}.x`, refresh_token: "x", token_type: "bearer", expires_in: 36_000, expires_at: exp, user };
await context.addInitScript((s) => location.origin.startsWith("http") && localStorage.setItem("sb-ucelcdlcmcjeuhuttefu-auth-token", s), JSON.stringify(session));

const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*, authorization, content-type", "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE" };
await context.route(/supabase\.co\/auth\/v1\//, (route) => {
  const at = new URL(route.request().url()).pathname;
  return route.fulfill({ headers, json: at.endsWith("/settings") ? { external: { google: true } } : at.endsWith("/grants") ? [] : at.endsWith("/user") ? user : {} });
});
await context.route("https://api.github.com/**", (route) => {
  const r = route.request();
  if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
  const { status, body } = gh.handle(r.method(), r.url(), r.headers().authorization, r.postData() ? r.postDataJSON() : undefined);
  return route.fulfill({ status, headers, json: body });
});
await context.route("https://wordmobile-api.onrender.com/**", (route) => {
  const r = route.request();
  const at = new URL(r.url()).pathname;
  if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
  const json = (body, status = 200) => route.fulfill({ status, headers, json: body });
  if (at === "/v1/me") return json({ id: user.id, display_name: "Camille", auth: "oidc" });
  if (at === "/v1/orgs") return json([]);
  if (at === "/v1/me/github/start") return json({ url: `${url}/github?code=exemple&state=exemple` });
  if (at === "/v1/me/github/token") return json({ token: gh.token });
  if (at === "/v1/me/github") {
    if (r.method() === "POST") linked = { login: "camille", linked_at: new Date().toISOString() };
    return json({ available: true, linked, choose_url: `${url}/github?setup_action=install` });
  }
  return json({ error: { code: "not_found", message: "Introuvable" } }, 404);
});

/** Chaque image, avec la place des éléments que le montage doit viser. */
const shots = {};
async function shot(page, name, targets = {}) {
  await page.waitForTimeout(500);
  const boxes = {};
  for (const [k, t] of Object.entries(targets)) {
    const b = await t.boundingBox();
    if (!b) throw new Error(`${name} : ${k} introuvable`);
    boxes[k] = [b.x, b.y, b.width, b.height].map(Math.round);
  }
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  shots[name] = boxes;
}
/** Le texte seul d'un paragraphe, pas toute sa ligne. */
const words = (t) => ({
  boundingBox: () => t.evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return r.getBoundingClientRect().toJSON();
  }),
});
const page = await context.newPage();
page.setDefaultTimeout(8000);
const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();

try {
  // Une application, d'un modèle.
  await page.goto(`${url}/langage`);
  await page.getByText("Je ne sais pas").click();
  await page.getByRole("radio", { name: /^E-commerce/ }).check();
  await button("Commencer").click();
  await page.locator(".badge.ok").waitFor();
  await page.waitForTimeout(3500);
  const phone = page.locator(".phone").first();
  await shot(page, "studio", { exporter: button("Exporter"), phone });

  // 1. Relier GitHub, depuis les connecteurs. Il s'ouvre dans un autre onglet.
  await page.goto(`${url}/espace#connecteurs`);
  const link = page.getByRole("link", { name: "Relier GitHub" });
  await link.scrollIntoViewIfNeeded();
  await shot(page, "connecteurs", { relier: link });
  const [tab] = await Promise.all([context.waitForEvent("page"), link.click()]);
  const choose = tab.getByRole("link", { name: "Choisir mes dépôts" });
  await choose.waitFor();
  await shot(tab, "choisir", { choisir: choose, carte: tab.locator(".space-card") });
  // 2. Les dépôts choisis, GitHub ramène ici.
  gh.chosen = true;
  await choose.click();
  await tab.getByText("C'est relié").waitFor();
  await shot(tab, "relie", { carte: tab.locator(".space-card") });
  await tab.close();

  // 3. L'envoi.
  await page.goto(url);
  await page.locator(".badge.ok").waitFor();
  await button("Exporter").click();
  const part = page.locator(".github-send");
  const send = part.getByRole("button", { name: "Envoyer sur GitHub" });
  await part.getByLabel("Dépôt").waitFor();
  await part.scrollIntoViewIfNeeded();
  await shot(page, "exporter", { envoyer: send, depot: part.getByLabel("Dépôt") });
  await send.click();
  const open = part.getByRole("link", { name: "Ouvrir la pull request" });
  const done = part.getByRole("status").locator("p").first();
  await open.waitFor();
  const sent = Number(/(\d+) fichiers/.exec(await done.innerText())[1]);
  await shot(page, "envoye", { fini: words(done) });
  const [pull] = gh.pulls;
  const files = Object.keys(gh.files(pull.head.ref)).filter((f) => f !== "LICENSE");

  // 4. Acceptée sur GitHub. 5. Un changement, et le même bouton n'envoie que lui.
  gh.merge(pull);
  await page.goto(url);
  await page.locator(".badge.ok").waitFor();
  const title = page.locator('.phone [data-wm-id="30-sur-la-rentree"]').first();
  await title.dblclick();
  await page.locator(".text-edit").fill("-50 % ce week-end");
  await page.locator(".text-edit").press("Enter");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(3500);
  await shot(page, "change", { phone, titre: title, exporter: button("Exporter") });
  await button("Exporter").click();
  await part.getByLabel("Dépôt").waitFor();
  await part.scrollIntoViewIfNeeded();
  await shot(page, "encore", { envoyer: send });
  await send.click();
  await open.waitFor();
  await shot(page, "a-jour", { fini: words(done) });
  if (!/: 1 fichier\./.test(await done.innerText())) throw new Error("un seul fichier attendu");

  await writeFile(path.join(out, "prises.json"), JSON.stringify({ ...shots, pull: { title: pull.title, sent, files } }, null, 1));
} finally {
  await page.screenshot({ path: path.join(out, "fin.png") });
  await browser.close();
}
