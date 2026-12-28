// Essai de bout en bout d'un projet qui se met à jour tout seul
// (docs/57-projet-a-jour.md) : un assistant dessine par le vrai serveur MCP
// pendant que la personne travaille dans le studio.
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
const EXAMPLE = new URL("../../../examples/shopyline.wordmobile.json", import.meta.url);

async function api(method, path, body, headers = {}) {
  const res = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", ...headers }, body: body && JSON.stringify(body) });
  assert.ok(res.ok, `${method} ${path} : ${res.status}`);
  return res.json();
}

/** L'assistant ajoute un texte en haut d'une page. */
async function assistant(projectId, screen, content) {
  const r = await api("POST", "/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "insert_element", arguments: { project_id: projectId, screen_id: screen.id, parent_id: screen.root.id, element: { id: "assistant", type: "text", content } } } }, { "MCP-Protocol-Version": "2025-11-25" });
  assert.equal(r.result.isError, false, JSON.stringify(r.result.content));
}

test("ce que l'assistant dessine arrive dans le studio ouvert, sans rien perdre", { timeout: 60_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const design = JSON.parse(await readFile(EXAMPLE, "utf8"));
  const [org] = await api("GET", "/v1/orgs");
  const name = `À jour ${Date.now()}`;
  const project = await api("POST", `/v1/orgs/${org.id}/projects`, { name });
  await api("PUT", `/v1/projects/${project.id}/design`, design);

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(12_000);
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    await openBlank(p, EDITOR);
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.locator(`[data-open="${name}"]`).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    await assistant(project.id, design.screens[0], "Bonjour de Claude");
    const phone = p.locator(".phone").first();
    await phone.getByText("Bonjour de Claude").waitFor();
    await p.locator(".toast", { hasText: "Mis à jour depuis le projet en ligne" }).waitFor();

    // La personne ajoute une légende ; l'assistant, un autre texte au même moment.
    await p.getByRole("tab", { name: "Ajouter", exact: true }).click();
    await p.getByRole("button", { name: /^Légende/ }).first().click();
    await phone.locator('[data-wm-id="caption"]').waitFor();
    await assistant(project.id, design.screens[0], "Encore Claude");
    await phone.getByText("Encore Claude").waitFor();
    await p.locator(".toast", { hasText: "Vos changements sont gardés" }).waitFor();
    assert.equal(await phone.locator('[data-wm-id="caption"]').count(), 1);

    await p.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await p.locator(".toast", { hasText: "Enregistré en ligne (révision 4)" }).waitFor();
    const text = JSON.stringify((await api("GET", `/v1/projects/${project.id}/design`)).document);
    for (const part of ["Bonjour de Claude", "Encore Claude", '"caption"']) assert.ok(text.includes(part), part);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
