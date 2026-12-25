// Essai de bout en bout : relire les changements de l'IA un par un, en
// accepter, en refuser, annuler, puis enregistrer (docs/32).
//
//   WM_AI=1 : le serveur doit être branché sur e2e/fake-claude.mjs
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH, WM_SCREENSHOTS : comme les autres essais
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;

test("relire une proposition de l'IA, changement par changement", { skip: process.env.WM_AI !== "1" && "WM_AI=1 pour lancer cet essai", timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && problems.push(m.text()));

    const name = `Soldes ${Date.now()}`;
    await p.goto(`${EDITOR}/langage`);
    await p.getByText("Je ne sais pas").click();
    await p.locator('[data-template="ecommerce"]').click();
    await p.getByLabel("Nom du projet").fill(name);
    await p.getByRole("button", { name: "Commencer", exact: true }).click();
    await p.locator(".badge.ok").waitFor();
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByLabel("Nom du nouveau projet").fill(name);
    await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
    await p.locator(".toast", { hasText: "révision 1" }).waitFor();

    // Demander une modification de la bannière.
    const zone = p.locator('.phone [data-wm-id="banniere-promotionnelle"]');
    await zone.click({ position: { x: 4, y: 40 } });
    const ids = await zone.locator("> [data-wm-id]").evaluateAll((els) => els.map((e) => e.dataset.wmId));
    const title = ids[0];
    const button = ids.at(-1);
    const old = await p.locator(`.phone [data-wm-id="${title}"]`).textContent();
    await p.getByRole("tab", { name: /IA/ }).click();
    await p.getByRole("radio", { name: /Modifier la sélection, contenu compris/ }).check();
    await p.getByLabel(/Votre demande/).fill("Prépare les soldes");
    await p.getByRole("button", { name: "Demander à l'IA" }).click();

    // Tout est marqué : l'ancien texte et le bouton barrés, l'image ajoutée.
    await p.getByText(/4 changements à relire/).waitFor({ timeout: 30_000 });
    const el = (id) => p.locator(`.phone [data-wm-id="${id}"]`);
    assert.equal(await el(`${title}~`).textContent(), old);
    assert.match(await el(title).textContent(), /Soldes d'hiver/);
    for (const id of [`${title}~`, button]) assert.equal(await el(id).evaluate((e) => getComputedStyle(e).textDecorationLine), "line-through");
    assert.match(await el("ai-image").getAttribute("class"), /wm-mark-added/);
    await el(`${title}~`).click();
    await p.locator(".review-item.picked", { hasText: "Le rabais se lit en premier" }).waitFor();
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.screenshot({ path: `${SHOTS}/relire.png` });
    }

    // Le reste de l'éditeur montre toujours le design, sans la proposition.
    await p.getByRole("tab", { name: "Style" }).click();
    assert.equal(await el(title).textContent(), old);
    assert.equal(await el("ai-image").count(), 0);

    // Un rechargement ne perd rien.
    await p.waitForTimeout(500);
    p.on("dialog", (d) => d.accept());
    await p.reload();
    await p.getByRole("tab", { name: "Relire (4)" }).click();

    // Accepter le texte et l'image, refuser la couleur et le retrait du bouton.
    await p.getByRole("button", { name: /^Accepter seulement : texte/ }).click();
    await p.getByRole("button", { name: `Refuser : ${title}` }).click();
    await p.getByRole("button", { name: "Accepter : ai-image" }).click();
    await p.getByRole("button", { name: `Refuser : ${button}` }).click();
    await p.getByText("Aucun changement à relire sur cet écran.").waitFor();
    await p.locator(".badge.ok").waitFor();

    // Annuler puis rétablir la dernière décision.
    await p.keyboard.press("Control+z");
    await p.getByRole("tab", { name: "Relire (1)" }).waitFor();
    await p.keyboard.press("Control+Shift+z");
    await p.getByRole("tab", { name: "Relire", exact: true }).waitFor();

    // En ligne : seulement ce qui a été accepté.
    await p.getByRole("button", { name: "Se connecter" }).click();
    await p.getByLabel("Jeton wm_…").fill(TOKEN);
    await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
    await p.getByText("Connecté").waitFor();
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Fermer" }).click({ timeout: 2000 }).catch(() => undefined);
    await p.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();
    const get = async (path) => (await fetch(`${API}/v1${path}`, { headers: { authorization: `Bearer ${TOKEN}` } })).json();
    const [org] = await get("/orgs");
    const project = (await get(`/orgs/${org.id}/projects`)).items.find((x) => x.name === name);
    const { document } = await get(`/projects/${project.id}/design`);
    const find = (e, id) => (e.id === id ? e : (e.children ?? []).reduce((f, c) => f ?? find(c, id), null));
    const saved = find(document.screens[0].root, "banniere-promotionnelle");
    assert.deepEqual(saved.children.map((c) => c.id), ["ai-image", ...ids]);
    assert.match(find(saved, title).content, /Soldes d'hiver/);
    // Couleur refusée : ni sur le texte, ni dans les tokens.
    assert.notEqual(find(saved, title).style?.color, "color.ai-sale");
    assert.equal(document.tokens.color["ai-sale"], undefined);
    // Le bouton gardé mène toujours quelque part.
    assert.ok(find(saved, button).action?.navigate);
    assert.equal(document.reviews, undefined);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
