// Travailler à plusieurs (docs/59), avec le vrai serveur et deux vrais comptes.
//
//   WM_EDITOR_URL, WM_API_URL, WM_TOKEN, CHROMIUM_PATH : comme editor.e2e.mjs
//   WM_GUEST_TOKEN : le jeton d'un second compte, celui de la personne invitée
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const { WM_TOKEN: OWNER, WM_GUEST_TOKEN: GUEST } = process.env;
const EXAMPLE = new URL("../../../examples/shopyline.wordmobile.json", import.meta.url);

const call = (token, method, path, body) => fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
async function api(...args) {
  const res = await call(...args);
  assert.ok(res.ok, `${args[1]} ${args[2]} : ${res.status} ${await res.clone().text()}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

test("partager un projet, travailler à deux, puis arrêter", { timeout: 90_000 }, async () => {
  assert.ok(OWNER && GUEST, "WM_TOKEN ou WM_GUEST_TOKEN manquant");
  const design = JSON.parse(await readFile(EXAMPLE, "utf8"));
  const [home] = await api(OWNER, "GET", "/v1/orgs");
  const stamp = Date.now();
  const [name, secret] = [`Commun ${stamp}`, `Secret ${stamp}`];
  const make = async (n) => {
    const p = await api(OWNER, "POST", `/v1/orgs/${home.id}/projects`, { name: n });
    await api(OWNER, "PUT", `/v1/projects/${p.id}/design`, { ...design, project: n });
    return p;
  };
  const project = await make(name);
  const hidden = await make(secret);

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const problems = [];
    const open = async (token, url, viewport) => {
      const p = await (await browser.newContext({ viewport })).newPage();
      p.setDefaultTimeout(12_000);
      p.on("pageerror", (e) => problems.push(e.message));
      await p.goto(url);
      await p.getByLabel("Jeton wm_…").fill(token);
      await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
      return p;
    };
    const card = (p, n) => p.locator(".space-project", { has: p.getByText(n, { exact: true }) });

    const a = await open(OWNER, `${EDITOR}/espace`, { width: 1280, height: 860 });
    await a.getByRole("button", { name: `Actions pour ${name}`, exact: true }).click();
    await a.getByRole("button", { name: "Partager", exact: true }).click();
    await a.getByRole("button", { name: "Créer le lien" }).click();
    const link = await a.locator(".space-dialog code").innerText();
    assert.match(link, /\/espace#invitation=wmi_/);
    await a.getByRole("button", { name: "Terminé" }).click();
    await card(a, name).getByText("Partagé").waitFor();

    // La personne invitée ouvre le lien sur son téléphone, se connecte, puis accepte.
    const b = await open(GUEST, link, { width: 390, height: 760 });
    await b.getByText("vous invite").waitFor();
    assert.ok(!b.url().includes("wmi_"), "le secret reste dans l'adresse");
    assert.equal((await call(GUEST, "GET", `/v1/projects/${project.id}`)).status, 404, "accès avant d'avoir accepté");
    await b.getByRole("button", { name: "Rejoindre" }).click();
    await card(b, name).waitFor();
    assert.equal(await card(b, secret).count(), 0, "les autres projets restent privés");
    assert.equal((await call(GUEST, "GET", `/v1/projects/${hidden.id}`)).status, 404);
    assert.ok(await b.evaluate(() => document.querySelector(".space").scrollWidth <= innerWidth));

    // Elle peut enregistrer, jusqu'à ce que ses droits changent.
    const save = async (rev) => (await fetch(`${API}/v1/projects/${project.id}/design`, { method: "PUT", headers: { Authorization: `Bearer ${GUEST}`, "Content-Type": "application/json", "If-Match": `"${rev}"` }, body: JSON.stringify({ ...design, project: name }) })).status;
    assert.equal(await save(1), 200);
    await a.getByRole("link", { name: "Équipe" }).click();
    const team = a.getByRole("listitem", { name });
    await team.getByLabel(/^Droits de /).selectOption("viewer");
    await a.locator(".toast", { hasText: "peut regarder" }).waitFor();
    assert.equal(await save(2), 403);

    // Plus partagé : l'accès cesse, le projet revient chez soi avec son contenu.
    await a.getByRole("link", { name: "Projets" }).click();
    await a.getByRole("button", { name: `Actions pour ${name}`, exact: true }).click();
    await a.getByRole("button", { name: "Arrêter de partager" }).click();
    await a.getByRole("dialog").getByRole("button", { name: "Arrêter de partager" }).click();
    await a.locator(".toast", { hasText: "n'est plus partagé" }).waitFor();
    assert.equal((await call(GUEST, "GET", `/v1/projects/${project.id}`)).status, 404);
    const back = await api(OWNER, "GET", `/v1/projects/${project.id}`);
    assert.deepEqual([back.org_id, back.design_revision], [home.id, 2]);

    // L'équipe vide se supprime.
    await a.getByRole("link", { name: "Équipe" }).click();
    await team.getByRole("button", { name: "Supprimer l'équipe" }).click();
    await a.getByRole("dialog").getByRole("button", { name: "Supprimer l'équipe" }).click();
    await a.locator(".toast", { hasText: "est supprimée" }).waitFor();
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
    for (const p of [project, hidden]) await call(OWNER, "DELETE", `/v1/projects/${p.id}`);
  }
});
