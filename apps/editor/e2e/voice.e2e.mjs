// Essai de bout en bout de la dictée (étape 18) : un téléphone émulé dicte une
// demande, l'éditeur la passe à l'IA (faux serveur Claude), le téléphone voit
// le résultat puis l'annule. Voir docs/38-dictee-vocale.md.
//
// Chromium émulé n'a pas de service de reconnaissance vocale : la voix est
// simulée ici, tout le reste est vrai.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, WM_AI, CHROMIUM_PATH : comme ai.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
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

/** Remplace la reconnaissance vocale : la phrase arrive en trois fois, comme sur Android. */
function fakeVoice() {
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() {
      const say = (...texts) => this.onresult?.({ results: texts.map((transcript) => [{ transcript }]) });
      setTimeout(() => say("ajoute"), 50);
      setTimeout(() => say("ajoute", "ajoute la livraison"), 100);
      setTimeout(() => say("ajoute", "ajoute la livraison", "ajoute la livraison offerte"), 150);
    }
    stop() {
      this.onend?.();
    }
    abort() {
      this.onend?.();
    }
  };
}

test("une demande dictée sur le téléphone change le design, puis s'annule", { timeout: 90_000, skip: process.env.WM_AI !== "1" && "WM_AI=1 et le faux serveur Claude sont nécessaires" }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const [org] = await api("GET", "/v1/orgs");
  const name = `Dictée ${Date.now()}`;
  const project = await api("POST", `/v1/orgs/${org.id}/projects`, { name });
  await api("PUT", `/v1/projects/${project.id}/design`, JSON.parse(await readFile(EXAMPLE, "utf8")));

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const problems = [];
    const watch = (p) => {
      p.setDefaultTimeout(15_000);
      p.on("pageerror", (e) => problems.push(e.message));
      p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
    };
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    watch(p);
    await openBlank(p, EDITOR);
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.locator(`[data-open="${name}"]`).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();
    await p.getByRole("button", { name: "Sur téléphone" }).click();
    const opened = p.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/phone-preview"));
    await p.getByRole("button", { name: "Afficher le QR code" }).click();
    const { secret } = await (await opened).json();

    const context = await browser.newContext({ ...devices["iPhone 15"], locale: "fr-FR" });
    await context.addInitScript(fakeVoice);
    const phone = await context.newPage();
    watch(phone);
    await phone.goto(`${EDITOR}/telephone#${secret}`);
    await phone.locator('[data-flow-screen="home"]').waitFor();
    // Lecture seule tant que l'éditeur n'accepte pas.
    const ask = phone.getByRole("button", { name: "Demander un changement" });
    assert.equal(await ask.count(), 0);
    await p.getByLabel("Accepter les demandes de ce téléphone").check();
    await ask.waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/dictee-autoriser.png` });
    await p.getByRole("button", { name: "Fermer" }).click();

    // Un autre écran que celui de l'éditeur : c'est celui du téléphone qui change.
    await phone.getByRole("button", { name: "Menu de l'aperçu" }).tap();
    await phone.getByRole("button", { name: "Connexion" }).tap();
    await ask.tap();
    await phone.getByRole("button", { name: "Dicter" }).tap();
    if (SHOTS) await phone.screenshot({ path: `${SHOTS}/dictee-accord.png` });
    await phone.getByRole("button", { name: "Utiliser le micro" }).tap();
    const text = phone.getByLabel("Votre demande");
    for (let n = 0; n < 50 && !(await text.inputValue()).endsWith("offerte"); n++) await phone.waitForTimeout(50);
    assert.equal(await text.inputValue(), "ajoute la livraison offerte");
    if (SHOTS) await phone.screenshot({ path: `${SHOTS}/dictee-telephone.png` });
    await phone.getByRole("button", { name: "Arrêter la dictée" }).tap();
    await text.fill("Ajoute « Livraison offerte » en bas");
    await phone.getByRole("button", { name: "Envoyer à l'IA" }).tap();
    await p.locator(".toast", { hasText: "Demande du téléphone" }).waitFor();

    const shown = phone.locator('[data-flow-screen="login"]');
    await shown.getByText("Livraison offerte").waitFor();
    await phone.getByText("C'est fait.").waitFor();
    if (SHOTS) {
      await phone.waitForTimeout(600);
      await phone.screenshot({ path: `${SHOTS}/dictee-fait.png` });
      await p.screenshot({ path: `${SHOTS}/dictee-editeur.png` });
    }
    // Rien n'est enregistré sans la personne.
    assert.equal((await api("GET", `/v1/projects/${project.id}/design`)).revision, 1);

    await phone.getByRole("button", { name: "Annuler" }).tap();
    await phone.getByText("Changement annulé.").waitFor();
    await shown.getByText("Livraison offerte").waitFor({ state: "detached" });
    await phone.getByRole("button", { name: "OK" }).tap();

    // Refermé dans l'éditeur : le micro disparaît du téléphone.
    await p.getByRole("button", { name: "● Téléphone connecté" }).click();
    await p.getByLabel("Accepter les demandes de ce téléphone").uncheck();
    await ask.waitFor({ state: "detached" });
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
