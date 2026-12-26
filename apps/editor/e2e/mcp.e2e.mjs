// Essai de bout en bout du serveur MCP (étape 3) avec les **vrais clients
// MCP officiels** (SDK TypeScript), contre le vrai serveur Rust et
// PostgreSQL. Voir docs/18-serveur-mcp.md.
//
//   WM_API_URL   adresse du serveur, ex. http://127.0.0.1:8080
//   WM_TOKEN     jeton wm_... (wordmobile-server create-user)
//
// Deux clients : le SDK v1 (ancienne poignée de main `initialize`, comme les
// versions de Claude Code d'avant 2026-07-28) et le SDK v2 (protocole
// moderne 2026-07-28, sans poignée de main).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Client as ModernClient, StreamableHTTPClientTransport as ModernTransport } from "@modelcontextprotocol/client";
import { Client as LegacyClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as LegacyTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const API = process.env.WM_API_URL ?? "http://127.0.0.1:8080";
const TOKEN = process.env.WM_TOKEN;
const auth = { Authorization: `Bearer ${TOKEN}` };

async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { ...auth, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const json = res.status === 204 ? null : await res.json();
  assert.ok(res.ok, `${method} ${path} : ${res.status} ${JSON.stringify(json)}`);
  return json;
}

/** Un projet neuf avec le design d'exemple. */
async function projectWithDesign() {
  const orgs = await api("GET", "/v1/orgs");
  const project = await api("POST", `/v1/orgs/${orgs[0].id}/projects`, { name: `MCP ${Date.now()}` });
  const example = await readFile(new URL("../../../examples/shopyline.wordmobile.json", import.meta.url), "utf8");
  await api("PUT", `/v1/projects/${project.id}/design`, example);
  return project.id;
}

async function exercise(client, projectId) {
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((t) => t.name),
    [
      "list_projects", "list_screens", "get_screen", "get_tokens",
      "list_targets", "get_target_profile", "get_project_profile", "push_project_profile",
      "push_sample_data", "get_design_contract", "push_implementation_screenshot",
      "get_design_guide", "create_project", "add_screen", "insert_element", "update_element", "link_element", "set_services", "list_photos", "get_photo",
    ],
  );

  const projects = await client.callTool({ name: "list_projects", arguments: {} });
  assert.equal(projects.isError, false);
  assert.ok(projects.structuredContent.projects.some((p) => p.id === projectId));

  const screens = await client.callTool({ name: "list_screens", arguments: { project_id: projectId } });
  assert.equal(screens.structuredContent.screens[0].id, "home");

  const screen = await client.callTool({ name: "get_screen", arguments: { project_id: projectId, screen_id: "home", target: "react-native" } });
  assert.equal(screen.isError, false);
  const s = screen.structuredContent;
  assert.equal(s.target.id, "react-native");
  assert.equal(s.tokens_used["color.primary"], "#FF6B00");
  assert.match(s.brief, /Cible : React Native/);
  // Animations (format 0.2) : rythme résolu, brief et profil de la cible.
  assert.deepEqual(s.tokens_used["motion.normal"], { duration: 250, easing: "ease-out" });
  assert.match(s.brief, /## Animations/);
  assert.match(s.target.motion.effects.fadeUp, /FadeInDown/);
  // Le texte porte le même contenu, pour les clients qui ne lisent que lui.
  assert.deepEqual(JSON.parse(screen.content[0].text), s);

  // Étape 6 : Claude Code envoie le profil du vrai projet, puis le brief s'en sert.
  const profile = JSON.parse(await readFile(new URL("../../../examples/projects/demo-react-native.project.json", import.meta.url), "utf8"));
  const pushed = await client.callTool({ name: "push_project_profile", arguments: { project_id: projectId, profile } });
  assert.equal(pushed.isError, false, JSON.stringify(pushed.content));
  assert.equal(pushed.structuredContent.target, "react-native");
  const read = await client.callTool({ name: "get_project_profile", arguments: { project_id: projectId } });
  assert.equal(read.structuredContent.project_profile.profile.name, profile.name);
  const withProject = await client.callTool({ name: "get_screen", arguments: { project_id: projectId, screen_id: "home" } });
  assert.match(withProject.structuredContent.brief, /## Le vrai projet/);
  assert.match(withProject.structuredContent.brief, /ProductCard/);
  const refused = await client.callTool({ name: "push_project_profile", arguments: { project_id: projectId, profile: { ...profile, detected_from: ["../secret"] } } });
  assert.equal(refused.isError, true);

  const bad = await client.callTool({ name: "get_screen", arguments: { project_id: projectId, screen_id: "nope" } });
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /Écrans du projet : home/);

  // Dessiner depuis la conversation : une application neuve, puis un ajout.
  const guide = await client.callTool({ name: "get_design_guide", arguments: {} });
  assert.match(guide.structuredContent.guide, /# Le format WordMobile/);
  const page = (id, name, children) => ({ id, name, device: "iphone-15", root: { id: "page", type: "column", style: { bg: "color.background", height: "fill", padding: "space.4" }, children } });
  const created = await client.callTool({
    name: "create_project",
    arguments: {
      name: `Café ${Date.now()}`,
      screens: [
        page("accueil", "Accueil", [{ id: "commander", type: "button", variant: "primary", label: "Commander", action: { navigate: "panier" } }]),
        page("panier", "Panier", [{ id: "titre", type: "text", variant: "font.title", content: "Votre panier" }]),
      ],
    },
  });
  assert.equal(created.isError, false, JSON.stringify(created.content));
  const app = created.structuredContent.project_id;
  const added = await client.callTool({
    name: "insert_element",
    arguments: { project_id: app, screen_id: "panier", parent_id: "page", after_id: "titre", element: { id: "payer", type: "button", variant: "primary", label: "Payer" } },
  });
  assert.equal(added.isError, false, JSON.stringify(added.content));
  assert.equal(added.structuredContent.revision, 2);
  // L'éditeur lit ce même design.
  const saved = await api("GET", `/v1/projects/${app}/design`);
  assert.deepEqual((saved.document ?? saved).screens[1].root.children.map((c) => c.id), ["titre", "payer"]);

  // Une photo importée est vue par l'assistant, puis posée.
  const bytes = await readFile(new URL("../../../crates/server/tests/photos/photo.jpg", import.meta.url));
  const sent = await fetch(`${API}/v1/projects/${app}/photos/pizza.jpg`, { method: "PUT", headers: auth, body: bytes });
  assert.equal(sent.status, 204);
  const { photos } = (await client.callTool({ name: "list_photos", arguments: { project_id: app } })).structuredContent;
  assert.deepEqual(photos.map((p) => p.src), ["photos/pizza.jpg"]);
  const seen = await client.callTool({ name: "get_photo", arguments: { project_id: app, name: "pizza.jpg" } });
  assert.deepEqual(seen.content.map((c) => c.type), ["text", "image"]);
  assert.equal(seen.content[1].data, bytes.toString("base64"));
  const placed = await client.callTool({
    name: "insert_element",
    arguments: { project_id: app, screen_id: "panier", parent_id: "page", element: { id: "photo", type: "image", alt: "Pizza", src: photos[0].src, style: { height: 160 } } },
  });
  assert.equal(placed.isError, false, JSON.stringify(placed.content));
}

test("le client MCP officiel v1 (initialize) lit un écran", { timeout: 30_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const projectId = await projectWithDesign();
  const client = new LegacyClient({ name: "wordmobile-e2e", version: "1.0.0" });
  await client.connect(new LegacyTransport(new URL(`${API}/mcp`), { requestInit: { headers: auth } }));
  try {
    assert.equal(client.getServerVersion()?.name, "wordmobile");
    assert.match(client.getInstructions() ?? "", /get_design_guide une fois/);
    await exercise(client, projectId);
  } finally {
    await client.close();
  }
});

test("le client MCP officiel v2 (2026-07-28, sans poignée de main) lit un écran", { timeout: 30_000 }, async () => {
  assert.ok(TOKEN, "WM_TOKEN manquant");
  const projectId = await projectWithDesign();
  const client = new ModernClient({ name: "wordmobile-e2e", version: "2.0.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await client.connect(new ModernTransport(new URL(`${API}/mcp`), { requestInit: { headers: auth } }));
  try {
    assert.equal(client.getProtocolEra(), "modern");
    await exercise(client, projectId);
  } finally {
    await client.close();
  }

  // En mode automatique, le client choisit aussi l'époque moderne.
  const auto = new ModernClient({ name: "wordmobile-e2e", version: "2.0.0" }, { versionNegotiation: { mode: "auto" } });
  await auto.connect(new ModernTransport(new URL(`${API}/mcp`), { requestInit: { headers: auth } }));
  try {
    assert.equal(auto.getProtocolEra(), "modern");
  } finally {
    await auto.close();
  }
});

test("sans jeton, le serveur dit où se connecter", async () => {
  const res = await fetch(`${API}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  assert.equal(res.status, 401);
  assert.match(res.headers.get("www-authenticate") ?? "", /^Bearer /);
});
