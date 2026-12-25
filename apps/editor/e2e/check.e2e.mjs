// Essai de bout en bout : l'onglet « Vérifier » mesure de vraies mises en page
// dans Chromium. Voir docs/31-verifier.md. Ne demande pas de serveur.
//
//   WM_EDITOR_URL, CHROMIUM_PATH, WM_SCREENSHOTS : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { moreTools } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const SHOTS = process.env.WM_SCREENSHOTS;
const EXAMPLE = fileURLToPath(new URL("../../../examples/shopyline.wordmobile.json", import.meta.url));

/** Un écran qui ne va que sur un grand téléphone. */
const NARROW = {
  id: "etroit",
  name: "Étroit",
  device: "iphone-15",
  root: {
    id: "page",
    type: "column",
    gap: "space.4",
    style: { padding: "space.4" },
    children: [
      { id: "titre", type: "text", content: "Bienvenue dans la boutique", variant: "font.title" },
      { id: "banniere", type: "image", alt: "Bannière", style: { width: 361, height: 380 } },
      { id: "carte", type: "card", style: { height: 60, padding: "space.2" }, children: [{ id: "carte-texte", type: "text", content: "Livraison offerte dès 50 euros d'achat partout en France" }] },
      { id: "filtre", type: "icon", name: "filter", role: "ouvrir les filtres", action: { back: true } },
      { id: "photo", type: "image", alt: "Photo", style: { height: 160 } },
    ],
  },
};

async function openCheck(browser, design) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const problems = [];
  p.on("pageerror", (e) => problems.push(e.message));
  p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  if (design) await p.addInitScript((d) => localStorage.setItem("wordmobile.draft.v1", d), JSON.stringify({ design, link: null }));
  // Un design déjà commencé ouvre le studio, sans passer par le choix du langage.
  await p.goto(design ? EDITOR : `${EDITOR}/langage`);
  return { p, problems };
}
/** Attend la fin des mesures, pour cet écran et les autres. */
const settled = (p) => p.waitForFunction(() => document.querySelector(".check-panel") && !document.querySelector(".check-panel").textContent.includes("en cours"), undefined, { timeout: 15_000 });
const items = (p) => p.locator(".check-item.bad").evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, " ")));

test("les tailles, les contrastes et les zones à toucher sont vérifiés, puis corrigés", { timeout: 90_000 }, async () => {
  const design = JSON.parse(await readFile(EXAMPLE, "utf8"));
  design.screens.push(NARROW);
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const { p, problems } = await openCheck(browser, design);
    await p.getByRole("tab", { name: "Vérifier" }).click();
    await settled(p);
    if (SHOTS) {
      await p.getByRole("button", { name: "Clair et sombre" }).click();
      await p.screenshot({ path: `${SHOTS}/verifier-sombre.png` });
      await p.getByRole("button", { name: "Tailles d'écran" }).click();
    }

    const nav = p.getByRole("navigation", { name: "Écrans" });
    await nav.getByRole("button", { name: "Étroit" }).click();
    await settled(p);
    const found = (await items(p)).join("\n");
    assert.match(found, /banniere Dépasse à droite de son conteneur, sur Petit Android, iPhone SE\./);
    assert.match(found, /photo Dépasse en bas de son conteneur, sans pouvoir défiler, sur Petit Android, iPhone SE\./);
    assert.match(found, /carte-texte Dépasse en bas de son conteneur, sans pouvoir défiler, avec le texte agrandi\./);
    assert.match(found, /filtre Trop petit pour le doigt : \d+ × 24/);
    const outlined = await p.locator("[data-check]").evaluateAll((els) => els.filter((e) => e.querySelector('[data-wm-id="banniere"].wm-flagged')).map((e) => e.dataset.check));
    assert.deepEqual(outlined, ["small light", "se light"]);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/verifier.png` });

    // Chaque correction proposée tient ses promesses, sur tous les écrans.
    const fix = p.locator(".check-panel").getByRole("button", { name: /^(Régler|Agrandir|Suivre|Faire défiler|Créer)/ });
    for (const name of ["Étroit", "Accueil", "Connexion"]) {
      await nav.getByRole("button", { name }).click();
      await settled(p);
      for (let n = 0; (await fix.count()) > 0; n++) {
        assert.ok(n < 15, `les corrections tournent en rond : ${(await items(p)).join(" | ")}`);
        await fix.first().click();
        await settled(p);
      }
    }
    assert.deepEqual(await items(p), []);
    await nav.getByRole("button", { name: "Étroit" }).click();
    await settled(p);
    // Celui-là demande un choix : enlever la hauteur fixe de la carte.
    assert.deepEqual((await items(p)).map((t) => t.split(" ")[0]), ["carte-texte"]);
    await p.locator(".badge.ok").waitFor();
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});

test("les modèles de départ n'ont rien à corriger", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const { p: list } = await openCheck(browser);
    await list.getByText("Je ne sais pas").click();
    await list.locator("[data-template]").first().waitFor();
    const ids = await list.locator("[data-template]").evaluateAll((els) => els.map((e) => e.dataset.template));
    assert.ok(ids.length >= 14, ids.join(", "));
    for (const id of ids) {
      const { p, problems } = await openCheck(browser);
      await p.getByText("Je ne sais pas").click();
      await p.locator(`[data-template="${id}"]`).click();
      await p.getByRole("button", { name: "Commencer", exact: true }).click();
      await p.getByRole("tab", { name: "Vérifier" }).click();
      await settled(p);
      assert.deepEqual(await items(p), [], id);
      assert.deepEqual(await p.locator(".check-panel .flow-links li").allInnerTexts(), [], id);
      // Les états dessinés à partir de ces écrans non plus (étape 14).
      await moreTools(p);
      await p.getByRole("tab", { name: "États" }).click();
      const create = p.getByRole("button", { name: "＋ Créer tous les états manquants" });
      assert.equal(await create.count(), id === ids[0] ? 0 : 1, `${id} : seul l'exemple blanc n'a pas besoin d'états`);
      if (await create.count()) await create.click();
      await p.getByText("Aucun état ne manque.").waitFor();
      await p.getByRole("tab", { name: "Vérifier" }).click();
      await settled(p);
      assert.deepEqual(await p.locator(".check-panel .flow-links li").allInnerTexts(), [], `${id}, états`);
      assert.deepEqual(problems, [], id);
      await p.close();
    }
  } finally {
    await browser.close();
  }
});
