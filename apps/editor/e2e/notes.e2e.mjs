// Essai de bout en bout des notes (étape 9) : écrites dans le vrai éditeur,
// lues par un vrai client MCP. Voir docs/25-notes.md.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { chromium } from "playwright";
import { moreTools, openBlank } from "./open.mjs";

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

test("une note posée dans l'éditeur arrive à Claude Code, puis disparaît une fois réglée", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const [org] = await api("GET", "/v1/orgs");
  const name = `Notes ${Date.now()}`;
  const project = await api("POST", `/v1/orgs/${org.id}/projects`, { name });
  await api("PUT", `/v1/projects/${project.id}/design`, JSON.parse(await readFile(EXAMPLE, "utf8")));

  const client = new Client({ name: "essai-notes", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${API}/mcp`), { requestInit: { headers } }));
  const read = async () => (await client.callTool({ name: "get_screen", arguments: { project_id: project.id, screen_id: "home", target: "react-native" } })).structuredContent;

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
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

    await moreTools(p);
    await p.getByRole("tab", { name: "Notes" }).click();
    const phone = p.locator(".phone");
    const add = async (id, label, text) => {
      if (id) await phone.locator(`[data-wm-id="${id}"]`).click({ position: { x: 4, y: 4 } });
      await p.getByLabel(label).fill(text);
      await p.keyboard.press("Control+Enter");
      await p.getByRole("list", { name: "Notes à faire" }).getByText(text).waitFor();
    };
    await add(null, "Note sur tout l'écran", "Garder la barre d'onglets visible quand on défile.");
    await add("promo-title", /Note sur : Texte promo-title/, "Deux lignes au plus, puis des points de suspension.");
    await add("product-1", /Note sur : Carte product-1/, "Au toucher, ouvrir la fiche du produit.");
    await p.getByText("Enregistrez le design pour que Claude Code").waitFor();

    // Chaque pastille est visible et cliquable, dans le téléphone.
    const badges = phone.locator(".wm-notes");
    assert.equal(await badges.count(), 3);
    for (const b of await badges.all()) await b.click({ trial: true });

    await p.keyboard.press("Control+s");
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();
    await p.getByText("Claude Code recevra ces notes").waitFor();
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.screenshot({ path: `${SHOTS}/notes.png` });
    }

    let s = await read();
    assert.equal(s.open_notes, 3);
    assert.match(s.brief, /## Notes à appliquer/);
    assert.match(s.brief, /1\. column `page` \(tout l'écran\) :\n {3}> Garder la barre/);
    assert.match(s.brief, /card `product-1` :\n {3}> Au toucher, ouvrir la fiche/);

    // Réglée : elle reste dans l'éditeur, plus dans le brief.
    await badges.first().click();
    await p.getByRole("listitem").filter({ hasText: "Au toucher" }).getByRole("button", { name: "✓ Réglée" }).click();
    await p.keyboard.press("Control+s");
    await p.locator(".toast", { hasText: "révision 3" }).waitFor();
    s = await read();
    assert.equal(s.open_notes, 2);
    assert.ok(!JSON.stringify(s).includes("ouvrir la fiche"));
    await p.getByRole("list", { name: "Notes réglées" }).getByText("Au toucher").waitFor();
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
    await client.close();
  }
});
