import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { CODE_TARGETS, generateProject } from "../src/codegen";
import { readCode } from "../src/codegen/read";
import { articleRows } from "../src/codegen/server";
import { briefText } from "../src/model/brief";
import { DATABASES, HOSTINGS, type Services } from "../src/model/services";
import { TEMPLATES } from "../src/model/templates";
import type { Design } from "../src/model/types";
import { App } from "../src/ui/App";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

const shop = (services?: Services): Design => ({ ...TEMPLATES.find((t) => t.id === "ecommerce")!.make(), ...(services ? { services } : {}) });
const filesOf = (d: Design, target = CODE_TARGETS[0].id) => new Map(generateProject(d, target).files.map((f) => [f.path, f.content]));

describe("le serveur écrit avec l'application", () => {
  it("n'existe pas sans base choisie, et ne change alors rien au code", () => {
    const files = filesOf(shop());
    expect([...files.keys()].filter((p) => p.startsWith("server/") || p === "render.yaml" || p === "src/api.ts")).toEqual([]);
    expect(files.get("src/screens/CheckoutScreen.tsx")).not.toContain("sendOrder");
  });

  it("est complet pour chaque base, chaque hébergement et chaque techno", () => {
    for (const { id: target } of CODE_TARGETS)
      for (const { id: database } of DATABASES)
        for (const { id: hosting } of HOSTINGS) {
          const design = shop({ database, hosting });
          const files = filesOf(design, target);
          for (const path of ["package.json", "README.md", ".gitignore", ".env.example", "db/schema.sql", "db/seed.sql", "src/index.ts", "src/app.ts", "src/db.ts"]) expect(files.has(`server/${path}`), `${target} ${hosting} ${path}`).toBe(true);
          const all = [...files].filter(([p]) => p.startsWith("server/") || p === "render.yaml");
          for (const [path, text] of all) expect(text, path).not.toMatch(path.endsWith(".ts") ? /__[A-Z]+__/ : /__[A-Z]+__|undefined/);
          expect(files.has("server/wrangler.jsonc")).toBe(hosting === "cloudflare");
          expect(files.has("server/Dockerfile")).toBe(hosting === "docker");
          expect(files.has("render.yaml")).toBe(hosting === "render");
        }
  });

  it("vend les articles dessinés, sans les commandes déjà passées", () => {
    const rows = articleRows(shop());
    expect(rows.find((r) => r.title === "Sac en toile")).toMatchObject({ id: "sac-en-toile", cents: 3990, currency: "EUR" });
    expect(rows.filter((r) => /^commande/i.test(r.title))).toEqual([]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });

  it("garde un nom d'article dans son texte SQL", () => {
    const text = JSON.stringify(shop({ database: "neon", hosting: "vercel" })).replaceAll("Sac en toile", "Sac d'été'); drop table orders; --");
    expect(filesOf(JSON.parse(text) as Design).get("server/db/seed.sql")).toContain("'Sac d''été''); drop table orders; --'");
  });

  it("reçoit la commande de l'application React Native quand on paie", () => {
    const files = filesOf(shop({ database: "supabase", hosting: "vercel" }));
    expect(files.get("src/screens/CheckoutScreen.tsx")).toContain("void sendOrder(cart.lines, () => {");
    expect(JSON.parse(files.get("tsconfig.json")!).exclude).toContain("server");
    expect(files.get("server/README.md")).toContain("EXPO_PUBLIC_API_URL");
    expect(filesOf(shop({ database: "supabase", hosting: "vercel" }), "flutter").get("server/README.md")).toContain("n'appelle pas encore ce serveur");
  });

  it("donne aux écrans React Native les articles de la base", () => {
    const files = filesOf(shop({ database: "neon", hosting: "render" }));
    const catalog = files.get("src/screens/CatalogScreen.tsx")!;
    expect(catalog).toContain("{catalog.has('sac-en-toile') && found.shows('carte-produit-6') && (");
    expect(catalog).toMatch(/\{catalog\.price\('sac-en-toile', '39,90\s€'\)\}/);
    expect(catalog).toContain("{rowsOf(added, 2).map((row) => (");
    // Une seule liste montre les nouveaux, et une commande passée n'est pas un article.
    expect([...files].filter(([p, t]) => p.startsWith("src/screens/") && t.includes("item.title")).length).toBe(1);
    expect(files.get("src/screens/OrdersScreen.tsx")).not.toContain("catalog.");
    expect(files.get("src/cart.ts")).toContain("changes.added.map(line)");
    expect(files.get("src/cart.ts")).toContain("drawn.map((l) => line(");
    expect(files.get("App.tsx")).toContain("useRefresh(restored);");
    const alone = filesOf(shop());
    expect(alone.has("src/catalog.ts")).toBe(false);
    expect([...alone].filter(([p, t]) => p !== "src/search.ts" && /useCatalog|useRefresh|catalog\.has/.test(t)).map(([p]) => p)).toEqual([]);
  });

  it("garde le code modifiable : un prix tapé change le dessin", () => {
    const design = shop({ database: "neon", hosting: "render" });
    const base = generateProject(design, "react-native").files.find((f) => f.path === "src/screens/CatalogScreen.tsx")!;
    const text = base.content.replace(/(catalog\.price\('sac-en-toile', ')39,90/, (_, start: string) => `${start}41,00`);
    const read = readCode({ design, target: "react-native", path: base.path, base, text, valid: (d) => validateDesign(d).ok, budget: 10_000 });
    expect(JSON.stringify(read.design)).toMatch(/41,00\s€/);
  });

  it("est nommé dans le brief", () => {
    expect(briefText(shop({ database: "neon", hosting: "cloudflare" }), null)).toContain("Base de données : Neon. Hébergement du serveur : Cloudflare Workers.");
  });
});

it("la base et l'hébergement se choisissent dans l'onglet Projet, et s'enlèvent", async () => {
  localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: null }));
  render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
  fireEvent.click(await screen.findByRole("tab", { name: "Projet" }));
  expect(screen.queryByLabelText(/Hébergement du serveur/)).toBeNull();
  fireEvent.change(screen.getByLabelText(/Base de données/), { target: { value: "neon" } });
  fireEvent.change(screen.getByLabelText(/Hébergement du serveur/), { target: { value: "cloudflare" } });
  fireEvent.click(screen.getByRole("button", { name: "Exporter" }));
  expect(await screen.findByText(/Neon et Cloudflare Workers/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "← Retour au studio" }));
  fireEvent.change(await screen.findByLabelText(/Base de données/), { target: { value: "" } });
  expect(screen.queryByLabelText(/Hébergement du serveur/)).toBeNull();
});
