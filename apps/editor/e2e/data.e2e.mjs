// Essai de bout en bout de l'étape 19 : voir ses écrans avec les données du
// projet. Une liste collée d'abord, puis des exemples envoyés par Claude Code
// (ici par l'outil push_sample_data). Voir docs/39-donnees-reelles.md.
// Les données sont inventées.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH, WM_SCREENSHOTS : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { moreTools } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;
const EXAMPLE = fileURLToPath(new URL("../../../examples/shopyline.wordmobile.json", import.meta.url));

const CSV = `Nom;Prix;Photo
Lampe de bureau;24,90 €;lampe.jpg
Fauteuil de lecture inclinable en velours côtelé avec repose-pieds assorti;1 249,00 €;fauteuil.jpg
Tapis;;
`;

async function openStudio(browser, design) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const problems = [];
  const outside = [];
  p.on("pageerror", (e) => problems.push(e.message));
  p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
  p.on("request", (r) => /\.(jpg|png)/.test(r.url()) && outside.push(r.url()));
  await p.addInitScript((d) => localStorage.getItem("wordmobile.draft.v1") ?? localStorage.setItem("wordmobile.draft.v1", d), JSON.stringify({ design, link: null }));
  await p.goto(`${EDITOR}/langage`);
  await moreTools(p);
  await p.getByRole("tab", { name: "Données" }).click();
  return { p, problems, outside };
}
const shown = (p, view, id) => p.locator(`[data-sample="${view}"] [data-wm-id="${id}"]`);
const settled = (p) => p.waitForFunction(() => /problèmes? que|Rien ne déborde/.test(document.querySelector(".data-panel")?.textContent ?? ""), undefined, { timeout: 15_000 });

test("une liste collée remplit l'écran et montre ce qui casse", { timeout: 90_000 }, async () => {
  const design = JSON.parse(await readFile(EXAMPLE, "utf8"));
  // Une carte trop basse pour un nom sur plusieurs lignes : le texte du design tient, pas les vrais.
  const row = design.screens[0].root.children.find((c) => c.id === "content").children.find((c) => c.id === "products");
  row.children[0].style = { ...row.children[0].style, height: 260 };
  row.children[1].style = { ...row.children[1].style, height: 260 };
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const { p, problems, outside } = await openStudio(browser, design);
    await p.getByLabel(/coller une liste/).fill(CSV);
    await p.getByRole("button", { name: "Utiliser cette liste" }).click();
    await p.getByRole("button", { name: "Relier cet écran" }).click();
    await p.getByText(/7 éléments reliés/).waitFor();

    assert.equal(await shown(p, "real", "product-1-name").innerText(), "Lampe de bureau");
    assert.match(await shown(p, "long", "product-1-name").innerText(), /^Fauteuil de lecture/);
    assert.equal(await shown(p, "missing", "product-1-price").innerText(), "");
    await settled(p);
    const bad = await p.locator(".data-panel .check-item").allInnerTexts();
    assert.ok(bad.some((t) => /product-1/.test(t) && /Les plus longues/.test(t)), bad.join(" | "));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/donnees.png` });

    // L'Aperçu, avec ces données.
    await p.getByLabel("Les montrer aussi dans l'Aperçu").check();
    await p.getByRole("button", { name: "Aperçu", exact: true }).click();
    await p.getByText("Lampe de bureau").first().waitFor();

    // Le design ne contient que des noms de champs ; aucune photo n'a été demandée.
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("wordmobile.draft.v1")).design);
    assert.doesNotMatch(JSON.stringify(saved), /Lampe|Fauteuil|lampe\.jpg/);
    assert.match(JSON.stringify(saved), /"bind":\{"field":"Nom"\}/);
    assert.deepEqual(outside, []);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});

test("les exemples envoyés par Claude Code arrivent dans l'éditeur", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const design = JSON.parse(await readFile(EXAMPLE, "utf8"));
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const { p, problems } = await openStudio(browser, design);
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByText("Connecté").waitFor();
    const created = p.waitForResponse((r) => r.request().method() === "POST" && /\/projects$/.test(r.url()));
    await p.getByLabel("Nom du nouveau projet").fill(`Données ${Date.now()}`);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    const project = await (await created).json();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();
    await moreTools(p);
    await p.getByRole("tab", { name: "Données" }).click();
    await p.getByText(/Envoie des exemples de données/).waitFor();

    const data = {
      format: "wordmobile-sample-data/1",
      collections: [{ name: "produits", label: "Produits", source: "src/api/products.ts", fields: [{ name: "nom" }, { name: "prix" }, { name: "photo", kind: "image" }], items: [{ nom: "Bougie", prix: "9 €", photo: "b.jpg" }, { nom: "Vase en grès émaillé", prix: null, photo: null }] }],
    };
    const res = await fetch(`${API}/mcp`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "push_sample_data", arguments: { project_id: project.id, data } } }),
    });
    const answer = await res.text();
    assert.ok(res.ok && !/"isError":true|"error"/.test(answer), answer);

    await p.getByRole("button", { name: "Vérifier à nouveau" }).click();
    await p.getByText(/Toute l'équipe les voit/).waitFor();
    await p.getByRole("button", { name: "Relier cet écran" }).click();
    assert.equal(await shown(p, "real", "product-1-name").innerText(), "Bougie");
    await p.locator('[data-sample="missing"]', { hasText: "valeurs absentes" }).waitFor();
    await settled(p);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
