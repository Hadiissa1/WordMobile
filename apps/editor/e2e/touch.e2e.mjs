// Tous les modèles de départ, dans l'aperçu : chaque bouton, chaque puce,
// chaque recherche répond. Sans serveur ni compte. Voir docs/47-exemples-complets.md.
//
//   WM_EDITOR_URL, CHROMIUM_PATH : comme editor.e2e.mjs
//   WM_TEMPLATES : quelques modèles seulement (« food,banking »)
import { test } from "node:test";
import { chromium } from "playwright";
import { plans, touchAll, touchEach } from "./touch.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const only = process.env.WM_TEMPLATES?.split(",");

test("tout ce qui se touche répond, dans chaque modèle", { timeout: 600_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    await touchEach((await plans()).filter((p) => !only || only.includes(p.id)), async (plan) => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      page.setDefaultTimeout(8_000);
      const problems = [];
      page.on("pageerror", (e) => problems.push(e.message));
      await page.goto(`${EDITOR}/langage`);
      await page.getByRole("button", { name: /React Native/ }).click();
      await page.getByRole("radio", { name: new RegExp(`^${plan.name}`) }).check({ force: true });
      await page.getByRole("button", { name: "Commencer", exact: true }).click();
      await page.locator(".badge.ok").waitFor();
      await page.getByRole("button", { name: "Aperçu", exact: true }).click();
      const top = page.locator(".flow-top");
      const screens = page.getByRole("navigation", { name: "Écrans de l'aperçu" }).getByRole("button");
      const place = (id) => screens.nth(plan.screens.findIndex((s) => s.id === id)).click();
      const n = await touchAll(plan, {
        page,
        el: (id) => top.locator(`[data-wm-id="${id}"]`),
        text: (t) => top.getByText(t, { exact: true }),
        ids: () => page.evaluate(() => [...document.querySelectorAll(".flow-top [data-wm-id]")].filter((e) => e.getClientRects().length).map((e) => e.dataset.wmId)),
        goTo: async (s, follow) => {
          await page.getByRole("button", { name: "↺ Recommencer" }).click();
          // Un seul toucher avant l'écran suffit : le retour a où aller.
          if (!s.path.length) return place(s.id);
          const from = s.path.length > 1 ? s.path.at(-2).to : plan.screens[0].id;
          await place(from);
          const o = s.path.at(-1);
          await (o.tab ? top.locator(`[data-wm-id="${o.bar}"]`).getByText(o.tab, { exact: true }) : o.header ? top.locator(`[data-wm-id="${o.header}"]`).getByLabel(o.icon, { exact: true }).first() : top.locator(`[data-wm-id="${o.id}"]`)).click();
        },
      });
      if (problems.length) throw new Error(`${plan.id} : ${problems.join(" ; ")}`);
      await context.close();
      return n;
    });
  } finally {
    await browser.close();
  }
});
