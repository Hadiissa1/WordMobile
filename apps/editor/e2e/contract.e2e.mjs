// Essai de bout en bout du contrat de design (étape 20) : Claude Code envoie
// une capture, la personne la valide, puis le vérificateur installé dans un
// faux projet laisse passer le même écran et refuse un écran abîmé. L'éditeur
// montre la même zone. Voir docs/40-contrat-de-design.md.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { openBlank } from "./open.mjs";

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

test("valider un écran, puis voir qu'un changement le casse", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
    await openBlank(p, EDITOR);
    await p.locator('input[type="file"][accept*="json"]').setInputFiles(file("examples/shopyline.wordmobile.json"));
    await p.locator('.phone [data-wm-id="promo"]').waitFor();
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByText("Connecté").waitFor();
    const name = `Contrat ${Date.now()}`;
    await p.getByLabel("Nom du nouveau projet").fill(name);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    const { projects } = await tool("list_projects", {});
    const project_id = projects.find((x) => x.name === name).id;
    const push = async (png) => {
      const { upload } = await tool("push_implementation_screenshot", { project_id, screen_id: "home" });
      assert.equal((await fetch(`${API}/v1/captures`, { method: "POST", headers: upload.headers, body: png })).status, 201);
    };
    const good = await readFile(file("demos/react-native/captures/accueil-clair.png"));
    // Le même écran, avec le prix du premier produit effacé.
    const url = await p.evaluate(async (bytes) => {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
      const c = document.createElement("canvas");
      [c.width, c.height] = [bmp.width, bmp.height];
      const ctx = c.getContext("2d");
      ctx.drawImage(bmp, 0, 0);
      ctx.fillStyle = "#fff";
      ctx.fillRect(56, 1088, 130, 40);
      return c.toDataURL("image/png");
    }, [...good]);
    const bad = Buffer.from(url.split(",")[1], "base64");

    // La personne valide la capture reçue.
    await push(good);
    await p.getByRole("tab", { name: "Contrat" }).click();
    await p.getByRole("button", { name: "Valider cet écran" }).click();
    await p.getByText("Contrat respecté.").waitFor();

    // Claude Code installe le contrat avec la commande reçue, puis vérifie.
    const root = await mkdtemp(join(tmpdir(), "projet-"));
    const contract = await tool("get_design_contract", { project_id });
    const command = contract.command.replaceAll("<adresse du serveur WordMobile>", API);
    const sh = (line) => spawnSync("sh", ["-c", line], { cwd: root, encoding: "utf8" });
    const curl = sh(command);
    assert.equal(curl.status, 0, curl.stderr);
    await mkdir(join(root, "wordmobile/captures"));
    const check = async (png) => {
      await writeFile(join(root, "wordmobile/captures/home.light.png"), png);
      return sh("node wordmobile/contract/check.mjs");
    };
    const ok = await check(good);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    const broken = await check(bad);
    assert.equal(broken.status, 1);
    assert.match(broken.stdout, /✗ Accueil \(clair\) : 1 zone/);

    // L'éditeur donne le même verdict.
    await push(bad);
    await p.getByRole("button", { name: "Vérifier à nouveau" }).click();
    await p.getByText("Cet écran a changé.").waitFor();
    await p.getByText(/1 zone diffère de la référence/).waitFor();
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.screenshot({ path: `${SHOTS}/contrat.png` });
    }

    // Zone ignorée : respecté ici, et chez Claude Code après un nouvel appel.
    await p.getByRole("button", { name: "Toujours ignorer cette zone" }).click();
    await p.getByText("Contrat respecté.").waitFor();
    const again = await tool("get_design_contract", { project_id });
    assert.equal(sh(again.command.replaceAll("<adresse du serveur WordMobile>", API)).status, 0);
    assert.equal((await check(bad)).status, 0);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
