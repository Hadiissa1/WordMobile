// Essai de bout en bout : choisir une partie de l'écran ou une place vide,
// puis y ajouter ou la modifier, à la main et avec l'IA (docs/29).
//
//   WM_AI=1 : la partie IA (serveur branché sur e2e/fake-claude.mjs)
//   WM_EDITOR_URL, WM_TOKEN, CHROMIUM_PATH, WM_SCREENSHOTS : comme les autres essais
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { openBlank } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;

const launch = () => chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

async function open(browser) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const problems = [];
  p.on("pageerror", (e) => problems.push(e.message));
  p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await openBlank(p, EDITOR);
  return { p, problems };
}

const bar = (p) => p.getByRole("toolbar", { name: "Zone choisie" });
const kids = (p, id) => p.locator(`.phone [data-wm-id="${id}"] > [data-wm-id]`).evaluateAll((els) => els.map((e) => e.dataset.wmId));

/** Trace un rectangle, en fractions de la boîte du téléphone. */
async function circle(p, [x0, y0, x1, y1]) {
  await p.getByRole("button", { name: /Entourer une zone/ }).click();
  const b = await p.getByTestId("zone-overlay").boundingBox();
  await p.mouse.move(b.x + b.width * x0, b.y + b.height * y0);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width * ((x0 + x1) / 2), b.y + b.height * ((y0 + y1) / 2));
  await p.mouse.move(b.x + b.width * x1, b.y + b.height * y1);
  await p.mouse.up();
}

test("à la main : place vide, zone entourée, réglages", { timeout: 60_000 }, async () => {
  const browser = await launch();
  try {
    const { p, problems } = await open(browser);
    await p.locator('[data-palette="title"]').click();
    await p.locator('[data-palette="body"]').click();

    // Un clic sur le vide, sous le texte : le repère, puis un ajout à cet endroit.
    const content = await p.locator('.phone [data-wm-id="content"]').boundingBox();
    await p.mouse.click(content.x + content.width / 2, content.y + content.height * 0.7);
    await p.getByTestId("place-marker").waitFor();
    await bar(p).getByText("après « text »").waitFor();
    await bar(p).getByRole("button", { name: "Diagramme" }).click();
    assert.deepEqual(await kids(p, "content"), ["title", "text", "diagram"]);
    assert.equal(await p.getByTestId("place-marker").count(), 0);
    // Au-dessus de tout : en premier.
    await p.mouse.click(content.x + content.width / 2, content.y + 4);
    await bar(p).getByText("en premier").waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/zone-place.png` });
    await bar(p).getByRole("button", { name: "Bouton" }).click();
    assert.deepEqual(await kids(p, "content"), ["button", "title", "text", "diagram"]);

    // Entourer une place vide en bas : l'objet 3D prend sa taille.
    await circle(p, [0.06, 0.72, 0.94, 0.96]);
    await bar(p).getByText("après « diagram »").waitFor();
    await bar(p).getByRole("button", { name: "Objet 3D" }).click();
    const scene = p.locator('.phone [data-wm-id="scene"]');
    const height = await scene.evaluate((e) => e.offsetHeight);
    assert.ok(Math.abs(height - 0.24 * 852) < 6, `hauteur ${height}`);
    // Le rendu 3D a vraiment des pixels.
    const inked = await scene.locator("canvas").evaluate((c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3 && v > 0).length);
    assert.ok(inked > 2000, `pixels peints : ${inked}`);

    // Entourer un élément le choisit ; on le règle à la main.
    const phone = await p.locator(".phone").boundingBox();
    const d = await p.locator('.phone [data-wm-id="diagram"]').boundingBox();
    const f = (v, o, s) => (v - o) / s;
    await circle(p, [f(d.x + 4, phone.x, phone.width), f(d.y - 2, phone.y, phone.height), f(d.x + d.width - 4, phone.x, phone.width), f(d.y + d.height, phone.y, phone.height)]);
    await bar(p).getByText("Diagramme « diagram »").waitFor();
    await p.getByRole("button", { name: "+ Étape", exact: true }).click();
    assert.equal(await p.locator('.phone [data-wm-id="diagram"] [data-node]').count(), 5);
    assert.ok(await p.locator(".badge.ok").isVisible(), "le design doit rester valide");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/zone-main.png` });
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});

test("avec l'IA : ajouter à la place choisie, puis modifier la sélection", { skip: process.env.WM_AI !== "1" && "WM_AI=1 pour lancer cet essai", timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await launch();
  try {
    const { p, problems } = await open(browser);
    await p.locator('[data-palette="banner"]').click();
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByText("Connecté").waitFor();
    await p.getByLabel("Nom du nouveau projet").fill(`Zone ${Date.now()}`);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    // Une place vide entourée sous la bannière, puis la demande.
    await circle(p, [0.06, 0.4, 0.94, 0.75]);
    await bar(p).getByRole("button", { name: "✦ Avec l'IA" }).click();
    await p.getByRole("radio", { name: /Ajouter à la place choisie/, checked: true }).waitFor();
    await p.getByRole("button", { name: "Un diagramme" }).click();
    await p.getByLabel(/Votre demande/).pressSequentially("les étapes de la livraison");
    assert.equal(await p.getByLabel(/Votre demande/).inputValue(), "Un diagramme : les étapes de la livraison");
    await p.getByRole("button", { name: "Demander à l'IA" }).click();
    await p.getByText("Proposition appliquée.").waitFor({ timeout: 30_000 });
    assert.deepEqual(await kids(p, "content"), ["banner", "ai-steps"]);
    assert.ok(await p.locator(".badge.ok").isVisible(), "le design doit rester valide");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/zone-ia.png` });

    // Modifier la bannière, contenu compris.
    await p.locator('.phone [data-wm-id="banner"]').click({ position: { x: 4, y: 4 } });
    await bar(p).getByRole("button", { name: /Modifier « banner »/ }).click();
    await p.getByRole("radio", { name: /Modifier la sélection, contenu compris/, checked: true }).waitFor();
    await p.getByLabel(/Votre demande/).fill("Ajoute que la livraison est offerte");
    await p.getByRole("button", { name: "Demander à l'IA" }).click();
    await p.locator('.phone [data-wm-id="ai-note"]').waitFor({ timeout: 30_000 });
    // Le changement attend d'être accepté (docs/32).
    await p.getByRole("button", { name: "Tout accepter" }).click();
    assert.deepEqual(await kids(p, "banner"), ["banner-title", "banner-cta", "ai-note"]);

    // Le serveur accepte le tout.
    await p.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
