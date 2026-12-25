import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { CODE_TARGETS, generateProject } from "../src/codegen";
import { readCode } from "../src/codegen/read";
import { articleRows } from "../src/codegen/server";
import { briefText } from "../src/model/brief";
import { formsIn } from "../src/model/form";
import { DATABASES, HOSTINGS, type Services } from "../src/model/services";
import { TEMPLATES } from "../src/model/templates";
import { walk } from "../src/model/tree";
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
  });

  it("donne aux écrans React Native les articles de la base", () => {
    const files = filesOf(shop({ database: "neon", hosting: "render" }));
    const catalog = files.get("src/screens/CatalogScreen.tsx")!;
    expect(catalog).toContain("{catalog.has('sac-en-toile') && found.shows('carte-produit-6') && (");
    expect(catalog).toMatch(/\{catalog\.price\('sac-en-toile', '39,90\s€'\)\}/);
    expect(catalog).toContain("{rowsOf(added, 2).map((row) => (");
    // Une seule liste montre les nouveaux, et une commande passée n'est pas un article.
    expect([...files].filter(([p, t]) => p.startsWith("src/screens/") && t.includes("rowsOf(added")).length).toBe(1);
    expect(files.get("server/db/seed.sql")).not.toContain("Commande nº");
    expect(files.get("src/cart.ts")).toContain("changes.added.map(line)");
    expect(files.get("src/cart.ts")).toContain("drawn.map((l) => line(");
    expect(files.get("App.tsx")).toContain("useRefresh(restored);");
    const alone = filesOf(shop());
    // Un vrai client commence avec un panier vide ; sans serveur, celui du dessin.
    expect(files.get("src/cart.ts")).toContain("quantities[l.id] ?? (ONLINE ? 0 : l.quantity)");
    expect(alone.get("src/cart.ts")).not.toContain("ONLINE");
    // Même quand aucune liste du design ne suit la base.
    const small = shop({ database: "neon", hosting: "render" });
    small.screens = small.screens.filter((s) => s.id === "cart");
    for (const [target, path, text] of [["react-native", "src/cart.ts", "ONLINE ? 0"], ["flutter", "lib/cart.dart", "online ? 0"], ["swiftui", "App/Data/Cart.swift", "server.isOn ? 0"], ["jetpack-compose", "Cart.kt", "if (Server.isOn) 0"]] as const)
      expect(generateProject(small, target).files.find((f) => f.path.endsWith(path))?.content, target).toContain(text);
    expect(alone.has("src/catalog.ts")).toBe(false);
    expect([...alone].filter(([p, t]) => p !== "src/search.ts" && /useCatalog|useRefresh|catalog\.has/.test(t)).map(([p]) => p)).toEqual([]);
  });

  it("fait payer par carte, ou à la livraison si l'écran le propose", () => {
    const files = filesOf(shop({ database: "neon", hosting: "vercel" }));
    expect(files.get("src/screens/CheckoutScreen.tsx")).toContain("}, moyensDePaiement === 1, {");
    expect(files.get("App.tsx")).toContain("usePaying(restored);");
    expect(JSON.parse(files.get("app.json")!).expo.scheme).toBe("ma-boutique");
    expect(files.get("server/src/payments.ts")).toContain("idempotencyKey");
    expect(files.get("server/.env.example")).toMatch(/^STRIPE_SECRET_KEY=$/m);
    expect(filesOf(shop()).get("package.json")).not.toMatch(/expo-(linking|web-browser)/);
    // Les frais comptés dans le total dessiné sont aussi dans la base.
    const text = JSON.stringify(shop({ database: "neon", hosting: "vercel" })).replace(/79,70/g, "84,60");
    const more = filesOf(JSON.parse(text) as Design);
    expect(more.get("src/cartItems.ts")).toContain("export const fees = 4.9;");
    expect(more.get("server/db/seed.sql")).toContain("values ('frais', 490)");
  });

  it("donne de vrais comptes quand le design a une page de connexion", () => {
    const services: Services = { database: "supabase", hosting: "vercel" };
    const files = filesOf(shop(services));
    const has = (screen: string, text: string) => expect(files.get(`src/screens/${screen}Screen.tsx`), screen).toContain(text);
    has("Login", "void signIn({ email, password }, () => nav.go('home'))");
    has("Forgot", "void forgotPassword(email, () => nav.back())");
    has("Signup", "void signUp({ email, password, name }, () => nav.go('home'))");
    has("Account", "void signOut(() => nav.go('login'))");
    has("Account", "{account.name('Camille Martin')}");
    has("Settings", "void removeAccount(() => nav.go('login'))");
    has("Orders", "{account.orders.map((item) => (");
    has("Orders", "{catalog.has('commande-nº-1041') && (");
    has("Confirmation", "{placed('Commande nº 1042')}");
    expect(files.get("src/api.ts")).toMatch(/signedHeaders\(\)\)[\s\S]*401\) await forget\(\)[\s\S]*void refreshAccount\(\)/);
    expect(files.get("package.json")).toContain("expo-secure-store");
    // Les initiales deviennent sa photo.
    has("Account", "<ProfilePhoto radius={radius.full}>");
    expect(files.get("app.json")).toContain("photosPermission");
    expect(files.get("server/package.json")).toContain("src/givePhoto.ts");
    expect(filesOf(shop()).get("package.json")).not.toContain("expo-image");

    // Sans page de connexion, ou sans base, rien de tout cela.
    const food = filesOf({ ...TEMPLATES.find((t) => t.id === "food")!.make(), services });
    for (const none of [food, filesOf(shop())]) {
      expect(none.has("src/account.ts")).toBe(false);
      expect(none.get("package.json")).not.toContain("expo-secure-store");
      expect([...none].filter(([p, t]) => p.endsWith(".tsx") && /signIn|useAccount/.test(t))).toEqual([]);
    }
  });

  it("fait de même en Flutter : articles, comptes, commandes et paiement", () => {
    const services: Services = { database: "supabase", hosting: "vercel" };
    const files = filesOf(shop(services), "flutter");
    const has = (path: string, text: string) => expect(files.get(path), path).toContain(text);
    has("lib/screens/catalog_screen.dart", "if (catalog.has('sac-en-toile') && found.shows(const [");
    has("lib/screens/catalog_screen.dart", "for (final row in rowsOf(added, 2))");
    has("lib/screens/catalog_screen.dart", "Key('carte-produit-6/${item.id}')");
    has("lib/screens/checkout_screen.dart", "later: moyensDePaiement == 1");
    has("lib/screens/orders_screen.dart", "for (final item in account.orders)");
    has("lib/screens/account_screen.dart", "account.name('Camille Martin')");
    has("lib/screens/settings_screen.dart", "removeAccount(");
    has("lib/screens/confirmation_screen.dart", "placed('Commande nº 1042')");
    has("lib/screens/login_screen.dart", "signIn(");
    has("lib/screens/forgot_screen.dart", "forgotPassword(");
    has("lib/screens/account_screen.dart", "ProfilePhoto(");
    has("pubspec.yaml", "  image_picker: ");
    has("lib/main.dart", "refreshers.addAll([refreshCatalog, refreshAccount, checkPayment]);");
    has("server/README.md", "--dart-define=API_URL");
    has("README.md", "--dart-define=API_URL");
    for (const name of ["http", "flutter_secure_storage", "url_launcher"]) has("pubspec.yaml", `  ${name}: `);

    // Sans base, rien de tout cela.
    const alone = filesOf(shop(), "flutter");
    expect([...alone.keys()].filter((p) => /lib\/(server|catalog|account|orders)\.dart/.test(p))).toEqual([]);
    expect([...alone.values()].join("\n")).not.toMatch(/catalog\.|sendOrder|API_URL|flutter_secure_storage|image_picker/);
  });

  it("fait de même en Jetpack Compose", () => {
    const files = filesOf(shop({ database: "neon", hosting: "cloudflare" }), "jetpack-compose");
    const at = (end: string) => [...files].find(([p]) => p.endsWith(end))?.[1] ?? "";
    const has = (end: string, text: string) => expect(at(end), end).toContain(text);
    has("/screens/CatalogScreen.kt", 'Catalog.has("sac-en-toile") && found.shows(');
    has("/screens/CatalogScreen.kt", "Catalog.added(found::fits)");
    has("/screens/CheckoutScreen.kt", "Orders.send(later = ");
    has("/screens/OrdersScreen.kt", "Account.orders");
    has("/screens/AccountScreen.kt", 'Account.name("Camille Martin")');
    has("/data/ServerAddress.kt", 'const val SERVER_ADDRESS = ""');
    has("server/README.md", "data/ServerAddress.kt");

    const alone = filesOf(shop(), "jetpack-compose");
    expect([...alone.keys()].filter((p) => /data\/(Server|ServerAddress|Catalog|Account|Orders|Vault)\.kt/.test(p))).toEqual([]);
    expect([...alone.values()].join("\n")).not.toMatch(/Catalog\.has|Orders\.send|SERVER_ADDRESS/);
  });

  it("fait de même en SwiftUI", () => {
    const files = filesOf(shop({ database: "supabase", hosting: "vercel" }), "swiftui");
    const has = (path: string, text: string) => expect(files.get(path), path).toContain(text);
    has("App/Screens/CatalogScreen.swift", 'if catalog.has("sac-en-toile") && found.shows(');
    has("App/Screens/CatalogScreen.swift", "ForEach(rowsOf(added, 2)) { row in");
    has("App/Screens/CatalogScreen.swift", '.accessibilityIdentifier("carte-produit-6/\\(item.id)")');
    has("App/Screens/CheckoutScreen.swift", "orders.send(later: moyensDePaiement == 1, details: [");
    has("App/Screens/OrdersScreen.swift", "ForEach(account.orders) { item in");
    has("App/Screens/AccountScreen.swift", 'account.name("Camille Martin")');
    has("App/Screens/SettingsScreen.swift", "account.remove {");
    has("App/Screens/AccountScreen.swift", ".profilePhoto(radius: AppRadius.full)");
    has("App/Components/ProfilePhoto.swift", "PhotosPicker");
    has("App/Screens/ForgotScreen.swift", "account.forgotPassword(email: email) { nav.back() }");
    has("App/Screens/ConfirmationScreen.swift", 'orders.placed("Commande nº 1042")');
    has("App/MainApp.swift", "server.refreshers = [catalog.refresh, account.refresh, orders.checkPayment]");
    has("App/Data/ServerAddress.swift", 'let serverAddress = ""');
    has("MobileApp.xcodeproj/project.pbxproj", "INFOPLIST_FILE = Info.plist;");
    has("server/README.md", "App/Data/ServerAddress.swift");

    const alone = filesOf(shop(), "swiftui");
    expect([...alone.keys()].filter((p) => /Info\.plist|Data\/(Server|ServerAddress|Catalog|Account|Orders|Vault)\.swift/.test(p))).toEqual([]);
    expect([...alone.values()].join("\n")).not.toMatch(/catalog\.|orders\.send|serverAddress|INFOPLIST_FILE = Info/);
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

describe("ce que le client dit de sa commande", () => {
  const services: Services = { database: "supabase", hosting: "render" };
  const food = (): Design => ({ ...TEMPLATES.find((t) => t.id === "food")!.make(), services });

  it("envoie le nom et l'adresse de la page qui paie, dans les quatre langages", () => {
    expect(filesOf(shop(services)).get("src/screens/CheckoutScreen.tsx")).toMatch(/'Nom complet': \w+,\n\s+Adresse: \w+,|'Nom complet': \w+,\n\s+'Adresse': \w+,/);
    expect(filesOf(shop(services), "flutter").get("lib/screens/checkout_screen.dart")).toContain("'Adresse': ");
    expect(filesOf(shop(services), "swiftui").get("App/Screens/CheckoutScreen.swift")).toContain('"Adresse": ');
    expect([...filesOf(shop(services), "jetpack-compose")].find(([p]) => p.endsWith("CheckoutScreen.kt"))![1]).toContain('"Adresse" to ');
  });

  it("reprend la consigne d'une page d'avant, et le choix de l'adresse", () => {
    const details = [...formsIn(food()).get("checkout")!.details.values()][0];
    expect(details.map((d) => d.label)).toEqual(["Note pour le restaurant", "Adresses de livraison", "Moyens de paiement"]);
    expect(details[0].from).toEqual({ kept: "cart/champ-note-pour-le" });
    const files = filesOf(food());
    expect(files.get("src/screens/CartScreen.tsx")).toContain("answers.keep({ 'cart/champ-note-pour-le'");
    expect(files.get("src/screens/CheckoutScreen.tsx")).toContain("answers.read('cart/champ-note-pour-le')");
  });

  it("ne demande rien sans serveur, et jamais un numéro de carte", () => {
    expect([...formsIn(shop()).values()].every((f) => !f.details.size)).toBe(true);
    const design = shop(services);
    const page = design.screens.find((s) => s.id === "checkout")!;
    walk(page.root, (e) => void (e.id === "champ-adresse" && Object.assign(e, { label: "Numéro de carte" })));
    expect([...formsIn(design).get("checkout")!.details.values()][0].map((d) => d.label)).toEqual(["Nom complet", "Moyens de paiement"]);
  });
});
