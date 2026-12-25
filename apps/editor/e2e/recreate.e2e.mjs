// Essai de bout en bout : recréer un écran depuis une capture (docs/36).
// La capture d'une application bleue est choisie, puis collée ; l'écran
// revient avec les couleurs du projet, et l'image ne reste pas.
//
//   WM_AI=1 : le serveur doit être branché sur e2e/fake-claude.mjs
//   WM_EDITOR_URL, WM_TOKEN, CHROMIUM_PATH, WM_SCREENSHOTS : comme les autres essais
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;

const card = (name, where, price, from, to) => `<div class="card"><div class="photo" style="background:linear-gradient(${from},${to})"></div>
  <div class="line"><div><b>${name}</b><small>${where}</small></div><b class="price">${price}</b></div></div>`;
const OTHER_APP = `<style>
  body{margin:0;font-family:sans-serif;background:#eef4ff;height:852px;position:relative;color:#0b1b3a}
  .status{display:flex;justify-content:space-between;padding:14px 24px;font-size:14px;font-weight:700}
  h1{font-size:24px;margin:8px 20px 16px}.search{margin:0 20px;padding:14px;background:#fff;border-radius:24px;color:#7a869f}
  .go{margin:12px 20px;padding:14px;text-align:center;background:#1463ff;color:#fff;border-radius:24px;font-weight:700}
  .card{margin:14px 20px;background:#fff;border-radius:18px;padding:12px}.photo{height:120px;border-radius:12px}
  .line{display:flex;justify-content:space-between;padding-top:10px}small{display:block;color:#7a869f;margin-top:4px}.price{color:#1463ff}
  .tabs{position:absolute;bottom:0;left:0;right:0;display:flex;justify-content:space-around;background:#fff;padding:18px;font-size:12px;color:#7a869f}
  </style><div class="status"><span>9:41</span><span>5G 87 %</span></div><h1>Azur Voyages</h1><div class="search">Ville, région…</div><div class="go">Chercher</div>
  ${card("Maison en bord de mer", "Bretagne", "120 €", "#8ec5ff", "#2f6fdd")}${card("Cabane en forêt", "Vosges", "85 €", "#a7d8b9", "#2c7a54")}
  <div class="tabs"><b style="color:#1463ff">Explorer</b><span>Favoris</span><span>Profil</span></div>`;

test("recréer un écran depuis une capture", { skip: process.env.WM_AI !== "1" && "WM_AI=1 pour lancer cet essai", timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const phone = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3 });
    await phone.setContent(OTHER_APP);
    const shot = await phone.screenshot({ type: "jpeg", quality: 90 });
    await phone.close();

    const p = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    const sent = [];
    p.on("request", (r) => r.method() === "POST" && r.url().endsWith("/ai/jobs") && sent.push(r.postDataJSON()));

    const name = `Capture ${Date.now()}`;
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

    // Une image collée passe seule dans le bon mode.
    await p.getByRole("tab", { name: "IA", exact: true }).click();
    await p.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], "collee.jpg", { type: "image/jpeg" }));
      document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, shot.toString("base64"));
    await p.getByText("collee.jpg").waitFor();
    assert.ok(await p.getByRole("radio", { name: /Recréer un écran/ }).isChecked());

    // L'IA ne reconnaît pas d'écran : le design ne bouge pas.
    const ask = p.getByRole("button", { name: "Demander à l'IA" });
    await p.getByLabel(/Votre demande/).fill("Un simple paysage");
    await ask.click();
    await p.getByRole("alert").getByText(/ne montre pas d'écran/).waitFor({ timeout: 30_000 });

    // Un fichier choisi, sans rien écrire.
    await p.getByRole("button", { name: "Retirer" }).click();
    await p.getByLabel(/Votre demande/).fill("");
    assert.ok(await ask.isDisabled());
    await p.getByLabel("Capture à recréer").setInputFiles({ name: "azur-voyages.jpg", mimeType: "image/jpeg", buffer: shot });
    await p.getByText("azur-voyages.jpg").waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/capture-choisie.png` });
    await ask.click();
    await p.getByText("Nouvel écran ajouté.").waitFor({ timeout: 30_000 });

    // Même disposition, couleurs du projet.
    const button = p.locator('.phone [data-wm-id="go"]');
    assert.equal(await button.evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(194, 65, 12)");
    assert.ok(await p.locator(".badge.ok").isVisible(), "le design doit rester valide");
    await p.getByAltText("Capture d'origine, pour comparer").scrollIntoViewIfNeeded();
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.screenshot({ path: `${SHOTS}/capture-recreee.png` });
    }

    // Ce qui est parti : un PNG réduit, à la forme du téléphone.
    const png = Buffer.from(sent.at(-1).image, "base64");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [723, 1568]);

    // Enregistré comme un écran ordinaire.
    await p.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
