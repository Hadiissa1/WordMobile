// Catalogue des technos (étape 21) : lire un guide, ajouter celui d'une techno
// absente, et vérifier que Claude Code le reçoit avec l'écran.
// Mêmes réglages que editor.e2e.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;

test("ajouter le guide d'une techno, et le recevoir par MCP", { timeout: 60_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const id = `nativescript-${Date.now()}`;
  const guide = JSON.parse(await readFile(new URL("../../../crates/profiles/targets/react-native.json", import.meta.url), "utf8"));
  Object.assign(guide, { id, name: "NativeScript", version: "1.0.0" });
  guide.elements.column.use = "StackLayout";
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    await p.goto(`${EDITOR}/catalogue`);
    await p.getByRole("button", { name: /SwiftUI/ }).click();
    await p.getByText("NavigationStack et sa barre").waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/catalogue.png` });

    await p.getByRole("button", { name: "+ Ajouter une techno" }).click();
    await p.getByRole("region", { name: "Votre techno n'est pas là ?" }).getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByRole("button", { name: "Fermer" }).click();

    // Incomplet : le serveur dit ce qui manque. Puis complet.
    const upload = (body) => p.getByLabel("Fichier du guide").setInputFiles({ name: "guide.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(body)) });
    await p.getByRole("button", { name: "Ajouter un guide…" }).and(p.locator(":enabled")).waitFor();
    const { tabbar: _, ...elements } = guide.elements;
    await upload({ ...guide, elements });
    await p.getByRole("alert").filter({ hasText: "« tabbar » manque" }).waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/catalogue-refus.png` });
    await upload(guide);
    await p.getByText("StackLayout").waitFor();
    await p.getByRole("heading", { name: "Un guide pour chaque techno" }).scrollIntoViewIfNeeded();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/catalogue-equipe.png` });

    // Un projet dans cette techno, enregistré en ligne.
    await p.getByRole("button", { name: "Choisir pour mon projet" }).click();
    const name = `Catalogue ${Date.now()}`;
    await p.getByLabel("Nom du projet").fill(name);
    await p.getByRole("button", { name: "Commencer", exact: true }).click();
    await p.locator(".badge.ok").waitFor();
    await p.getByRole("button", { name: "Projets en ligne" }).click();
    await p.getByLabel("Nom du nouveau projet").fill(name);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    // Claude Code : l'écran arrive avec le guide de l'équipe.
    const client = new Client({ name: "e2e", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${API}/mcp`), { requestInit: { headers: { authorization: `Bearer ${TOKEN}` } } }));
    const call = async (tool, args) => (await client.callTool({ name: tool, arguments: args })).structuredContent;
    const project = (await call("list_projects", {})).projects.find((x) => x.name === name);
    const [screen] = (await call("list_screens", { project_id: project.id })).screens;
    const s = await call("get_screen", { project_id: project.id, screen_id: screen.id });
    assert.equal(s.target.id, id);
    assert.equal(s.target.elements.column.use, "StackLayout");
    assert.match(s.brief, /écrit par l'équipe du projet/);
    await client.close();
    const del = await fetch(`${API}/v1/orgs/${project.org.id}/targets/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${TOKEN}` } });
    assert.equal(del.status, 204);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
