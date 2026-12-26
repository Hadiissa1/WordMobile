// Essai de bout en bout des photos du projet (docs/56-photos.md) : importées,
// posées à l'endroit choisi, gardées en ligne, montrées sur le téléphone et
// écrites dans l'application créée.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright";
import { openBlank } from "./open.mjs";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const SHOTS = process.env.WM_SCREENSHOTS;
const EXAMPLE = fileURLToPath(new URL("../../../examples/shopyline.wordmobile.json", import.meta.url));

async function api(method, path, body) {
  const res = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  assert.ok(res.ok, `${method} ${path} : ${res.status}`);
  return res.json();
}

/** Des images dessinées ici : aucune photo de quelqu'un dans le dépôt. */
const draw = (page, shapes) =>
  page.evaluate(async (list) => {
    const out = [];
    for (const { name, color, type } of list) {
      const canvas = Object.assign(document.createElement("canvas"), { width: 2400, height: 1600 });
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = color;
      ctx.fillRect(type === "image/png" ? 600 : 0, 0, 1200, 1600);
      const blob = await new Promise((done) => canvas.toBlob(done, type));
      out.push({ name, mimeType: type, data: btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (b) => String.fromCharCode(b)).join("")) });
    }
    return out;
  }, shapes).then((files) => files.map(({ data, ...f }) => ({ ...f, buffer: Buffer.from(data, "base64") })));

test("importer ses photos, choisir l'endroit de chacune, les retrouver partout", { timeout: 90_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const [org] = await api("GET", "/v1/orgs");
  const name = `Photos ${Date.now()}`;
  const project = await api("POST", `/v1/orgs/${org.id}/projects`, { name });
  await api("PUT", `/v1/projects/${project.id}/design`, JSON.parse(await readFile(EXAMPLE, "utf8")));

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const problems = [];
    const watch = (p) => {
      p.setDefaultTimeout(10_000);
      p.on("pageerror", (e) => problems.push(e.message));
      p.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
    };
    const join = async (p) => {
      watch(p);
      await openBlank(p, EDITOR);
      await p.getByRole("button", { name: "Se connecter" }).click();
      await p.getByLabel("Jeton wm_…").fill(TOKEN);
      await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
      await p.locator(`[data-open="${name}"]`).click();
      await p.locator(".toast", { hasText: "révision" }).waitFor();
    };
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await join(p);
    const own = p.locator(".phone .wm-own-photo");

    await p.getByRole("tab", { name: "Photos", exact: true }).click();
    const files = await draw(p, [
      { name: "Pizza Maison.JPG", color: "#c2410c", type: "image/jpeg" },
      { name: "Terrasse.jpg", color: "#0f766e", type: "image/jpeg" },
      { name: "Logo.png", color: "#6d28d9", type: "image/png" },
    ]);
    await p.locator(".photos input[type=file]").setInputFiles(files);
    await p.getByText("3 photos sur 40.").waitFor();

    // Prise dans le dossier, puis posée sur une image de l'écran.
    const image = p.locator('.phone [data-wm-type="image"]').first();
    await p.getByRole("button", { name: "Poser la photo pizza-maison.jpg" }).click();
    await p.getByText("Touchez l'endroit exact").waitFor();
    await image.click();
    await own.waitFor();
    assert.equal(await own.count(), 1);

    // Entre deux éléments : une nouvelle image, juste là.
    const hello = await p.locator('.phone [data-wm-id="hello"]').boundingBox();
    await p.getByRole("button", { name: "Poser la photo terrasse.jpg" }).click();
    await p.mouse.move(hello.x + 20, hello.y + hello.height + 1);
    await p.mouse.click(hello.x + 20, hello.y + hello.height + 1);
    await own.nth(1).waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/photos.png` });

    // Retirée du dossier : elle quitte l'écran ; Annuler ramène les deux.
    await p.getByRole("button", { name: "Retirer terrasse.jpg du dossier" }).click();
    await p.waitForFunction(() => document.querySelectorAll(".phone .wm-own-photo").length === 1);
    await p.keyboard.press("Control+z");
    await own.nth(1).waitFor();
    await p.getByText("3 photos sur 40.").waitFor();

    await p.getByRole("button", { name: /^Enregistrer/ }).first().click();
    await p.locator(".toast", { hasText: /[Ee]nregistré/ }).waitFor();
    const { items } = await api("GET", `/v1/projects/${project.id}/photos`);
    assert.deepEqual(items.map((i) => i.name).sort(), ["logo.png", "pizza-maison.jpg", "terrasse.jpg"]);
    // Réduites à la taille d'un téléphone.
    assert.deepEqual([items[0].width, items[0].height], [1600, 1067]);

    // Un autre navigateur, donc sans rien en mémoire : les photos arrivent avec le projet.
    const other = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await join(other);
    await other.waitForFunction(() => document.querySelectorAll(".phone .wm-own-photo").length === 2);
    await other.close();

    // Le téléphone montre les photos posées, avec le seul secret du QR code.
    await p.getByRole("button", { name: "Sur téléphone" }).click();
    const opened = p.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/phone-preview"));
    await p.getByRole("button", { name: "Afficher le QR code" }).click();
    const { secret } = await (await opened).json();
    const phone = await (await browser.newContext(devices["iPhone 15"])).newPage();
    watch(phone);
    await phone.goto(`${EDITOR}/telephone#${secret}`);
    await phone.waitForFunction(() => document.querySelectorAll(".wm-own-photo").length === 2);
    if (SHOTS) await phone.screenshot({ path: `${SHOTS}/photos-telephone.png` });
    await p.getByRole("button", { name: "Fermer" }).click();

    // Rechargé : tout est encore là.
    await p.waitForTimeout(600);
    await p.reload();
    await p.waitForFunction(() => document.querySelectorAll(".phone .wm-own-photo").length === 2);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
