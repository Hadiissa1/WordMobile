// Filme « Travailler avec Claude » sur le vrai éditeur et le vrai serveur (docs/54).
//   WM_TOKEN=wm_… node apps/editor/scripts/videos/claude/film.mjs <éditeur> <dossier>
// Le design, le projet en ligne et le changement demandé à Claude passent par le
// serveur WordMobile (WM_API_URL) et son connecteur. Seule la connexion
// (Supabase) est simulée : aucun vrai compte n'est montré.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const [url, out] = process.argv.slice(2);
const TOKEN = process.env.WM_TOKEN;
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
if (!url || !out || !TOKEN) throw new Error("Usage : WM_TOKEN=wm_… node film.mjs <éditeur> <dossier>");
const NAME = "Ma boutique";
await mkdir(out, { recursive: true });

const api = async (method, where, body, more = {}) => {
  const res = await fetch(`${API}${where}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", ...more }, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${where} : ${res.status}`);
  return res.status === 204 ? null : res.json();
};
const draw = async (name, args) => {
  const said = await api("POST", "/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, { "MCP-Protocol-Version": "2025-11-25" });
  if (said.result?.isError !== false) throw new Error(JSON.stringify(said));
};

// Une prise refaite repart de zéro.
const [org] = await api("GET", "/v1/orgs");
for (const p of (await api("GET", `/v1/orgs/${org.id}/projects?limit=100`)).items) if (p.name === NAME) await api("DELETE", `/v1/projects/${p.id}`);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "fr-FR", permissions: ["clipboard-read", "clipboard-write"] });
const page = await context.newPage();
page.setDefaultTimeout(8000);

const user = { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "camille@exemple.fr", app_metadata: {}, user_metadata: {}, created_at: "2027-01-01T00:00:00Z" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 36_000;
const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, exp })}.x`, refresh_token: "x", token_type: "bearer", expires_in: 36_000, expires_at: exp, user };
let granted = false;
const claude = { id: "claude", name: "Claude", uri: "https://claude.ai", logo_uri: "" };
await page.route(/supabase\.co\/auth\/v1\//, (route) => {
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const at = new URL(route.request().url()).pathname;
  const json = at.endsWith("/settings") ? { external: { google: true } }
    : at.endsWith("/grants") ? (granted ? [{ client: claude, scopes: ["openid"], granted_at: new Date().toISOString() }] : [])
    : at.includes("/oauth/authorizations/") ? { authorization_id: "demande", redirect_uri: "https://claude.ai/api/mcp/auth_callback", client: claude, user: { id: user.id, email: user.email }, scope: "openid email" }
    : at.endsWith("/user") ? user : {};
  return route.fulfill({ headers, json });
});
await page.route("https://wordmobile-api.onrender.com/**", async (route) => {
  const r = route.request();
  const origin = { "access-control-allow-origin": url, "access-control-allow-headers": "*, authorization, content-type, if-match, if-none-match", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
  if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: origin });
  const given = r.headers();
  const headers = { Authorization: `Bearer ${TOKEN}` };
  for (const k of ["content-type", "if-match", "if-none-match"]) if (given[k]) headers[k] = given[k];
  const res = await fetch(r.url().replace("https://wordmobile-api.onrender.com", API), { method: r.method(), headers, body: r.postDataBuffer() ?? undefined });
  const more = { ...origin };
  for (const k of ["content-type", "etag"]) if (res.headers.get(k)) more[k] = res.headers.get(k);
  return route.fulfill({ status: res.status, headers: more, body: Buffer.from(await res.arrayBuffer()) }).catch(() => undefined);
});
// Une seule fois par onglet : la session d'exemple.
await page.addInitScript((s) => localStorage.setItem("sb-ucelcdlcmcjeuhuttefu-auth-token", s), JSON.stringify(session));

/** Chaque image, avec la place des éléments que le montage doit viser. */
const shots = {};
async function shot(name, targets = {}) {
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
const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true }).first();
const part = (id) => page.locator(`.phone [data-wm-id="${id}"]`).first();
const phone = page.locator(".phone").first();

try {
  // 1. Choisir un exemple.
  await page.goto(`${url}/langage`);
  await page.getByText("Je ne sais pas").click();
  const model = page.locator("label", { hasText: "E-commerce" }).first();
  await model.scrollIntoViewIfNeeded();
  await shot("modeles", { carte: model });
  await page.getByRole("radio", { name: /^E-commerce/ }).check();
  await shot("modele-choisi", { carte: model, commencer: button("Commencer") });
  await button("Commencer").click();
  await page.locator(".badge.ok").waitFor();
  // 2. L'enregistrer en ligne. Le code qui vient de s'écrire n'est plus surligné.
  await page.waitForTimeout(3500);
  await shot("studio", { enligne: button("Projets en ligne"), phone });
  await button("Projets en ligne").click();
  const field = page.getByLabel("Nom du nouveau projet");
  await field.waitFor();
  await shot("dialogue", { nom: field, creer: button("Créer avec le design actuel"), boite: page.getByRole("dialog") });
  for (let i = 1; i <= NAME.length; i++) {
    await field.fill(NAME.slice(0, i));
    await page.screenshot({ path: path.join(out, `nom-${i}.png`) });
  }
  await shot("nomme", { nom: field, creer: button("Créer avec le design actuel") });
  await button("Créer avec le design actuel").click();
  await page.locator(".toast", { hasText: "révision 1" }).waitFor();
  await shot("enregistre", { info: page.locator(".link-info"), toast: page.locator(".toast").first() });
  await page.locator(".toast").first().waitFor({ state: "hidden", timeout: 15_000 });
  await shot("avant", { phone, bouton: part("voir-les-offres"), titre: part("30-sur-la-rentree") });

  // 4. Claude travaille, par le connecteur ; le studio reste ouvert.
  const project = (await api("GET", `/v1/orgs/${org.id}/projects?limit=100`)).items.find((p) => p.name === NAME);
  const { document } = await api("GET", `/v1/projects/${project.id}/design`);
  const find = (el) => (el.children?.some((c) => c.id === "voir-les-offres") ? el : el.children?.map(find).find(Boolean));
  const home = document.screens[0];
  const parent = find(home.root);
  const first = parent.children.find((c) => c.id === "voir-les-offres");
  const where = { project_id: project.id, screen_id: home.id };
  await draw("insert_element", { ...where, parent_id: parent.id, after_id: first.id, element: { ...first, id: "promotions", label: "Promotions", style: { ...first.style, bg: "#1B1A2B", color: "#FFFFFF" } } });
  await part("promotions").waitFor({ timeout: 12_000 });
  await page.locator(".toast").first().waitFor({ state: "hidden", timeout: 15_000 });
  await shot("apres-1", { phone, bouton: part("promotions") });
  await draw("update_element", { ...where, element: { ...parent.children.find((c) => c.id === "30-sur-la-rentree"), content: "-50 % ce week-end" } });
  await phone.getByText("-50 % ce week-end").waitFor({ timeout: 12_000 });
  await shot("code", { code: page.locator(".code-pane").first() });
  await page.locator(".toast").first().waitFor({ state: "hidden", timeout: 15_000 });
  await shot("apres-2", { phone, titre: part("30-sur-la-rentree") });

  // 3. Relier Claude.
  await page.goto(`${url}/espace`);
  const menu = page.getByRole("navigation", { name: "Mon espace" }).getByRole("link", { name: "Connecteurs" });
  await page.locator(".space-project .wm-screen").first().waitFor();
  await shot("espace", { connecteurs: menu });
  await menu.click();
  await shot("connecteurs", { relier: button("Relier Claude") });
  await button("Relier Claude").click();
  const copy = button("Copier l'adresse");
  await shot("etapes", { copier: copy, liste: page.locator(".space-connectors ol").first() });
  await copy.click();
  await shot("copie", { liste: page.locator(".space-connectors ol").first() });
  await page.goto(`${url}/oauth/consent?authorization_id=demande`);
  await shot("accord", { autoriser: button(/Autoriser|Accepter/, false), carte: page.locator(".consent-card") });
  granted = true;
  await page.goto(`${url}/espace`);
  await menu.click();
  await shot("relie", { etat: page.locator(".space-state.on").first() });
} finally {
  await page.screenshot({ path: path.join(out, "fin.png") });
  await writeFile(path.join(out, "prises.json"), JSON.stringify(shots, null, 1));
  await browser.close();
}
