// Essai de bout en bout de l'historique et des variantes (étape 8) : le vrai
// serveur, le vrai éditeur. Voir docs/24-historique-et-variantes.md.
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
const EXAMPLE = fileURLToPath(new URL("../../../examples/shopyline.wordmobile.json", import.meta.url));

async function api(method, path, body, headers = {}) {
  const res = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json", ...headers }, body: body && JSON.stringify(body) });
  assert.ok(res.ok, `${method} ${path} : ${res.status}`);
  return res.status === 204 ? null : res.json();
}

function find(el, id) {
  if (el.id === id) return el;
  for (const c of el.children ?? []) {
    const hit = find(c, id);
    if (hit) return hit;
  }
  return null;
}

test("comparer une ancienne version et une variante, puis les reprendre", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  // Deux révisions : l'exemple, puis une refonte de l'accueil.
  const [org] = await api("GET", "/v1/orgs");
  const name = `Historique ${Date.now()}`;
  const project = await api("POST", `/v1/orgs/${org.id}/projects`, { name });
  const design = JSON.parse(await readFile(EXAMPLE, "utf8"));
  const url = `/v1/projects/${project.id}/design`;
  await api("PUT", url, design);
  const next = structuredClone(design);
  const root = next.screens[0].root;
  find(root, "promo").style.bg = "color.text";
  find(root, "promo-title").content = "Soldes d'hiver";
  const content = root.children.find((c) => c.scroll);
  const [moved] = content.children.splice(content.children.findIndex((c) => find(c, "promo")), 1);
  content.children.push(moved);
  await api("PUT", url, next, { "If-Match": '"1"' });

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
    await openBlank(p, EDITOR);
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.locator(`[data-open="${name}"]`).click();
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();

    // La révision 1 à côté de l'écran en cours.
    await moreTools(p);
    await p.getByRole("tab", { name: "Historique" }).click();
    await p.getByRole("button", { name: /^Révision 1/ }).click();
    const [left, right] = [p.locator(".compare-picture").nth(0), p.locator(".compare-picture").nth(1)];
    await left.locator('[data-wm-id="promo-title"]').waitFor();
    assert.equal(await right.locator('[data-wm-id="promo-title"]').innerText(), "Soldes d'hiver");
    const list = p.getByRole("list", { name: "Changements" });
    assert.match(await list.innerText(), /promo\s+fond : color\.primary → color\.text/);
    assert.match(await list.innerText(), /changé de place/);
    assert.equal(await list.getByRole("listitem").count(), 2);
    // Les deux téléphones tiennent dans la zone centrale.
    const area = await p.locator(".canvas.compare").boundingBox();
    for (const phone of [left, right]) {
      const b = await phone.locator(".compare-frame").boundingBox();
      assert.ok(b.x >= area.x && b.x + b.width <= area.x + area.width && b.y + b.height <= area.y + area.height, JSON.stringify({ b, area }));
    }
    // Un clic sur un changement amène l'élément à l'écran, même plus bas.
    await list.getByRole("button", { name: "promo", exact: true }).click();
    const inView = () => right.locator('[data-wm-id="promo"]').evaluate((el) => {
      const [e, f] = [el.getBoundingClientRect(), el.closest(".compare-frame").getBoundingClientRect()];
      return e.top < f.bottom && e.bottom > f.top;
    });
    assert.ok(await inView());
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.screenshot({ path: `${SHOTS}/historique.png` });
    }

    // Garder l'écran en cours comme variante, puis revenir à la révision 1.
    await p.getByLabel("Nom de la version").fill("Avant les soldes");
    await p.getByRole("button", { name: "Nommer" }).click();
    await p.getByRole("heading", { name: "Versions nommées" }).waitFor();
    await p.getByLabel("Nom de la variante").fill("Soldes");
    await p.getByRole("button", { name: "Garder l'écran" }).click();
    await p.getByRole("button", { name: /^Soldes/ }).waitFor();
    await p.getByRole("button", { name: "Reprendre cet écran" }).click();
    await p.getByText("Aucune différence sur cet écran.").waitFor();
    await p.keyboard.press("Control+s");
    await p.locator(".toast", { hasText: "révision 3" }).waitFor();

    // La variante à côté de l'écran repris.
    await p.getByRole("button", { name: /^Soldes/ }).click();
    await left.getByText("Soldes d'hiver").waitFor();
    assert.equal(await list.getByRole("listitem").count(), 2);

    // Côté serveur : l'écran retenu est l'ancien, la variante est à part.
    const saved = await api("GET", url);
    assert.equal(find(saved.document.screens[0].root, "promo-title").content, find(design.screens[0].root, "promo-title").content);
    assert.equal(saved.document.screens.length, design.screens.length);
    const [first] = await api("GET", `${url}/versions?named=true`);
    assert.equal(first.label, "Avant les soldes");

    // Supprimer la variante demande une confirmation.
    await p.getByRole("button", { name: "Supprimer", exact: true }).click();
    await p.getByRole("button", { name: "Supprimer la variante" }).click();
    await p.getByRole("button", { name: /^Soldes/ }).waitFor({ state: "detached" });
    assert.deepEqual((await api("GET", `/v1/projects/${project.id}/variants`)).items, []);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
