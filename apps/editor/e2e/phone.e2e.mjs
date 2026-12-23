// Essai de bout en bout de l'aperçu sur téléphone (étape 11) : le QR code du
// vrai éditeur est lu, puis ouvert dans un téléphone émulé, sans compte. Voir
// docs/27-apercu-telephone.md.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import jsQR from "jsqr";
import { chromium, devices } from "playwright";
import { openBlank } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;
const EXAMPLE = fileURLToPath(new URL("../../../examples/shopyline.wordmobile.json", import.meta.url));

async function api(method, path, body) {
  const res = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  assert.ok(res.ok, `${method} ${path} : ${res.status}`);
  return res.json();
}

/** Lit le QR code tel qu'il est affiché à l'écran. */
async function scan(page) {
  const shot = await page.getByRole("img", { name: "QR code de l'aperçu" }).screenshot();
  const { data, width, height } = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d");
    canvas.drawImage(image, 0, 0);
    return { data: [...canvas.getImageData(0, 0, image.width, image.height).data], width: image.width, height: image.height };
  }, shot.toString("base64"));
  const code = jsQR(Uint8ClampedArray.from(data), width, height);
  assert.ok(code, "QR code illisible");
  return code.data;
}

test("le téléphone ouvre le QR code et suit l'éditeur", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const [org] = await api("GET", "/v1/orgs");
  const name = `Téléphone ${Date.now()}`;
  const project = await api("POST", `/v1/orgs/${org.id}/projects`, { name });
  const design = JSON.parse(await readFile(EXAMPLE, "utf8"));
  await api("PUT", `/v1/projects/${project.id}/design`, design);

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const problems = [];
    const watch = (p) => {
      p.on("pageerror", (e) => problems.push(e.message));
      p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
    };
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    watch(p);
    p.setDefaultTimeout(10_000);
    await openBlank(p, EDITOR);
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.locator(`[data-open="${name}"]`).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();
    await p.locator('.phone [data-wm-id="promo-cta"]').click({ position: { x: 4, y: 4 } });
    await p.getByLabel("Ouvrir l'écran").selectOption({ label: "Connexion" });

    await p.getByRole("button", { name: "Sur téléphone" }).click();
    await p.getByRole("button", { name: "Afficher le QR code" }).click();
    const url = await scan(p);
    assert.match(url, /\/telephone#wmp_[\w-]{43}$/);

    // Un téléphone : autre contexte, donc ni session ni brouillon.
    const context = await browser.newContext(devices["iPhone 15"]);
    const phone = await context.newPage();
    watch(phone);
    phone.setDefaultTimeout(10_000);
    const loaded = [];
    phone.on("request", (r) => loaded.push(r.url()));
    await phone.goto(url);
    const shown = (id) => phone.locator(`[data-flow-screen="${id}"]`);
    await shown("home").waitFor();
    // Ni validateur ni éditeur chargés ; le secret n'est dans aucune adresse demandée.
    assert.deepEqual(loaded.filter((u) => u.includes(".wasm") || u.includes("wmp_")), []);
    // Taille réelle : l'écran remplit le téléphone, sans rien qui dépasse.
    const { width, height } = phone.viewportSize();
    const box = await shown("home").boundingBox();
    assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, width, height]);
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), width);
    await p.getByRole("status").getByText("● Téléphone connecté").waitFor();
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await phone.waitForTimeout(800);
      await p.screenshot({ path: `${SHOTS}/telephone-editeur.png` });
      await phone.screenshot({ path: `${SHOTS}/telephone.png` });
    }
    await p.getByRole("button", { name: "Fermer" }).click();

    // Un texte modifié dans l'éditeur arrive sans enregistrer.
    await p.locator('.phone [data-wm-id="hello"]').click();
    await p.getByLabel(/^Texte/).fill("Salut depuis l'éditeur");
    const t0 = Date.now();
    await shown("home").getByText("Salut depuis l'éditeur").waitFor({ timeout: 5000 });
    console.log(`changement visible sur le téléphone après ${Date.now() - t0} ms`);
    assert.equal((await api("GET", `/v1/projects/${project.id}/design`)).revision, 1);

    // Au doigt : le lien marche, puis retour par le menu.
    await shown("home").locator('[data-wm-id="promo-cta"]').tap();
    await shown("login").waitFor();
    await phone.getByRole("button", { name: "Menu de l'aperçu" }).tap();
    if (SHOTS) await phone.screenshot({ path: `${SHOTS}/telephone-menu.png` });
    await phone.getByRole("button", { name: "← Écran précédent" }).tap();
    await shown("home").waitFor();
    await phone.getByRole("button", { name: "Menu de l'aperçu" }).tap();
    await phone.getByRole("button", { name: /Écran entier/ }).tap();
    const whole = await shown("home").boundingBox();
    assert.ok(whole.height <= height + 1 && whole.width <= width + 1 && Math.abs(whole.height / whole.width - 852 / 393) < 0.02, JSON.stringify(whole));
    if (SHOTS) await phone.screenshot({ path: `${SHOTS}/telephone-entier.png` });

    // Le téléphone va sur l'écran ouvert dans l'éditeur, et passe en sombre.
    await p.getByLabel("Écrans").getByRole("button", { name: "Connexion" }).click();
    await shown("login").waitFor();
    await p.getByRole("button", { name: "☀ Clair" }).click();
    await phone.locator('.phone-stage[data-theme="dark"]').waitFor();

    // Arrêté depuis l'éditeur : le téléphone ne montre plus rien.
    await p.getByRole("button", { name: "● Téléphone connecté" }).click();
    await p.getByRole("button", { name: "Arrêter l'aperçu" }).click();
    await phone.getByRole("heading", { name: "Aperçu terminé" }).waitFor();
    assert.equal(await phone.locator("[data-flow-screen]").count(), 0);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
