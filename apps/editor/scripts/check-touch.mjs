// Touche tout ce qui se touche dans l'application React Native générée pour
// chaque modèle de départ, version web. Les mêmes gestes que
// e2e/touch.e2e.mjs dans l'aperçu.
//   node scripts/check-touch.mjs <dossier des projets, chacun avec son dist> [modèle...]
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";
import { plans, touchAll, touchEach } from "../e2e/touch.mjs";

const [folder = "", ...only] = process.argv.slice(2);
const dir = resolve(folder);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".ttf": "font/ttf", ".png": "image/png", ".ico": "image/x-icon" };

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const list = (await plans()).filter((p) => !only.length || only.includes(p.id));
  const total = await touchEach(list, async (plan) => {
    const root = join(dir, plan.id, "dist");
    const server = createServer((req, res) => {
      const path = join(root, normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
      const file = existsSync(path) && statSync(path).isFile() ? path : join(root, "index.html");
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const context = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(8_000);
      const problems = [];
      page.on("pageerror", (e) => problems.push(e.message));
      const url = `http://127.0.0.1:${server.address().port}/`;
      await page.goto(url);
      const n = await touchAll(plan, {
        page,
        // Les écrans du dessous restent dans la page, cachés.
        el: (id) => page.locator(`[data-testid="${id}"]:visible`),
        text: (t) => page.getByText(t, { exact: true }).locator("visible=true"),
        ids: () => page.evaluate(() => [...document.querySelectorAll("[data-testid]")].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length).map((e) => e.dataset.testid)),
        goTo: async (s, follow) => {
          await page.evaluate(() => localStorage.clear());
          await page.goto(url);
          await follow(s.path);
        },
      });
      if (problems.length) throw new Error(`${plan.id} : ${problems.join(" ; ")}`);
      return n;
    } finally {
      await context.close();
      server.close();
    }
  });
  console.log(`${total} touchers dans ${list.length} applications : tout répond`);
} finally {
  await browser.close();
}
