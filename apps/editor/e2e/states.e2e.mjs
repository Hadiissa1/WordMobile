// Essai de bout en bout des états d'écran (étape 14) : repérer ce qui manque,
// le créer d'un clic, en demander un à l'IA, et vérifier ce que reçoit Claude
// Code. Voir docs/34-etats.md.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH, WM_AI : comme ai.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { chromium } from "playwright";
import { moreTools } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;
const headers = { Authorization: `Bearer ${TOKEN}` };

test("les états oubliés sont repérés, dessinés, et Claude Code ne les prend pas pour des pages", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const client = new Client({ name: "essai-etats", version: "1.0.0" });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    const name = `États ${Date.now()}`;
    await p.goto(EDITOR);
    await p.getByText("Je ne sais pas").click();
    await p.getByRole("radio", { name: /^E-commerce/ }).check();
    await p.getByRole("button", { name: "Commencer", exact: true }).click();
    await p.locator(".badge.ok").waitFor();
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByLabel("Nom du nouveau projet").fill(name);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    const screens = p.getByRole("navigation", { name: "Écrans" });
    const tab = (label) => screens.getByRole("button", { name: label, exact: true });
    const pages = await screens.getByRole("button").count();
    await tab("Panier").click();
    await moreTools(p);
    await p.getByRole("tab", { name: "États" }).click();

    // Le panier vide : un clic, et on le voit.
    const states = p.getByRole("list", { name: "États de l'écran" });
    assert.equal(await states.locator(".state-missing").count(), 3);
    await p.getByRole("button", { name: "Créer l'état vide" }).click();
    await p.locator(".phone").getByText("Votre panier est vide").waitFor();
    await p.locator(".badge.ok").waitFor();
    assert.equal(await tab("Panier · vide").getAttribute("aria-current"), "true");

    // Un état demandé à l'IA est rangé au même endroit.
    if (process.env.WM_AI === "1") {
      await p.getByRole("button", { name: "Dessiner l'état erreur avec l'IA" }).click();
      // Le texte arrive juste après l'ouverture du panneau.
      await p.waitForFunction(() => [...document.querySelectorAll(".ai-panel textarea")].some((t) => t.value.startsWith("L'état « erreur » de l'écran « Panier »")));
      await p.locator('.phone [data-wm-id="ai-title"]').waitFor({ timeout: 30_000 });
      assert.equal(await tab("Panier · erreur").getAttribute("aria-current"), "true");
      await moreTools(p);
      await p.getByRole("tab", { name: "États" }).click();
      assert.equal(await states.locator(".state-missing").count(), 1);
    }

    // Une seule demande est partie : pas de deuxième écran de l'IA.
    assert.equal(await tab("Écran de l'IA").count(), 0);

    // Tout le reste d'un coup.
    await p.getByRole("button", { name: "＋ Créer tous les états manquants" }).click();
    await p.getByText("Aucun état ne manque.").waitFor();
    await p.locator(".badge.ok").waitFor();
    await tab("Catalogue").click();
    // Les états des autres écrans n'encombrent pas la barre.
    assert.equal(await screens.getByRole("button").count(), pages + 3);
    await tab("Catalogue · chargement").click();
    const pulses = await p.locator(".phone").evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations === Infinity).length);
    assert.ok(pulses > 0, "le chargement doit pulser");
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.screenshot({ path: `${SHOTS}/etats.png` });
    }

    // Aucun état ne déborde du téléphone en largeur.
    const total = await p.evaluate(() => JSON.parse(Object.values(localStorage).find((v) => v.includes('"screens"'))).design.screens.filter((s) => !s.state).map((s) => s.name));
    for (const page of total) {
      await tab(page).click();
      for (const label of (await screens.getByRole("button").allTextContents()).filter((n) => n.startsWith(`${page} · `))) {
        await tab(label).click();
        const wide = await p.locator(".phone [data-wm-id]").evaluateAll((els) => {
          const edge = document.querySelector(".phone").getBoundingClientRect().right + 1;
          return els.filter((e) => !e.closest(".wm-row") && e.getBoundingClientRect().right > edge).map((e) => e.dataset.wmId);
        });
        assert.deepEqual(wide, [], label);
        if (process.env.WM_ALL_PAGES) await p.locator(".phone").screenshot({ path: `${process.env.WM_ALL_PAGES}/${label.replace(/[^\p{L}]+/gu, "_")}.png` });
      }
    }

    await p.keyboard.press("Control+s");
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();
    const project = (await (await fetch(`${API}/v1/orgs/${(await (await fetch(`${API}/v1/orgs`, { headers })).json())[0].id}/projects`, { headers })).json()).items.find((x) => x.name === name);
    await client.connect(new StreamableHTTPClientTransport(new URL(`${API}/mcp`), { requestInit: { headers } }));
    const list = (await client.callTool({ name: "list_screens", arguments: { project_id: project.id } })).structuredContent.screens;
    const cart = list.find((s) => s.name === "Panier");
    assert.equal(cart.state, undefined);
    assert.ok(!list.some((s) => s.name === "Écran de l'IA"));
    const own = list.filter((s) => s.state?.of === cart.id);
    assert.deepEqual(own.map((s) => s.state.kind).sort(), ["empty", "error", "loading"]);
    const get = async (id) => (await client.callTool({ name: "get_screen", arguments: { project_id: project.id, screen_id: id, target: "react-native" } })).structuredContent.brief;
    assert.match(await get(cart.id), /## États de cet écran/);
    const loading = await get(own.find((s) => s.state.kind === "loading").id);
    assert.match(loading, /## Un état, pas une page/);
    assert.match(loading, /pulse/);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
    await client.close();
  }
});
