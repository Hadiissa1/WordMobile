// Essai de bout en bout de l'envoi vers GitHub, dans le vrai éditeur publié
// (sa politique de sécurité comprise), contre un faux GitHub. Voir
// docs/48-github.md.
//
//   WM_EDITOR_URL, CHROMIUM_PATH, WM_SCREENSHOTS : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { FakeGitHub } from "./fake-github.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const SHOTS = process.env.WM_SCREENSHOTS;

test("l'application dessinée arrive dans une pull request", { timeout: 60_000 }, async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    const gh = new FakeGitHub();
    await p.route("https://api.github.com/**", async (route) => {
      const r = route.request();
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "Authorization, Content-Type", "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE" };
      if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const { status, body } = gh.handle(r.method(), r.url(), await r.headerValue("authorization"), r.postData() ? r.postDataJSON() : undefined);
      return route.fulfill({ status, headers: cors, json: body });
    });

    await p.goto(`${EDITOR}/langage`);
    await p.getByText("React Native", { exact: true }).first().click();
    await p.getByText(/E-commerce/).first().click();
    await p.getByRole("button", { name: "Commencer", exact: true }).click();
    await p.waitForSelector(".badge.ok");
    await p.getByRole("button", { name: "Exporter", exact: true }).first().click();
    await p.getByRole("button", { name: "Relier GitHub" }).click();
    await p.getByLabel("Dépôt").fill("https://github.com/moi/mon-app");
    await p.getByLabel("Jeton GitHub").fill("github_pat_bon");
    await p.getByRole("button", { name: "Envoyer sur GitHub" }).click();
    const link = p.getByRole("link", { name: "Ouvrir la pull request" });
    await link.waitFor();
    assert.equal(await link.getAttribute("href"), "https://github.com/moi/mon-app/pull/1");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/github.png` });

    const files = gh.files(gh.pulls[0].head.ref);
    assert.ok(files["package.json"] && files["src/screens/HomeScreen.tsx"], Object.keys(files).join(", "));
    assert.deepEqual(Object.keys(gh.files("main")), ["README.md"]);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
