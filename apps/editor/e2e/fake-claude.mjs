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

function answer(message) {
  const design = JSON.parse(message.match(/<design>\n([\s\S]*?)\n<\/design>/)[1]);
  const screen = design.screens[0];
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
    const text = "```json\n" + JSON.stringify(answer(request.messages[0].content)) + "\n```";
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
