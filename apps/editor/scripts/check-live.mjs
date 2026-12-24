// Touche et tape dans les applications React Native générées, version web :
// recherche, filtres, favori, panier, navigation, message, et ce qui reste après une fermeture. Les mêmes gestes que
// e2e/live.e2e.mjs dans l'éditeur.
//   node scripts/check-live.mjs <dossier des projets, avec le dist de ecommerce, messaging, food, health et banking>
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";
import { tryBooking, tryChat, tryKeptBooking, tryKeptChat, tryKeptShop, tryMeals, tryPaidShop, tryShop, tryTransfer } from "../e2e/live.mjs";

const dir = resolve(process.argv[2] ?? "");
const SHOTS = process.env.WM_SCREENSHOTS;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".ttf": "font/ttf", ".png": "image/png", ".ico": "image/x-icon" };

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  for (const [id, run, kept, last] of [["ecommerce", tryShop, tryKeptShop, tryPaidShop], ["messaging", tryChat, tryKeptChat], ["food", tryMeals], ["health", tryBooking, tryKeptBooking], ["banking", tryTransfer]]) {
    const root = join(dir, id, "dist");
    const server = createServer((req, res) => {
      const path = join(root, normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
      const file = existsSync(path) && statSync(path).isFile() ? path : join(root, "index.html");
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const p = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    p.setDefaultTimeout(10_000);
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    // Les écrans du dessous restent dans la page, cachés.
    const hands = {
      el: (testID) => p.locator(`[data-testid="${testID}"]:visible`),
      text: (t) => p.getByText(t, { exact: true }).locator("visible=true"),
      shot: async (name) => SHOTS && (await p.screenshot({ path: `${SHOTS}/app-${name}.png` })),
    };
    await run(hands);
    // Fermée puis rouverte, l'application a gardé le panier et les messages.
    if (kept) {
      await p.reload();
      await kept(hands);
    }
    await last?.(hands);
    assert.deepEqual(problems, []);
    await p.close();
    server.close();
    console.log(`${id} : tout répond`);
  }
} finally {
  await browser.close();
}
