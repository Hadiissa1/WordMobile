// Passe par chaque fonction IA dans le vrai éditeur et le vrai serveur, branché
// sur relay-claude.mjs (docs/20-ia.md, « Essai avec le vrai Claude »).
//
//   WM_TOKEN (compte neuf : la mémoire du style change les demandes)
//   WM_EDITOR_URL, CHROMIUM_PATH, WM_SCREENSHOTS ; un nom de cas en argument pour n'en jouer qu'un
import { chromium } from "playwright";

const EDITOR = process.env.WM_EDITOR_URL ?? "http://localhost:4173";
const SHOTS = process.env.WM_SCREENSHOTS;

const OTHER_APP = `<style>
  body{margin:0;font-family:sans-serif;background:#f3f6f1;height:852px;position:relative;color:#16261b}
  .status{display:flex;justify-content:space-between;padding:14px 24px;font-size:14px;font-weight:700}
  h1{font-size:26px;margin:8px 20px 4px}.sub{margin:0 20px 16px;color:#6b7a70}
  .chips{display:flex;gap:8px;margin:0 20px 16px}.chips span{padding:8px 14px;border-radius:20px;background:#fff;font-size:13px}.chips .on{background:#1f7a45;color:#fff}
  .row{display:flex;gap:12px;align-items:center;margin:10px 20px;background:#fff;border-radius:16px;padding:12px}
  .pic{width:64px;height:64px;border-radius:12px}.row div:nth-child(2){flex:1}small{display:block;color:#6b7a70;margin-top:4px}
  .total{position:absolute;bottom:84px;left:20px;right:20px;background:#1f7a45;color:#fff;border-radius:16px;padding:16px;display:flex;justify-content:space-between;font-weight:700}
  .tabs{position:absolute;bottom:0;left:0;right:0;display:flex;justify-content:space-around;background:#fff;padding:22px;font-size:12px;color:#6b7a70}
  </style><div class="status"><span>9:41</span><span>5G 87 %</span></div><h1>Panier du marché</h1><p class="sub">Livré demain entre 9 h et 11 h</p>
  <div class="chips"><span class="on">Tout</span><span>Légumes</span><span>Fruits</span><span>Épicerie</span></div>
  ${[["Tomates anciennes", "1 kg", "4,90 €", "#e2694f"], ["Courgettes", "500 g", "1,80 €", "#6fa35a"], ["Pêches jaunes", "6 pièces", "5,40 €", "#f0b15c"], ["Pain au levain", "800 g", "6,20 €", "#b98a5b"]].map(([n, q, c, bg]) => `<div class="row"><div class="pic" style="background:${bg}"></div><div><b>${n}</b><small>${q}</small></div><b>${c}</b></div>`).join("")}
  <div class="total"><span>Commander</span><span>18,30 €</span></div>
  <div class="tabs"><span>Marché</span><b style="color:#1f7a45">Panier</b><span>Commandes</span><span>Profil</span></div>`;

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
- Calm, airy, lots of white space. Font: Satoshi. Smooth scrolling with Lenis.`;

const mode = (p, name) => p.getByRole("radio", { name }).check();
const pick = async (p, id) => {
  await p.locator(`.phone [data-wm-id="${id}"]`).click({ position: { x: 40, y: 6 } });
  await p.getByRole("tab", { name: "IA", exact: true }).click();
};

const CASES = {
  creer: { template: "ecommerce", prompt: "Un écran de suivi de commande : la date de livraison prévue, les étapes de la livraison, le récapitulatif des articles et un bouton pour contacter le livreur.", prepare: (p) => mode(p, /Créer un nouvel écran/) },
  "restyler-ecran": { template: "ecommerce", prompt: "Plus moderne et aéré, coins plus ronds, un accent violet.", prepare: (p) => mode(p, /Restyler l'écran/) },
  "restyler-zone": { template: "ecommerce", zone: true, prompt: "Rends cette zone plus visible, avec une entrée animée.", prepare: (p) => mode(p, /Restyler la sélection/) },
  modifier: { template: "ecommerce", zone: true, prompt: "Annonce les soldes d'hiver, ajoute un sous-titre et un petit objet 3D qui tourne.", prepare: (p) => mode(p, /Modifier la sélection/) },
  ajouter: {
    template: null,
    prompt: "Un diagramme : les étapes de la livraison, avec une décision si le client est absent.",
    prepare: async (p) => {
      const c = await p.locator('.phone [data-wm-id="content"]').boundingBox();
      await p.mouse.click(c.x + c.width / 2, c.y + c.height * 0.7);
      await p.getByRole("tab", { name: "IA", exact: true }).click();
      await mode(p, /Ajouter à la place choisie/);
    },
  },
  recreer: {
    template: "ecommerce",
    prompt: "",
    prepare: async (p, browser) => {
      const phone = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3 });
      await phone.setContent(OTHER_APP);
      const buffer = await phone.screenshot();
      await phone.close();
      await mode(p, /Recréer un écran/);
      await p.getByLabel("Capture à recréer").setInputFiles({ name: "marche.png", mimeType: "image/png", buffer });
      await p.getByText("marche.png").waitFor();
    },
  },
  importer: {
    template: "ecommerce",
    prompt: "",
    prepare: async (p) => {
      await mode(p, /prompt trouvé ailleurs/);
      await p.getByLabel("Prompt à importer").fill(WEB_PROMPT);
    },
  },
};

const only = process.argv[2];
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  for (const [name, c] of Object.entries(CASES)) {
    if (only && only !== name) continue;
    const p = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
    const problems = [];
    p.on("pageerror", (e) => problems.push(e.message));
    try {
      await p.goto(EDITOR);
      await p.getByText("Pas encore décidé").click();
      if (c.template) await p.locator(`[data-template="${c.template}"]`).click();
      await p.getByLabel("Nom du projet").fill("Boutique");
      await p.getByRole("button", { name: "Commencer", exact: true }).click();
      await p.locator(".badge.ok").waitFor();
      if (!c.template) for (const b of ["title", "body"]) await p.locator(`[data-palette="${b}"]`).click();
      await p.getByRole("button", { name: "Se connecter" }).click();
      await p.getByLabel("Jeton wm_…").fill(process.env.WM_TOKEN);
      await p.getByRole("button", { name: "Utiliser ce jeton" }).click();
      await p.getByLabel("Nom du nouveau projet").fill("Boutique");
      await p.getByRole("button", { name: "Créer avec le design actuel" }).click();
      await p.locator(".toast", { hasText: "révision 1" }).waitFor();
      await p.getByRole("tab", { name: "IA", exact: true }).click();
      if (c.zone) await pick(p, "banniere-promotionnelle");
      await c.prepare(p, browser);
      await p.getByLabel(/Votre demande/).fill(c.prompt);
      const review = p.getByRole("checkbox", { name: /un par un/ });
      if (await review.count()) await review.uncheck();
      await p.getByRole("button", { name: "Demander à l'IA" }).click();
      const end = p.locator(".ai-panel").getByText(/Proposition appliquée\.|Nouvel écran ajouté\./).or(p.getByRole("alert")).first();
      await end.waitFor({ timeout: 60_000 });
      const valid = await p.locator(".badge.ok").isVisible();
      console.log(`${name} : ${(await end.innerText()).replace(/\s+/g, " ").slice(0, 600)}${valid ? "" : " [design invalide]"}`);
      if (SHOTS) {
        await p.waitForTimeout(1500);
        await p.screenshot({ path: `${SHOTS}/${name}.png` });
        await p.locator(".phone").first().screenshot({ path: `${SHOTS}/${name}-telephone.png` });
      }
    } catch (e) {
      console.log(`${name} : ESSAI CASSÉ ${e.message.split("\n").slice(0, 4).join(" | ")}`);
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}-casse.png` });
    }
    if (problems.length) console.log(`${name} : erreurs de page`, problems);
    await p.close();
  }
} finally {
  await browser.close();
}
