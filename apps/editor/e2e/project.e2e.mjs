// Essai de bout en bout de l'import d'un vrai projet (étape 6) : Claude Code
// envoie le profil du projet (ici par l'API, comme push_project_profile), puis
// l'éditeur le montre et reprend son thème. Voir docs/22-import-projet.md.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { openBlank } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;

async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = res.status === 204 ? null : await res.json();
  assert.ok(res.ok, `${method} ${path} : ${res.status} ${JSON.stringify(json)}`);
  return json;
}

test("recevoir le profil du vrai projet et reprendre son thème", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
    await openBlank(p, EDITOR);

    // Un écran avec une bannière, enregistré dans un nouveau projet.
    await p.locator('[data-palette="banner"]').click();
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByText("Connecté").waitFor();
    const name = `Import ${Date.now()}`;
    await p.getByLabel("Nom du nouveau projet").fill(name);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    // Rien reçu pour l'instant.
    await p.getByRole("tab", { name: "Projet" }).click();
    await p.getByText(`Aucun profil reçu pour « ${name} ».`).waitFor();

    // Claude Code envoie le profil de la démo React Native, couleur principale vert sapin.
    const orgs = await api("GET", "/v1/orgs");
    let project;
    for (let after = ""; !project; ) {
      const page = await api("GET", `/v1/orgs/${orgs[0].id}/projects${after && `?after=${after}`}`);
      project = page.items.find((x) => x.name === name);
      if (!page.next) break;
      after = page.next;
    }
    assert.ok(project, "projet introuvable");
    const profile = JSON.parse(await readFile(new URL("../../../examples/projects/demo-react-native.project.json", import.meta.url), "utf8"));
    profile.theme.tokens.color.primary = "#0F766E";
    await api("PUT", `/v1/projects/${project.id}/project-profile`, profile);

    await p.getByRole("button", { name: "Vérifier à nouveau" }).click();
    await p.getByText(profile.name, { exact: true }).waitFor();
    await p.getByText("ProductCard", { exact: true }).waitFor();
    await p.locator(".project-changes", { hasText: "color.primary" }).waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/projet.png` });

    // Reprendre le thème : la bannière passe au vert du projet, puis annuler.
    const banner = p.locator('.phone [data-wm-id="banner"]');
    const before = await banner.evaluate((e) => getComputedStyle(e).backgroundColor);
    await p.getByRole("button", { name: "Reprendre le thème du projet" }).click();
    await p.getByText(/Thème repris/).waitFor();
    assert.equal(await banner.evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(15, 118, 110)");
    assert.ok(await p.locator(".badge.ok").isVisible(), "le design doit rester valide");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/projet-theme-repris.png` });
    await p.getByRole("button", { name: "Annuler", exact: true }).click();
    assert.equal(await banner.evaluate((e) => getComputedStyle(e).backgroundColor), before);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
