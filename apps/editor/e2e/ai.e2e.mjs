// Essai de bout en bout de l'IA (étape 4) : le vrai éditeur, le vrai
// serveur Rust (file de tâches, quotas, validation) et un faux serveur
// Claude (e2e/fake-claude.mjs). Voir docs/20-ia.md.
//
//   WM_AI=1         active cet essai (le serveur doit être branché sur le faux Claude)
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { openBlank } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;

test("demander à l'IA de restyler une zone, puis de créer un écran", { skip: process.env.WM_AI !== "1" && "WM_AI=1 pour lancer cet essai", timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    await openBlank(p, EDITOR);

    // Un écran avec une bannière, enregistré dans un nouveau projet.
    await p.locator('[data-palette="banner"]').click();
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByText("Connecté").waitFor();
    await p.getByLabel("Nom du nouveau projet").fill(`IA ${Date.now()}`);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    // Restyler seulement la bannière.
    await p.locator('.phone [data-wm-id="banner"]').click({ position: { x: 4, y: 4 } });
    await p.getByRole("tab", { name: /IA/ }).click();
    await p.getByText(/aujourd'hui/).waitFor();
    await p.getByRole("radio", { name: /Restyler la sélection/ }).check();
    await p.getByLabel(/Votre demande/).fill("Plus doux, coins très ronds");
    // D'un coup, sans relecture (la relecture a son essai : review.e2e.mjs).
    await p.getByRole("checkbox", { name: /un par un/ }).uncheck();
    await p.getByRole("button", { name: "Demander à l'IA" }).click();
    await p.getByText("Proposition appliquée.").waitFor({ timeout: 30_000 });
    await p.getByText(/Coins entièrement arrondis/).waitFor();
    const radius = await p.locator('.phone [data-wm-id="banner"]').evaluate((e) => getComputedStyle(e).borderTopLeftRadius);
    assert.equal(radius, "999px");
    assert.ok(await p.locator(".badge.ok").isVisible(), "le design doit rester valide");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/ia-zone.png` });

    // Annuler la proposition, puis demander un nouvel écran.
    await p.getByRole("button", { name: "Annuler la proposition" }).click();
    assert.notEqual(await p.locator('.phone [data-wm-id="banner"]').evaluate((e) => getComputedStyle(e).borderTopLeftRadius), "999px");
    await p.getByRole("radio", { name: /Créer un nouvel écran/ }).check();
    await p.getByLabel(/Votre demande/).fill("Un écran de bienvenue");
    await p.getByRole("button", { name: "Demander à l'IA" }).click();
    await p.getByText("Nouvel écran ajouté.").waitFor({ timeout: 30_000 });
    await p.getByRole("button", { name: "Écran de l'IA" }).waitFor();
    assert.equal(await p.locator('.phone [data-wm-id="ai-title"]').textContent(), "Proposé par l'IA");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/ia-ecran.png` });

    // Enregistrer : le serveur accepte le résultat.
    await p.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
