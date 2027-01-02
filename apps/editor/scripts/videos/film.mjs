// Filme les gestes montrés sur la page d'accueil, sur le vrai éditeur construit.
//   node apps/editor/scripts/videos/film.mjs <adresse de l'éditeur> <dossier> [sujet...]
// Écrit, par sujet, des images et `etapes.json` ; montage.py en fait la vidéo.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const [url, out, ...only] = process.argv.slice(2);
if (!url || !out) throw new Error("Usage : node film.mjs <adresse> <dossier> [sujet...]");
const VIEW = { width: 1280, height: 800 };

/** Une prise : chaque étape est une image, une légende et l'endroit touché. */
class Take {
  steps = [];
  constructor(page, dir) {
    this.page = page;
    this.dir = dir;
  }
  async #shot(step) {
    const file = `${String(this.steps.length).padStart(2, "0")}.png`;
    await this.page.screenshot({ path: path.join(this.dir, file) });
    this.steps.push({ file, ...step });
  }
  async #middle(target) {
    await target.scrollIntoViewIfNeeded();
    const b = await target.boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  }
  /** Montre la page ; `at` : l'endroit à regarder de près. */
  shot(step) {
    return this.#shot(step);
  }
  middle(target) {
    return this.#middle(target);
  }
  async see(caption, seconds = 2.4, at = null, zoom = 1.5) {
    await this.page.waitForTimeout(450);
    await this.#shot({ caption, seconds, look: at ? await this.#middle(at) : null, zoom: at ? zoom : 1 });
  }
  /** Montre où toucher, puis touche. */
  async tap(caption, target, { seconds = 2, zoom = 1.5, twice = false } = {}) {
    await this.page.waitForTimeout(350);
    const tap = await this.#middle(target);
    await this.#shot({ caption, seconds, look: tap, zoom, tap });
    await (twice ? target.dblclick() : target.click());
  }
  /** Écrit un texte peu à peu. */
  async type(caption, field, text, zoom = 1.5) {
    const look = await this.#middle(field);
    for (let i = 1; i <= 5; i++) {
      await field.fill(text.slice(0, Math.ceil((text.length * i) / 5)));
      await this.#shot({ caption, seconds: i < 5 ? 0.28 : 1.2, look, zoom, cut: true });
    }
  }
}

/** Rejoue les animations du téléphone image par image, pour qu'elles se voient dans la vidéo. */
async function play(t, caption, look, zoom = 1.3, last = 1100) {
  const running = await t.page.evaluate(() => {
    window.filmed = document.getAnimations().filter((a) => a.effect?.target?.closest?.(".phone"));
    window.filmed.forEach((a) => a.pause());
    return window.filmed.length;
  });
  if (!running) throw new Error("aucune animation à filmer");
  const at = await t.middle(look);
  for (let ms = 0; ms <= last; ms += 66) {
    await t.page.evaluate((now) => window.filmed.forEach((a) => (a.currentTime = now)), ms);
    await t.shot({ caption, seconds: ms + 66 > last ? 1.3 : 0.1, look: at, zoom, cut: true });
  }
  await t.page.evaluate(() => window.filmed.forEach((a) => a.play()));
}

const button = (page, name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true }).first();
const part = (page, id) => page.locator(`.phone [data-wm-id="${id}"]`).first();

/** Ouvre le studio sur un modèle, sans le filmer. */
async function open(page, model = "E-commerce") {
  await page.goto(`${url}/langage`);
  await page.getByText("Je ne sais pas").click();
  await page.getByRole("radio", { name: new RegExp(`^${model}`) }).check();
  await button(page, "Commencer").click();
  await page.locator(".badge.ok").waitFor();
}

/**
 * Ce que Claude ou ChatGPT aurait écrit par le connecteur : leur propre
 * fenêtre n'est pas filmée, le résultat est posé dans le design.
 */
async function answer(page, change) {
  await page.waitForTimeout(500);
  await page.evaluate((change) => {
    const key = "wordmobile.draft.v1";
    const draft = JSON.parse(localStorage.getItem(key));
    new Function("screens", `(${change})(screens)`)(draft.design.screens);
    // L'éditeur réenregistre en quittant la page : on écrit après lui.
    window.addEventListener("pagehide", () => localStorage.setItem(key, JSON.stringify(draft)));
  }, String(change));
  await page.goto(url);
}

/** Le compte à rebours demandé dans la vidéo « ia ». */
function countdown(screens) {
  const put = (el) => {
    const at = el.children?.findIndex((c) => c.id === "voir-les-offres") ?? -1;
    if (at < 0) return el.children?.some(put) ?? false;
    const title = el.children.find((c) => c.id === "30-sur-la-rentree");
    el.children.splice(at, 0, { ...title, id: "compte-a-rebours", content: "02 h 14 min 36 s" });
    return true;
  };
  if (!screens.some((s) => put(s.root))) throw new Error("bouton introuvable");
}

const SCENES = {
  async creer(t, page) {
    await page.goto(`${url}/langage`);
    await t.see("Dites d'abord où ira votre application", 2.6);
    await t.tap("Vous hésitez ? Touchez « Je ne sais pas »", page.getByText("Je ne sais pas"));
    await t.tap("Choisissez un modèle proche de votre idée", page.getByText("E-commerce").first());
    await t.tap("Touchez « Commencer »", button(page, "Commencer"));
    await page.locator(".badge.ok").waitFor();
    await t.see("Votre application est là, avec toutes ses pages", 3);
    await t.tap("Chaque page s'ouvre d'un clic", page.getByRole("button", { name: /^Panier/ }).filter({ visible: true }).first());
    await t.see("Panier, paiement, compte : tout est déjà relié", 3.2, page.locator(".phone").first(), 1.25);
  },
  async modifier(t, page) {
    await open(page);
    const title = part(page, "30-sur-la-rentree");
    await t.see("Tout se change directement sur l'écran", 2.2);
    await t.tap("Touchez deux fois un texte", title, { twice: true });
    const field = page.locator(".text-edit");
    await field.waitFor();
    await t.type("Écrivez le vôtre", field, "-50 % ce soir");
    await field.press("Enter");
    await t.see("C'est changé", 1.6, title);
    await t.tap("Choisissez un bouton", part(page, "voir-les-offres"));
    await t.tap("Touchez la pastille de couleur", button(page, "Changer la couleur"));
    await t.tap("Prenez une couleur", button(page, "Couleur : Teinte de la couleur principale"));
    await t.see("Le bouton change tout de suite", 2, part(page, "voir-les-offres"));
    await t.tap("L'onglet « Thème » change toute l'application", page.getByRole("tab", { name: "Thème" }).or(button(page, "Thème")).first());
    await page.locator("input[type=color]").filter({ visible: true }).first().fill("#0f766e");
    await t.see("Une couleur ici, et toutes les pages suivent", 3.4);
  },
  async ajouter(t, page) {
    await open(page, "SaaS");
    await t.see("Il manque quelque chose sur votre page ?", 2.2);
    await t.tap("Ouvrez « Ajouter »", page.getByRole("tab", { name: "Ajouter" }).or(button(page, "Ajouter")).first());
    const search = page.getByPlaceholder(/^Rechercher/).filter({ visible: true }).first();
    await t.type("Cherchez ce que vous voulez", search, "graphique", 1.6);
    await t.tap("Un clic, et c'est sur la page", button(page, "Graphique en anneau"));
    await t.see("Votre graphique est posé", 2.6, page.locator('.phone [data-wm-id^="chart"]').last(), 1.35);
    await t.tap("Vous pouvez aussi ajouter une page", button(page, "+ Écran", false));
    await t.see("Une nouvelle page, à remplir à votre façon", 3);
  },
  async ia(t, page) {
    await open(page);
    await t.tap("Choisissez ce que vous voulez changer", part(page, "voir-les-offres"));
    const ask = page.getByPlaceholder(/^Décrivez/).filter({ visible: true }).first();
    await t.type("Décrivez votre idée avec vos mots", ask, "Ajoute un compte à rebours au-dessus du bouton");
    await t.tap("Envoyez", button(page, "Envoyer à l'IA"));
    await t.tap("Une seule fois : copiez l'adresse de WordMobile", button(page, "Copier l'adresse"), { seconds: 2.8 });
    await t.see("Ajoutez-la dans les connecteurs de Claude ou de ChatGPT", 3, button(page, "Copiée ✓", false).or(button(page, "Copier ma demande")).first());
    await t.tap("Copiez votre demande et collez-la dans Claude ou ChatGPT", button(page, "Copier ma demande"), { seconds: 3 });
    await t.see("Il dessine dans votre projet, avec votre abonnement", 2.4);
    await answer(page, countdown);
    await part(page, "compte-a-rebours").waitFor();
    await t.see("Votre page se met à jour toute seule, et le code aussi", 3.4, part(page, "voir-les-offres"), 1.35);
  },
  async tester(t, page) {
    await open(page, "Livraison");
    await t.tap("Touchez « Aperçu »", button(page, "Aperçu"));
    const phone = page.locator(".preview-page .phone, .preview .phone, [class*=preview] .phone").last();
    await t.see("L'application s'utilise comme sur un vrai téléphone", 2.8);
    await t.tap("Changez de page", page.getByRole("button", { name: /^02 / }));
    await t.see("Les boutons, la recherche et le panier marchent", 2.6, phone, 1.3);
    await t.tap("Voyez-la en mode sombre", page.getByRole("button", { name: /Clair/ }).filter({ visible: true }).last());
    await t.see("Tout s'adapte", 2.2, phone, 1.2);
    await t.tap("Ou ouvrez-la sur votre propre téléphone", page.getByRole("button", { name: "Sur téléphone" }).last(), { seconds: 2.6 });
  },
  async code(t, page) {
    await open(page);
    await t.tap("Touchez « Les deux »", button(page, "Les deux"));
    await t.see("Le vrai code s'écrit pendant que vous dessinez", 3);
    const title = part(page, "30-sur-la-rentree");
    await title.dblclick();
    const field = page.locator(".text-edit");
    await field.waitFor();
    await t.type("Changez un texte à gauche", field, "Soldes d'hiver");
    await field.press("Enter");
    await t.see("Le code a changé aussi", 2.6);
    await t.tap("Prêt ? Touchez « Exporter »", button(page, "Exporter"));
    await t.see("Téléchargez le projet, ou envoyez-le sur GitHub", 3);
    await t.tap("« Commencer pas à pas » vous guide jusqu'à la mise en ligne", button(page, "Commencer pas à pas"), { seconds: 2.8 });
    await t.see("Chaque étape est expliquée", 3);
  },
};

Object.assign(SCENES, {
  async idees(t, page) {
    await open(page);
    const phone = page.locator(".phone").first();
    await t.tap("Ouvrez « Idées », à gauche", page.getByRole("tab", { name: "Idées" }));
    await t.tap("Choisissez un mouvement pour la page", button(page, "Magazine", false));
    await play(t, "La page s'anime tout de suite", phone);
    await t.tap("Touchez un élément", part(page, "voir-les-offres"));
    await t.tap("Donnez-lui son animation", button(page, "Pop", false));
    await play(t, "Il apparaît avec un petit rebond", part(page, "voir-les-offres"), 1.7, 700);
    await t.tap("« Styles » change toute l'application", page.getByRole("tab", { name: "Styles", exact: true }));
    await page.waitForTimeout(500);
    await t.tap("Prenez celui qui vous plaît", button(page, "Forêt", false));
    await t.see("Toutes les pages suivent, vos textes restent", 2.4, phone, 1.2);
    await t.tap("« Demandes » : des phrases prêtes", page.getByRole("tab", { name: "Demandes" }));
    await t.tap("Ouvrez celle qui vous intéresse", page.getByText("Une arrivée en douceur"));
    await t.tap("Copiez-la, puis collez-la dans Claude ou ChatGPT", button(page, "Copier la demande"), { seconds: 2.8 });
    await t.tap("Et le code ? Touchez « Les deux »", button(page, "Les deux"));
    await t.see("Les animations y sont déjà", 3);
  },
});

Object.assign(SCENES, {
  async photos(t, page) {
    await open(page);
    const pictures = ["Montagne au soleil.jpg", "Pizza maison.jpg", "Bord de mer.jpg"].map((f) => fileURLToPath(new URL(`photos/${f}`, import.meta.url)));
    const image = (n) => page.locator('.phone [data-wm-type="image"]').nth(n);
    const card = (name) => page.getByRole("button", { name: `Poser la photo ${name}` });
    await t.tap("Ouvrez « Photos », à gauche", page.getByRole("tab", { name: "Photos", exact: true }));
    const chooser = page.waitForEvent("filechooser");
    await t.tap("Importez vos photos", button(page, "Importer des photos"), { seconds: 2.4 });
    await (await chooser).setFiles(pictures);
    await page.getByText("3 photos sur 40.").waitFor();
    await t.see("Elles sont dans le dossier de votre projet", 2.6, page.locator(".photos-grid"), 1.5);
    await t.tap("Touchez une photo", card("montagne-au-soleil.jpg"));
    await t.tap("Puis l'endroit exact : ici, cette image", image(0), { seconds: 2.6, zoom: 1.7 });
    await t.see("Elle est posée", 2, image(0), 1.7);
    await t.tap("Une autre photo", card("pizza-maison.jpg"));
    await t.tap("Sur le produit d'à côté", image(1), { seconds: 2.2, zoom: 1.7 });
    await t.see("Vous choisissez pour chacune", 2, image(1), 1.7);
    await t.tap("Vous pouvez aussi partir de l'image", image(2), { zoom: 1.7 });
    await t.tap("Touchez « Choisir la photo »", button(page, "Choisir la photo"), { zoom: 1.7 });
    await t.tap("Et prenez-la dans le dossier", card("bord-de-mer.jpg"));
    await t.see("Trois photos, trois places", 2.6, page.locator(".phone").first(), 1.2);
    await t.tap("Et le code ? Touchez « Les deux »", button(page, "Les deux"));
    await t.see("Vos photos partent avec l'application", 3);
  },
  // À envoyer à part : elle n'est pas sur la page d'accueil.
  async "photos-ia"(t, page) {
    await open(page);
    const image = page.locator('.phone [data-wm-type="image"]').first();
    await page.getByRole("tab", { name: "Photos", exact: true }).click();
    const chooser = page.waitForEvent("filechooser");
    await t.tap("Importez vos photos, puis enregistrez en ligne", button(page, "Importer des photos"), { seconds: 2.6 });
    await (await chooser).setFiles(["Montagne au soleil.jpg", "Pizza maison.jpg", "Bord de mer.jpg"].map((f) => fileURLToPath(new URL(`photos/${f}`, import.meta.url))));
    await page.getByText("3 photos sur 40.").waitFor();
    await t.see("Claude et ChatGPT les voient maintenant", 2.6, page.locator(".photos-grid"), 1.5);
    await t.tap("Choisissez l'image à changer", image, { zoom: 1.7 });
    const ask = page.getByPlaceholder(/^Décrivez/).filter({ visible: true }).first();
    await t.type("Dites quelle photo vous voulez", ask, "Mets ma photo de montagne ici");
    await t.tap("Envoyez", button(page, "Envoyer à l'IA"));
    await t.tap("Copiez la demande et collez-la dans Claude ou ChatGPT", button(page, "Copier ma demande"), { seconds: 3.2 });
    await t.see("Il regarde vos photos et pose la bonne", 2.4);
    await answer(page, (screens) => {
      const first = (el) => (el.type === "image" ? el : el.children?.map(first).find(Boolean));
      Object.assign(first(screens[0].root), { src: "photos/montagne-au-soleil.jpg", alt: "Montagne au soleil" });
    });
    await image.locator("img").first().waitFor();
    await t.see("Votre écran se met à jour : la photo est à sa place", 3.4, image, 1.5);
  },
});

// À envoyer à part. Rien n'est simulé : il faut le serveur WordMobile
// (WM_API_URL) et un jeton (WM_TOKEN) ; le changement arrive par le connecteur.
Object.assign(SCENES, {
  async "a-jour"(t, page) {
    const api = async (method, where, body, more = {}) => {
      const res = await fetch(`${process.env.WM_API_URL ?? "http://127.0.0.1:8080"}${where}`, { method, headers: { Authorization: `Bearer ${process.env.WM_TOKEN}`, "Content-Type": "application/json", ...more }, body: body && JSON.stringify(body) });
      if (!res.ok) throw new Error(`${method} ${where} : ${res.status}`);
      return res.json();
    };
    await open(page);
    await button(page, "Se connecter").click();
    await page.getByLabel("Jeton wm_…").fill(process.env.WM_TOKEN);
    await button(page, "Utiliser ce jeton").click();
    const name = `Ma boutique ${Date.now()}`;
    await page.getByLabel("Nom du nouveau projet").fill(name);
    await button(page, "Créer avec le design actuel").click();
    await page.locator(".toast", { hasText: "révision 1" }).waitFor();
    const [org] = await api("GET", "/v1/orgs");
    const project = (await api("GET", `/v1/orgs/${org.id}/projects?limit=100`)).items.find((p) => p.name === name);
    const { document } = await api("GET", `/v1/projects/${project.id}/design`);
    await page.locator(".toast").first().waitFor({ state: "hidden", timeout: 15_000 });

    const phone = page.locator(".phone").first();
    await t.see("Votre projet en ligne est ouvert dans WordMobile", 2.6, phone, 1.2);
    await t.tap("Vous travaillez : ici, le titre", part(page, "30-sur-la-rentree"), { zoom: 1.7 });
    await t.type("Vous n'avez pas encore enregistré", page.locator(".inspector textarea").first(), "Les soldes d'hiver");
    await t.see("Au même moment, vous demandez un compte à rebours à Claude", 3, phone, 1.2);
    const find = (el) => (el.children?.some((c) => c.id === "voir-les-offres") ? el : el.children?.map(find).find(Boolean));
    const parent = find(document.screens[0].root);
    const title = parent.children.find((c) => c.id === "30-sur-la-rentree");
    const element = { ...title, id: "compte-a-rebours", content: "02 h 14 min 36 s" };
    const said = await api("POST", "/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "insert_element", arguments: { project_id: project.id, screen_id: document.screens[0].id, parent_id: parent.id, after_id: title.id, element } } }, { "MCP-Protocol-Version": "2025-11-25" });
    if (said.result.isError) throw new Error(JSON.stringify(said.result.content));
    await part(page, "compte-a-rebours").waitFor({ timeout: 12_000 });
    await t.see("Il arrive tout seul, et votre titre est gardé", 3.4, part(page, "compte-a-rebours"), 1.6);
    await t.see("WordMobile vous dit ce qui a changé", 3, page.locator(".toast").first(), 1.6);
    await t.tap("Enregistrez : les deux sont dans le projet", button(page, "Enregistrer"), { seconds: 2.6 });
    await page.locator(".toast", { hasText: "Enregistré en ligne" }).waitFor();
    await t.see("Vous n'avez plus besoin de rouvrir le projet", 3, phone, 1.2);
  },
});

Object.assign(SCENES, {
  async parcours(t, page) {
    await open(page);
    const flow = page.locator(".flow-phone");
    await t.tap("Ouvrez « Parcours »", page.getByRole("tab", { name: "Parcours" }));
    await flow.waitFor();
    await t.see("Ici, les pages sont reliées comme dans l'application", 2.6, flow, 1.2);
    await t.tap("WordMobile a écrit le chemin d'un client", page.getByLabel("Étapes du scénario").getByRole("button").first(), { seconds: 2.6 });
    await t.tap("Touchez « Jouer le scénario »", button(page, "▶ Jouer le scénario").or(button(page, "▶ Reprendre")).first());
    for (let i = 0; i < 7; i++) {
      await t.shot({ caption: "Il avance tout seul, page après page", seconds: 0.8, look: null, zoom: 1, cut: true });
      await page.waitForTimeout(1100);
    }
    await button(page, "⏸ Pause").click({ timeout: 800 }).catch(() => undefined);
    await t.tap("Un clic sur une étape y mène directement", page.getByLabel("Étapes du scénario").getByRole("button").last(), { seconds: 2.4 });
    await t.see("Vous voyez ce que verra votre client", 3, flow, 1.2);
  },
  // Un bouton trop petit est mis dans le design, pour avoir quelque chose à corriger.
  async verifier(t, page) {
    await open(page);
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const draft = JSON.parse(localStorage.getItem("wordmobile.draft.v1"));
      const find = (el) => (el.id === "voir-les-offres" ? el : el.children?.map(find).find(Boolean));
      const el = find(draft.design.screens[0].root);
      el.style = { ...el.style, height: 30 };
      window.addEventListener("pagehide", () => localStorage.setItem("wordmobile.draft.v1", JSON.stringify(draft)));
    });
    await page.goto(url);
    await page.locator(".badge").first().waitFor();
    await t.tap("Ouvrez « Vérifier »", page.getByRole("tab", { name: "Vérifier" }));
    await page.waitForFunction(() => document.querySelector(".check-panel") && !document.querySelector(".check-panel").textContent.includes("en cours"), undefined, { timeout: 15_000 });
    await t.see("Votre écran, sur cinq téléphones à la fois", 3);
    await t.see("WordMobile vous dit ce qui ne va pas", 2.8, page.locator(".check-item").first(), 1.5);
    const fix = page.locator(".check-panel").getByRole("button", { name: /^(Régler|Agrandir|Suivre|Faire défiler|Créer)/ }).first();
    await t.tap("Et le corrige d'un clic", fix, { seconds: 2.2 });
    await page.waitForTimeout(1500);
    await t.see("C'est réglé", 2.2, page.locator(".check-panel [role=status]"), 1.5);
    await t.tap("Regardez aussi la nuit", button(page, "Clair et sombre"));
    await t.see("De jour comme de nuit, tout reste lisible", 3);
  },
  // Rien n'est créé chez Supabase ni chez Render : seules les étapes sont montrées.
  async ligne(t, page) {
    await open(page);
    await t.tap("Votre application est prête ? Touchez « Exporter »", button(page, "Exporter"), { seconds: 2.4 });
    await t.tap("Puis « Commencer pas à pas »", button(page, "Commencer pas à pas"));
    await t.tap("Choisissez où vivront vos données et votre serveur", button(page, "Choisir Supabase et Render"), { seconds: 2.6 });
    const done = button(page, "C'est fait");
    await done.waitFor();
    await t.see("Une étape à la fois, avec les bons liens", 3, page.locator(".launch > li").first(), 1.3);
    await t.tap("Étape finie ? Touchez « C'est fait »", done);
    await done.click();
    await t.tap("Les textes à coller sont déjà écrits", button(page, "Copier les tables"), { seconds: 2.4 });
    await done.click();
    await t.see("Le mot de passe reste chez l'hébergeur", 2.6, page.locator(".launch-body .notice").first(), 1.4);
    await done.click();
    const field = page.getByLabel(/Adresse du serveur/);
    await t.type("À la fin, collez l'adresse du serveur", field, "https://ma-boutique-api.onrender.com");
    await t.see("WordMobile retient où vous en êtes", 3);
  },
});

// L'espace client, filmé sur le compte d'exemple : aucun vrai compte n'est montré.
Object.assign(SCENES, {
  async espace(t, page) {
    await page.goto(`${url}/espace?exemple`);
    const menu = page.getByRole("navigation", { name: "Mon espace" });
    const go = (name) => menu.getByRole("link", { name });
    await page.locator(".space-project .wm-screen").first().waitFor();
    await t.see("Voici votre espace : tous vos projets au même endroit", 3);
    await t.tap("Les trois points ouvrent les actions d'un projet", button(page, "Actions pour Boutique Horizon"));
    await t.tap("Renommer, copier, télécharger ou supprimer", button(page, "Renommer"), { seconds: 2.4 });
    await t.type("Donnez-lui un nouveau nom", page.getByLabel("Nouveau nom"), "Ma belle boutique");
    await t.tap("C'est tout", page.getByRole("dialog").getByRole("button", { name: "Renommer" }));
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await t.see("Le nouveau nom est là tout de suite", 2);
    await page.locator(".toast").waitFor({ state: "hidden", timeout: 15_000 });
    await t.tap("« Connecteurs » : les outils reliés à votre compte", go("Connecteurs"));
    await t.see("Claude est relié, et vous pouvez retirer son accès", 3, button(page, "Retirer l'accès de Claude"), 1.3);
    await t.tap("Pour en relier un autre, touchez « Relier »", button(page, "Relier ChatGPT"));
    await t.see("Les étapes sont écrites, l'adresse se copie", 3, page.locator(".space-connectors ol").first(), 1.3);
    await t.tap("« Activité » : ce qui a changé, et quand", go("Activité"));
    await t.see("Vos gestes, et ceux de Claude ou ChatGPT", 2.6);
    await t.tap("La lune passe WordMobile en mode nuit", page.getByRole("switch", { name: "Mode nuit" }).first(), { zoom: 1.8 });
    await t.tap("Vos projets, la nuit", go("Projets"), { zoom: 1 });
    await t.see("Les écrans de vos applications gardent leurs couleurs", 3);
    await t.tap("Le soleil ramène le jour", page.getByRole("switch", { name: "Mode nuit" }).first(), { zoom: 1.8 });
    await t.see("WordMobile se souvient de votre choix", 2.6);
  },
});

// Travailler à plusieurs (docs/59), sur le compte d'exemple.
Object.assign(SCENES, {
  async equipe(t, page) {
    await page.goto(`${url}/espace?exemple`);
    const menu = page.getByRole("navigation", { name: "Mon espace" });
    const go = (name) => menu.getByRole("link", { name });
    const ask = page.getByRole("dialog");
    await page.locator(".space-project .wm-screen").first().waitFor();
    await t.see("Travailler à plusieurs sur un projet", 2.4);
    await t.tap("Touchez les trois points du projet à partager", button(page, "Actions pour Boutique Horizon"));
    await t.tap("Puis « Partager »", button(page, "Partager"));
    await t.see("Seul ce projet sera partagé, les autres restent privés", 3);
    await t.tap("Choisissez ses droits : modifier ou regarder", ask.getByRole("radio", { name: /Peut modifier/ }), { seconds: 2.4 });
    await t.tap("Créez le lien d'invitation", ask.getByRole("button", { name: "Créer le lien" }));
    await t.tap("Copiez-le, et envoyez-le à la personne", ask.getByRole("button", { name: "Copier le lien" }), { seconds: 2.4 });
    const link = await ask.locator("code").innerText();
    await t.tap("C'est prêt", ask.getByRole("button", { name: "Terminé" }));
    await t.tap("« Équipe » : qui a accès à quoi", go("Équipe"));
    await t.see("Changez les droits, ou retirez quelqu'un", 3, page.getByLabel("Droits de Nour"), 1.3);
    await page.goto("about:blank");
    await page.goto(link);
    await page.getByText("Nour vous invite").waitFor();
    await t.see("La personne invitée voit qui l'invite, et sur quoi", 3);
    await t.tap("Elle accepte", button(page, "Rejoindre"));
    await page.locator(".toast").waitFor();
    await t.see("Le projet est maintenant dans ses projets", 3);
  },
});

// Se connecter (docs/17). Supabase est simulé et la page de Google n'est pas
// filmée : elle appartient à Google. L'éditeur doit être construit avec
// VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY.
Object.assign(SCENES, {
  async connexion(t, page) {
    await page.route("**/auth/v1/**", (route) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      const at = new URL(route.request().url()).pathname;
      if (at.endsWith("/settings")) return route.fulfill({ headers, json: { external: { google: true, github: true } } });
      if (at.endsWith("/authorize")) return route.fulfill({ status: 302, headers: { location: `${url}/espace?exemple` } });
      return route.fulfill({ headers, json: {} });
    });
    await page.goto(`${url}/accueil`);
    await t.see("Se connecter à WordMobile avec Google", 2.4);
    await t.tap("Touchez « Se connecter »", button(page, "Se connecter"));
    const google = button(page, "Continuer avec Google");
    await google.waitFor();
    await t.see("Sans mot de passe à inventer", 2.4);
    await t.tap("Touchez « Continuer avec Google »", google, { seconds: 2.4 });
    await page.locator(".space-project .wm-screen").first().waitFor();
    await t.see("Choisissez votre compte chez Google, et vous voilà dans votre espace", 3.4);
    await t.see("Vos projets vous suivent sur tous vos appareils", 3);
  },
});

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
for (const [name, scene] of Object.entries(SCENES)) {
  if (only.length && !only.includes(name)) continue;
  const dir = path.join(out, name);
  await mkdir(dir, { recursive: true });
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, locale: "fr-FR", permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const take = new Take(page, dir);
  try {
    await scene(take, page);
  } catch (error) {
    console.error(`${name}, étape ${take.steps.length} : ${error.message.slice(0, 500)}`);
    process.exitCode = 1;
  }
  await writeFile(path.join(dir, "etapes.json"), JSON.stringify(take.steps));
  await context.close();
  console.log(name, take.steps.length, "images");
}
await browser.close();
