// Essai de bout en bout : la mémoire du style (docs/35). Deux propositions
// acceptées dans le même sens font un goût, que la troisième demande emporte ;
// Ctrl+Z le fait oublier.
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

test("apprendre le style de la personne, s'en servir, l'oublier", { skip: process.env.WM_AI !== "1" && "WM_AI=1 pour lancer cet essai", timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const memory = async (method = "GET") => (await fetch(`${API}/v1/me/style`, { method, headers: { authorization: `Bearer ${TOKEN}` } })).json();
  // Le compte d'essai sert aussi aux autres essais.
  await memory("DELETE");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && problems.push(m.text()));

    const name = `Goûts ${Date.now()}`;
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

    const restyle = async (id) => {
      await p.getByRole("tab", { name: "Style", exact: true }).click();
      await p.locator(`.phone [data-wm-id="${id}"]`).click({ position: { x: 150, y: 4 } }); // loin du coin, qui peut être très arrondi
      await p.getByRole("tab", { name: "IA", exact: true }).click();
      await p.getByRole("radio", { name: `Restyler la sélection « ${id} »` }).check();
      await p.getByLabel(/Votre demande/).fill("Plus doux");
      await p.getByRole("button", { name: "Demander à l'IA" }).click();
      await p.getByText(/1 changement à relire/).waitFor({ timeout: 30_000 });
    };
    const box = p.locator(".review-panel .style-memory");

    // Deux propositions acceptées sur la même carte.
    const card = "banniere-promotionnelle";
    await restyle(card);
    assert.equal(await box.locator("summary").textContent(), "Votre style rien de retenu");
    await p.getByRole("button", { name: `Accepter : ${card}` }).click();
    await p.getByText("Aucun changement à relire sur cet écran.").waitFor();
    // Même carte, coins remis à la main : la proposition suivante a de quoi changer.
    await p.getByRole("tab", { name: "Style", exact: true }).click();
    await p.locator(`.phone [data-wm-id="${card}"]`).click({ position: { x: 150, y: 4 } });
    await p.getByLabel("Arrondi").selectOption("radius.md");
    await restyle(card);
    await p.getByRole("button", { name: "Tout accepter" }).click();
    await box.getByText("1 goût retenu").waitFor();
    const taste = (await memory()).preferences;
    assert.deepEqual(taste.map((t) => [t.text, t.likes]), [["Cartes : coins en pilule", true]]);

    // Annuler oublie, rétablir réapprend.
    await p.keyboard.press("Control+z");
    await box.getByText("rien de retenu").waitFor();
    await p.keyboard.press("Control+Shift+z");
    await box.getByText("1 goût retenu").waitFor();

    // La demande suivante emporte ce goût jusqu'à l'IA.
    await p.getByRole("tab", { name: "Style", exact: true }).click();
    await p.locator(`.phone [data-wm-id="${card}"]`).click({ position: { x: 150, y: 4 } });
    await p.getByLabel("Arrondi").selectOption("radius.md");
    await restyle(card);
    await p.locator(".review-item", { hasText: "Goûts suivis - aime : Cartes : coins en pilule" }).waitFor();
    if (SHOTS) {
      await box.locator("summary").click();
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.screenshot({ path: `${SHOTS}/style.png` });
      await box.locator("summary").click();
    }

    // Tout oublier.
    await box.locator("summary").click();
    await box.getByRole("button", { name: "Tout oublier" }).click();
    await box.getByText("rien de retenu").waitFor();
    assert.deepEqual(await memory(), { preferences: [], reviews: 0 });
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
