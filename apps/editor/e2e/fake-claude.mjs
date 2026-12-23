// Faux serveur de l'API Claude pour l'essai de bout en bout de l'IA
// (étape 4). Aucune clé réelle, aucun appel à Anthropic : il répond de façon
// prévisible à partir de la demande reçue.
//
//   node e2e/fake-claude.mjs [port]      (8790 par défaut)
//
// Le serveur Rust s'y branche avec ANTHROPIC_BASE_URL=http://127.0.0.1:8790.
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 8790);

function find(el, id) {
  if (el.id === id) return el;
  for (const c of el.children ?? []) {
    const f = find(c, id);
    if (f) return f;
  }
  return null;
}

// Étape 16 : l'écran que montre la capture de recreate.e2e.mjs, avec les couleurs du projet.
function recreated(screen) {
  const text = (id, content, variant, color) => ({ id, type: "text", content, variant: `font.${variant}`, style: { color: `color.${color}` } });
  const place = (id, name, where, price) => ({
    id,
    type: "card",
    gap: "space.2",
    style: { bg: "color.surface", radius: "radius.md", padding: "space.3", shadow: "sm" },
    children: [
      { id: `${id}-photo`, type: "image", alt: `Photo : ${name}`, style: { height: 120, width: "fill", radius: "radius.sm" } },
      {
        id: `${id}-line`,
        type: "row",
        justify: "between",
        children: [
          { id: `${id}-texts`, type: "column", gap: "space.1", children: [text(`${id}-name`, name, "subtitle", "text"), text(`${id}-where`, where, "caption", "muted")] },
          text(`${id}-price`, price, "subtitle", "primary"),
        ],
      },
    ],
  });
  return {
    screen: {
      id: "stays",
      name: "Séjours",
      device: screen.device,
      root: {
        id: "page",
        type: "column",
        style: { bg: "color.background", height: "fill" },
        children: [
          { id: "header", type: "header", title: "Où partez-vous ?", actions: ["bell"] },
          {
            id: "content",
            type: "column",
            scroll: true,
            gap: "space.4",
            style: { padding: "space.4", flex: 1 },
            children: [
              { id: "search", type: "input", kind: "search", placeholder: "Ville, région…" },
              { id: "go", type: "button", label: "Chercher", variant: "primary", icon: "search", style: { radius: "radius.md" } },
              place("sea", "Maison en bord de mer", "Bretagne", "120 €"),
              place("cabin", "Cabane en forêt", "Vosges", "85 €"),
            ],
          },
          { id: "tabbar", type: "tabbar", active: 0, tabs: [{ label: "Explorer", icon: "search" }, { label: "Favoris", icon: "heart" }, { label: "Profil", icon: "user" }] },
        ],
      },
    },
    tokens: {},
    changes: [
      { id: "go", why: "Le bleu de la capture devient votre couleur principale" },
      { id: "header", why: "Le logo et le nom de la marque ne sont pas repris" },
    ],
  };
}

// Étape 17 : l'écran que décrit le prompt de import.e2e.mjs, avec les couleurs du projet.
function imported(screen) {
  const text = (id, content, variant, color) => ({ id, type: "text", content, variant: `font.${variant}`, style: { color: `color.${color}` } });
  const session = (id, name, when, price) => ({
    id,
    type: "card",
    style: { bg: "color.surface", radius: "radius.md", padding: "space.4", shadow: "sm" },
    children: [
      {
        id: `${id}-line`,
        type: "row",
        justify: "between",
        align: "center",
        children: [
          { id: `${id}-texts`, type: "column", gap: "space.1", children: [text(`${id}-name`, name, "subtitle", "text"), text(`${id}-when`, when, "caption", "muted")] },
          text(`${id}-price`, price, "subtitle", "primary"),
        ],
      },
    ],
  });
  return {
    screen: {
      id: "studio",
      name: "Studio de yoga",
      device: screen.device,
      root: {
        id: "page",
        type: "column",
        style: { bg: "color.background", height: "fill" },
        children: [
          { id: "header", type: "header", title: "Le studio", actions: ["bell"] },
          {
            id: "content",
            type: "column",
            scroll: true,
            gap: "space.4",
            style: { padding: "space.4", flex: 1 },
            children: [
              { id: "hero-photo", type: "image", alt: "Photo : une séance au lever du soleil", style: { height: 200, width: "fill", radius: "radius.md" } },
              text("hero-title", "Respirez. Bougez. Recommencez.", "title", "text"),
              text("hero-lead", "Des séances courtes, pour tous les niveaux.", "body", "muted"),
              { id: "book", type: "button", label: "Réserver une séance", variant: "primary", style: { radius: "radius.md" } },
              text("next", "Prochaines séances", "subtitle", "text"),
              session("sunrise", "Yoga du matin", "Mardi, 7 h 30", "15 €"),
              session("slow", "Étirements doux", "Jeudi, 18 h 00", "12 €"),
            ],
          },
          { id: "tabbar", type: "tabbar", active: 0, tabs: [{ label: "Accueil", icon: "home" }, { label: "Séances", icon: "calendar" }, { label: "Profil", icon: "user" }] },
        ],
      },
    },
    tokens: {},
    changes: [
      { id: "hero-title", why: "Gardé : une grande accroche, puis les séances en cartes" },
      { id: "header", why: "Adapté : le menu du site devient une barre de titre et des onglets" },
      { id: "book", why: "Adapté : le violet du prompt devient votre couleur principale" },
      { why: "Ignoré : la vidéo de fond, le curseur animé et les commandes d'installation" },
    ],
  };
}

function answer(message, image) {
  const design = JSON.parse(message.match(/<design>\n([\s\S]*?)\n<\/design>/)[1]);
  const screen = design.screens[0];
  if (message.includes("Recrée-le en un NOUVEL écran")) {
    if (image?.source.media_type !== "image/png" || !image.source.data.startsWith("iVBOR")) throw new Error("capture absente");
    return message.includes("Un simple paysage") ? { not_a_screen: true } : recreated(screen);
  }
  if (message.includes("Dessine cette idée en un NOUVEL écran")) {
    const text = message.match(/<description_importee>\n([\s\S]*?)\n<\/description_importee>/)[1];
    return text.includes("recette") ? { not_a_design: true } : imported(screen);
  }
  if (message.includes("Crée un NOUVEL écran")) {
    return {
      screen: {
        id: "ai-screen",
        name: "Écran de l'IA",
        device: screen.device,
        root: {
          id: "page",
          type: "column",
          gap: "space.2",
          style: { padding: "space.4", height: "fill" },
          children: [
            { id: "ai-title", type: "text", content: "Proposé par l'IA" },
            { id: "ai-cta", type: "button", label: "Continuer", variant: "primary", style: { radius: "radius.ai-pill" } },
          ],
        },
      },
      tokens: { radius: { "ai-pill": 999 } },
      changes: [{ id: "ai-cta", why: "Bouton principal arrondi, en bas de l'écran" }],
    };
  }
  const parent = message.match(/Ajoute UN élément dans le conteneur "([^"]+)"/)?.[1];
  if (parent) {
    return {
      element: {
        id: "ai-steps",
        type: "diagram",
        alt: "Étapes de la livraison",
        nodes: [
          { id: "paid", label: "Payée", shape: "pill" },
          { id: "sent", label: "Expédiée" },
          { id: "home", label: "Livrée", shape: "pill", color: "color.ai-done" },
        ],
        links: [
          { from: "paid", to: "sent", label: "24 h" },
          { from: "sent", to: "home" },
        ],
      },
      tokens: { color: { "ai-done": "#15803D" } },
      changes: [{ id: "ai-steps", why: "Trois étapes lisibles d'un coup d'œil" }],
    };
  }
  const edited = message.match(/Modifie SEULEMENT l'élément "([^"]+)"/)?.[1];
  if (edited) {
    const el = structuredClone(find(screen.root, edited));
    // Essai de la relecture (étape 13) : un texte changé, un bouton retiré, une image ajoutée.
    if (message.includes("Prépare les soldes")) {
      const title = el.children.find((c) => c.type === "text");
      const button = el.children.find((c) => c.type === "button");
      title.content = "Soldes d'hiver : jusqu'à -50 %";
      title.style = { ...title.style, color: "color.ai-sale" };
      el.children = [{ id: "ai-image", type: "image", alt: "Vitrine d'hiver", style: { height: 96, radius: "radius.md" } }, ...el.children.filter((c) => c !== button)];
      return {
        element: el,
        tokens: { color: { "ai-sale": "#FEF3C7" } },
        changes: [
          { id: title.id, why: "Le rabais se lit en premier" },
          { id: button.id, why: "Toute la carte se touche, le bouton est de trop" },
          { id: "ai-image", why: "Une image donne envie d'entrer" },
        ],
      };
    }
    el.children = [...(el.children ?? []), { id: "ai-note", type: "text", content: "Livraison offerte" }];
    return { element: el, tokens: {}, changes: [{ id: "ai-note", why: "Un argument de plus sous la promotion" }] };
  }
  const target = message.match(/SEULEMENT l'élément "([^"]+)"/)?.[1] ?? screen.root.id;
  const el = structuredClone(find(screen.root, target));
  el.style = { ...(el.style ?? {}), radius: "radius.ai-pill" };
  // Étape 15 : répéter les goûts reçus, pour voir qu'ils arrivent jusqu'ici.
  const tastes = message.match(/<gouts>\n([\s\S]*?)\n<\/gouts>/)?.[1];
  return {
    element: el,
    tokens: { radius: { "ai-pill": 999 } },
    changes: [{ id: target, why: tastes ? `Goûts suivis ${tastes}` : "Coins entièrement arrondis pour un style plus doux" }],
  };
}

createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.method !== "POST" || req.url !== "/v1/messages" || req.headers["x-api-key"] !== "sk-fake") {
      res.writeHead(401, { "content-type": "application/json" });
      return res.end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "clé refusée" } }));
    }
    const request = JSON.parse(body);
    const { content } = request.messages[0];
    const [image, message] = typeof content === "string" ? [undefined, content] : [content[0], content[1].text];
    const text = "```json\n" + JSON.stringify(answer(message, image)) + "\n```";
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "msg_fake",
        type: "message",
        role: "assistant",
        model: request.model,
        stop_reason: "end_turn",
        content: [{ type: "text", text }],
        usage: { input_tokens: 1000, output_tokens: 200 },
      }),
    );
  });
}).listen(port, "127.0.0.1", () => console.log(`faux Claude sur http://127.0.0.1:${port}`));
