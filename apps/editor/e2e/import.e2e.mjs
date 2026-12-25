// Essai de bout en bout : créer un écran depuis un prompt trouvé ailleurs (docs/37).
// Un prompt de site web, trop long pour la demande, est collé ; l'écran
// revient avec les couleurs du projet et dit ce qu'il a gardé, adapté, ignoré.
//
//   WM_AI=1 : le serveur doit être branché sur e2e/fake-claude.mjs
//   WM_EDITOR_URL, WM_TOKEN, CHROMIUM_PATH, WM_SCREENSHOTS : comme les autres essais
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;

const WEB_PROMPT = `Build a premium landing page for a boutique yoga studio using React, Tailwind CSS and Framer Motion.

First run: npm install framer-motion lucide-react

## Hero
- Full-screen looping background video, dark overlay, custom animated cursor.
- Huge headline "Breathe. Move. Repeat." with a staggered fade-up reveal.
- One pill-shaped CTA in violet (#7C3AED), "Book a class", scale on hover.

## Navigation
- Sticky glass navbar with 5 links, hamburger under 768px.

## Classes
- 3-column grid of cards: class name, time, price. Rounded-2xl, soft shadow.

## Style
- Calm, airy, lots of white space. Font: Satoshi. Smooth scrolling with Lenis.
${"- Every section enters with a soft 600ms fade-up, and nothing moves faster than the breath.\n".repeat(16)}`;

test("créer un écran depuis un prompt importé", { skip: process.env.WM_AI !== "1" && "WM_AI=1 pour lancer cet essai", timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  assert.ok(WEB_PROMPT.length > 2000);
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    const sent = [];
    p.on("request", (r) => r.method() === "POST" && r.url().endsWith("/ai/jobs") && sent.push(r.postDataJSON()));

    const name = `Prompt ${Date.now()}`;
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

    // Un texte qui ne décrit pas d'écran : le design ne bouge pas.
    await p.getByRole("tab", { name: "IA", exact: true }).click();
    const importMode = p.getByRole("radio", { name: /prompt trouvé ailleurs/ });
    const source = p.getByLabel("Prompt à importer");
    const ask = p.getByRole("button", { name: "Demander à l'IA" });
    await importMode.check();
    assert.ok(await ask.isDisabled());
    await source.fill("Une recette de gâteau au chocolat");
    await ask.click();
    await p.getByRole("alert").getByText(/ne décrit pas d'écran/).waitFor({ timeout: 30_000 });

    // Collé dans la demande, un long prompt passe seul au bon endroit, entier.
    await source.fill("");
    await p.getByRole("radio", { name: /Créer un nouvel écran/ }).check();
    await p.getByLabel(/Votre demande/).focus();
    await p.evaluate((text) => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, WEB_PROMPT);
    await p.getByText(/rangé ici, comme prompt importé/).waitFor();
    assert.ok(await importMode.isChecked());
    assert.equal(await source.inputValue(), WEB_PROMPT);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/prompt-colle.png` });
    await ask.click();
    await p.getByText("Nouvel écran ajouté.").waitFor({ timeout: 30_000 });

    // L'idée du prompt, les couleurs du projet.
    const button = p.locator('.phone [data-wm-id="book"]');
    assert.equal(await button.evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(194, 65, 12)");
    assert.ok(await p.locator(".badge.ok").isVisible(), "le design doit rester valide");
    const ignored = p.getByText(/Ignoré : la vidéo de fond/);
    await ignored.scrollIntoViewIfNeeded();
    if (SHOTS) {
      await p.locator(".toast").waitFor({ state: "detached" });
      await p.screenshot({ path: `${SHOTS}/prompt-importe.png` });
    }
    assert.equal(sent.at(-1).kind, "import");
    assert.equal(sent.at(-1).imported, WEB_PROMPT.trim());
    assert.equal(sent.at(-1).prompt, "");

    // Enregistré comme un écran ordinaire, sans le prompt d'origine.
    const saved = p.waitForRequest((r) => r.method() === "PUT" || (r.method() === "POST" && /design/.test(r.url())));
    await p.getByRole("button", { name: "Enregistrer", exact: true }).click();
    assert.ok(!(await saved).postData().includes("npm install"));
    await p.locator(".toast", { hasText: "révision 2" }).waitFor();
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
