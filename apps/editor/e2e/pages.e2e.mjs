// Essai de bout en bout : une page derrière chaque bouton, puis le scénario
// d'utilisation joué dans Chromium. Voir docs/28-pages-et-scenario.md.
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

test("chaque bouton reçoit sa page, le scénario se joue et Claude Code reçoit tout", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const [org] = await api("GET", "/v1/orgs");
  const name = `Pages ${Date.now()}`;
  const project = await api("POST", `/v1/orgs/${org.id}/projects`, { name });
  await api("PUT", `/v1/projects/${project.id}/design`, JSON.parse(await readFile(EXAMPLE, "utf8")));

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const client = new Client({ name: "essai-pages", version: "1.0.0" });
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

    await p.getByRole("tab", { name: "Parcours" }).click();
    await p.getByText("11 boutons sans page").waitFor();
    await p.getByRole("button", { name: "＋ Créer les pages et les relier" }).click();
    await p.locator(".toast", { hasText: "11 liens posés" }).waitFor();
    await p.waitForSelector(".badge.ok");

    // Le scénario se joue seul jusqu'au bout, et ce qui est touché se voit.
    const shown = (id) => p.locator(`[data-flow-screen="${id}"]`);
    await p.getByRole("button", { name: "▶ Jouer le scénario" }).click();
    await shown("sneakers-urban").waitFor({ timeout: 15_000 });
    const spot = await p.locator(".flow-top .wm-spot").boundingBox();
    const phone = await p.locator(".flow-phone").boundingBox();
    assert.ok(spot.y >= phone.y && spot.y + spot.height <= phone.y + phone.height + 1, JSON.stringify({ spot, phone }));
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.getByRole("button", { name: "⏸ Pause" }).click();
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${SHOTS}/scenario.png` });
      await p.getByRole("button", { name: "▶ Reprendre" }).click();
    }
    await p.getByText("Scénario terminé.").waitFor({ timeout: 20_000 });
    await shown("home").waitFor();

    // Aucune page ne déborde du téléphone en largeur.
    const names = await p.getByLabel("Écrans").getByRole("button").allTextContents();
    assert.ok(names.length > 30, names.join(", "));
    await p.getByRole("tab", { name: "Propriétés" }).click();
    for (const n of names.slice(0, -2)) {
      await p.getByLabel("Écrans").getByRole("button", { name: n, exact: true }).click();
      const wide = await p.locator('.phone [data-wm-id="content"], .phone [data-wm-id="page"]').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.dataset.wmId));
      assert.deepEqual(wide, [], n);
      if (process.env.WM_ALL_PAGES) await p.locator(".phone").screenshot({ path: `${process.env.WM_ALL_PAGES}/${n.replace(/\W+/g, "_")}.png` });
    }

    await p.keyboard.press("Control+s");
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();
    await client.connect(new StreamableHTTPClientTransport(new URL(`${API}/mcp`), { requestInit: { headers } }));
    const { screens } = (await client.callTool({ name: "list_screens", arguments: { project_id: project.id } })).structuredContent;
    assert.ok(screens.length > 30 && screens.every((s) => s.opens.length > 0 || ["Filtres", "Confidentialité", "Comment ça marche ?", "Quoi de neuf ?", "Discussion"].includes(s.name)), JSON.stringify(screens.filter((s) => !s.opens.length)));
    const { brief } = (await client.callTool({ name: "get_screen", arguments: { project_id: project.id, screen_id: "home" } })).structuredContent;
    assert.match(brief, /header `top`, icône « cart » : ouvre l'écran « Panier » \(`panier`\)/);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
    await client.close();
  }
});
