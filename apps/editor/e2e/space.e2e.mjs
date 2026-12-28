// Essai de bout en bout de l'espace client (docs/58), avec le vrai serveur.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const EXAMPLE = new URL("../../../examples/shopyline.wordmobile.json", import.meta.url);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function api(method, path, body, headers = {}) {
  const raw = Buffer.isBuffer(body);
  const res = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": raw ? "image/png" : "application/json", ...headers }, body: raw ? body : body && JSON.stringify(body) });
  assert.ok(res.ok, `${method} ${path} : ${res.status} ${await res.clone().text()}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

test("gérer ses projets et passer en mode nuit", { timeout: 60_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const design = JSON.parse(await readFile(EXAMPLE, "utf8"));
  const [org] = await api("GET", "/v1/orgs");
  const name = `Espace ${Date.now()}`;
  const project = await api("POST", `/v1/orgs/${org.id}/projects`, { name });
  await api("PUT", `/v1/projects/${project.id}/design`, { ...design, project: name });
  await api("PUT", `/v1/projects/${project.id}/photos/vitrine.png`, PNG);

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    p.setDefaultTimeout(12_000);
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && /Content Security/.test(m.text()) && problems.push(m.text()));
    await p.goto(`${EDITOR}/espace`);
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    const card = (n) => p.locator(".space-project", { has: p.getByText(n, { exact: true }) });
    const act = async (n, what) => {
      await p.getByRole("button", { name: `Actions pour ${n}`, exact: true }).click();
      await p.getByRole("button", { name: what, exact: true }).click();
    };
    await card(name).locator(".wm-screen").first().waitFor();

    // La copie emporte le design et les photos.
    await act(name, "Faire une copie");
    const copy = `${name} (copie)`;
    await card(copy).waitFor();
    const all = (await api("GET", `/v1/orgs/${org.id}/projects?limit=100`)).items;
    const copied = all.find((x) => x.name === copy);
    assert.equal((await api("GET", `/v1/projects/${copied.id}/design`)).document.project, copy);
    assert.deepEqual((await api("GET", `/v1/projects/${copied.id}/photos`)).items.map((x) => x.name), ["vitrine.png"]);

    // Le nouveau nom vaut aussi pour le design.
    await act(copy, "Renommer");
    await p.getByLabel("Nouveau nom").fill(`${name} bis`);
    await p.getByRole("dialog").getByRole("button", { name: "Renommer" }).click();
    await card(`${name} bis`).waitFor();
    assert.equal((await api("GET", `/v1/projects/${copied.id}/design`)).document.project, `${name} bis`);

    await act(`${name} bis`, "Supprimer");
    await p.getByRole("button", { name: "Supprimer le projet" }).click();
    await p.locator(".toast", { hasText: "est supprimé" }).waitFor();
    assert.ok(!(await api("GET", `/v1/orgs/${org.id}/projects?limit=100`)).items.some((x) => x.id === copied.id));

    await p.getByRole("link", { name: "Activité" }).click();
    await p.getByText(`Projet « ${name} bis » supprimé`).waitFor();

    // Le mode nuit tient au rechargement et va jusqu'au studio, sans toucher à l'écran dessiné.
    await p.getByRole("switch", { name: "Mode nuit" }).click();
    await p.goto(`${EDITOR}/langage`);
    const colour = (sel) => p.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(await colour("html"), "rgb(18, 19, 28)");
    await p.getByText("Je ne sais pas").click();
    await p.getByRole("radio", { name: /^E-commerce/ }).check();
    await p.getByRole("button", { name: "Commencer", exact: true }).click();
    await p.locator(".badge.ok").waitFor();
    assert.equal(await colour(".left-panel"), "rgb(28, 30, 43)");
    assert.equal(await colour(".phone"), "rgb(255, 255, 255)");
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
    await api("DELETE", `/v1/projects/${project.id}`);
  }
});

test("sur un téléphone, l'espace d'exemple tient dans la largeur", { timeout: 30_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 375, height: 700 } });
    await p.goto(`${EDITOR}/espace?exemple`);
    for (const part of ["Projets", "Équipe", "Connecteurs", "Activité", "Compte"]) {
      await p.getByRole("navigation", { name: "Mon espace" }).getByRole("link", { name: part }).click();
      await p.waitForTimeout(150);
      assert.ok(await p.evaluate(() => document.querySelector(".space").scrollWidth <= innerWidth), part);
    }
  } finally {
    await browser.close();
  }
});
