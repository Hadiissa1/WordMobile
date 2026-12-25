// L'application s'essaie dans l'éditeur : on cherche, on filtre, on met en
// favori, on envoie un message. Sans serveur ni compte. Voir
// docs/44-boutons-et-recherche.md.
//
//   WM_EDITOR_URL, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { tryBooking, tryChat, tryMeals, tryShop, tryTransfer } from "./live.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const SHOTS = process.env.WM_SCREENSHOTS;

for (const [template, run] of [[/^E-commerce/, tryShop], [/^Messagerie/, tryChat], [/^Livraison de repas/, tryMeals], [/^Santé/, tryBooking], [/^Banque/, tryTransfer]]) {
  test(`${template.source.slice(1)} : l'aperçu répond comme l'application`, { timeout: 60_000 }, async () => {
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
      p.setDefaultTimeout(10_000);
      const problems = [];
      p.on("pageerror", (e) => problems.push(e.message));
      p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
      await p.goto(`${EDITOR}/langage`);
      await p.getByRole("button", { name: /React Native/ }).click();
      await p.getByRole("radio", { name: template }).check({ force: true });
      await p.getByRole("button", { name: "Commencer", exact: true }).click();
      await p.locator(".badge.ok").waitFor();
      await p.getByRole("button", { name: "Aperçu", exact: true }).click();
      const top = p.locator(".flow-top");
      await run({
        el: (id) => top.locator(`[data-wm-id="${id}"]`),
        text: (t) => top.getByText(t, { exact: true }),
        shot: async (name) => {
          if (!SHOTS) return;
          await p.waitForTimeout(400); // La fin de la transition entre deux écrans.
          await p.screenshot({ path: `${SHOTS}/apercu-${name}.png` });
        },
      });
      assert.deepEqual(problems, []);
    } finally {
      await browser.close();
    }
  });
}
