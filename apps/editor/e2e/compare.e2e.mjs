// Essai de bout en bout de l'aller-retour (étape 7) : Claude Code demande un
// lien par MCP, envoie la vraie capture de la démo React Native, et l'éditeur
// publié la compare au design. Voir docs/23-comparer-ecran-reel.md.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { moreTools, openBlank } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;
const file = (path) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

async function tool(name, args) {
  const res = await fetch(`${API}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const { result } = await res.json();
  assert.equal(result?.isError, false, JSON.stringify(result));
  return result.structuredContent;
}

test("envoyer la capture de l'écran réel et voir les écarts", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
    await openBlank(p, EDITOR);

    // Le design ShopyLine, enregistré dans un nouveau projet.
    await p.locator('input[type="file"][accept*="json"]').setInputFiles(file("examples/shopyline.wordmobile.json"));
    await p.locator('.phone [data-wm-id="promo"]').waitFor();
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByText("Connecté").waitFor();
    const name = `Comparer ${Date.now()}`;
    await p.getByLabel("Nom du nouveau projet").fill(name);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();
    await moreTools(p);
    await p.getByRole("tab", { name: "Comparer" }).click();
    await p.getByText("Pas encore de capture de l'écran réel.").waitFor();

    // Côté Claude Code : un lien à usage unique, puis l'envoi du fichier.
    const { projects } = await tool("list_projects", {});
    const project = projects.find((x) => x.name === name);
    const { upload } = await tool("push_implementation_screenshot", { project_id: project.id, screen_id: "home" });
    const png = await readFile(file("demos/react-native/captures/accueil-clair.png"));
    const send = () => fetch(`${API}/v1/captures`, { method: "POST", headers: upload.headers, body: png });
    assert.equal((await send()).status, 201);
    assert.equal((await send()).status, 401, "le lien ne sert qu'une fois");

    // L'éditeur compare : la démo s'écarte vraiment du design sur ces deux points.
    await p.getByRole("button", { name: "Vérifier à nouveau" }).click();
    await p.getByText(/Capture envoyée par Claude Code/).waitFor();
    await p.getByText(/éléments? à vérifier sur/).waitFor();
    const list = p.locator(".compare-list");
    await list.locator("li", { hasText: "promo-cta" }).waitFor();
    assert.match(await list.innerText(), /top\s+taille différente : 12 pt de plus en hauteur/);
    // Ce qui est fidèle n'est pas signalé.
    for (const same of ["hello", "promo-title", "product-1", "tabs"]) assert.equal(await list.getByText(same, { exact: true }).count(), 0, same);
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.screenshot({ path: `${SHOTS}/comparer.png` });
    }

    // La demande de correction, sans l'écart décoché.
    await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await list.locator("li", { hasText: "promo-cta" }).getByRole("checkbox").uncheck();
    await p.getByRole("button", { name: "Copier la demande de correction" }).click();
    await p.getByText("Demande copiée.").waitFor();
    const request = await p.evaluate(() => navigator.clipboard.readText());
    assert.match(request, new RegExp(`screen_id home, projet WordMobile « ${name} », project_id ${project.id}`));
    assert.match(request, /- `top` : taille différente/);
    assert.doesNotMatch(request, /promo-cta/);

    // Une image de cet ordinateur : une copie fidèle du design n'a aucun écart.
    const faithful = await p.locator(".compare-picture canvas").first().evaluate((c) => c.toDataURL("image/png"));
    await p.getByLabel("Capture d'écran").setInputFiles({ name: "fidele.png", mimeType: "image/png", buffer: Buffer.from(faithful.split(",")[1], "base64") });
    await p.getByText(/Aucun écart relevé/).waitFor();
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
