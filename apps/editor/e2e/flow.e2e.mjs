// Essai de bout en bout du parcours (étape 10) : des écrans reliés dans le
// vrai éditeur, essayés dans Chromium, lus par un vrai client MCP. Voir
// docs/26-parcours.md.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { chromium } from "playwright";
import { openBlank } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;
const EXAMPLE = fileURLToPath(new URL("../../../examples/shopyline.wordmobile.json", import.meta.url));
const headers = { Authorization: `Bearer ${TOKEN}` };

async function api(method, path, body) {
  const res = await fetch(`${API}${path}`, { method, headers: { ...headers, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  assert.ok(res.ok, `${method} ${path} : ${res.status}`);
  return res.json();
}

test("des écrans reliés se parcourent, et Claude Code reçoit les liens", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const [org] = await api("GET", "/v1/orgs");
  const name = `Parcours ${Date.now()}`;
  const project = await api("POST", `/v1/orgs/${org.id}/projects`, { name });
  await api("PUT", `/v1/projects/${project.id}/design`, JSON.parse(await readFile(EXAMPLE, "utf8")));

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const client = new Client({ name: "essai-parcours", version: "1.0.0" });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
    await openBlank(p, EDITOR);
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.locator(`[data-open="${name}"]`).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    // Relier : la bannière, une carte et un onglet ; puis un retour.
    const el = (id) => p.locator(`.phone [data-wm-id="${id}"]`);
    const pick = async (id) => el(id).click({ position: { x: 4, y: 4 } });
    await pick("promo-cta");
    await p.getByLabel("Ouvrir l'écran").selectOption({ label: "Connexion" });
    await p.getByLabel("Transition").selectOption("modal");
    await pick("product-1");
    await p.getByLabel("Ouvrir l'écran").selectOption({ label: "Connexion" });
    await pick("tabs");
    await p.getByLabel("Onglet « Accueil » : ouvrir").selectOption({ label: "Accueil" });
    await p.getByLabel("Écrans").getByRole("button", { name: "Connexion" }).click();
    await pick("signup");
    await p.getByLabel("Ouvrir l'écran").selectOption({ label: "← écran précédent" });
    await p.keyboard.press("Control+s");
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();
    await p.getByLabel("Écrans").getByRole("button", { name: "Accueil" }).click();

    // Parcourir : le défilement de l'accueil est retrouvé au retour.
    await p.getByRole("tab", { name: "Parcours" }).click();
    const shown = (id) => p.locator(`[data-flow-screen="${id}"]`);
    const settled = async (id) => {
      await shown(id).waitFor();
      await p.waitForFunction((s) => document.querySelector(`[data-flow-screen="${s}"]`).getAnimations().every((a) => a.playState === "finished"), id);
    };
    // Un toucher sans lien éclaire les zones reliées.
    if (SHOTS) await p.locator(".toast").waitFor({ state: "detached" });
    await shown("home").locator('[data-wm-id="hello"]').click();
    await p.locator(".flow-hint").waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/parcours.png` });
    await shown("home").locator('[data-wm-id="products"]').evaluate((n) => (n.scrollLeft = 20));
    const before = await shown("home").locator('[data-wm-id="products"]').evaluate((n) => n.scrollLeft);
    await shown("home").locator('[data-wm-id="promo-cta"]').click();
    await settled("login");
    // L'écran affiché couvre tout le téléphone, et l'accueil ne se touche plus.
    const box = await shown("login").boundingBox();
    const phone = await p.locator(".flow-phone").boundingBox();
    assert.ok(Math.abs(box.width - phone.width) < 22 && Math.abs(box.height - phone.height) < 22, JSON.stringify({ box, phone }));
    assert.equal(await p.locator(".flow-layer[inert]").count(), 1);
    await p.getByRole("list", { name: "Chemin suivi" }).getByText("Connexion").waitFor();
    await shown("login").locator('[data-wm-id="signup"]').click();
    await shown("home").waitFor();
    await p.locator(".flow-leave").waitFor({ state: "detached" });
    assert.equal(await shown("home").locator('[data-wm-id="products"]').evaluate((n) => n.scrollLeft), before);
    await shown("home").locator('[data-wm-id="product-1"]').click();
    await settled("login");
    await p.getByRole("button", { name: "↺ Recommencer" }).click();
    await shown("home").waitFor();

    await client.connect(new StreamableHTTPClientTransport(new URL(`${API}/mcp`), { requestInit: { headers } }));
    const { screens } = (await client.callTool({ name: "list_screens", arguments: { project_id: project.id } })).structuredContent;
    assert.deepEqual(screens.map((s) => s.opens), [["home", "login"], []]);
    const read = async (screen_id) => (await client.callTool({ name: "get_screen", arguments: { project_id: project.id, screen_id, target: "flutter" } })).structuredContent;
    const home = await read("home");
    assert.match(home.brief, /button `promo-cta` « Voir les offres » : ouvre l'écran « Connexion » \(`login`\), transition \*\*modal\*\*/);
    assert.ok(home.target.navigation.transitions.modal);
    const login = await read("login");
    assert.match(login.brief, /button `signup` « Créer un compte » : revient à l'écran précédent/);
    assert.match(login.brief, /On arrive ici depuis : « Accueil » \(`home`\)/);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
    await client.close();
  }
});
