import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { generateProject } from "../src/codegen";
import { addArticle, cartOf, cartText, changeLine, emptyCart, linesIn, NEW_CART } from "../src/model/cart";
import { amountOf, withAmount, withQuantity } from "../src/model/money";
import { createPages } from "../src/model/pages";
import { TEMPLATES } from "../src/model/templates";
import type { Design, Element, Screen } from "../src/model/types";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

const shop = () => TEMPLATES.find((t) => t.id === "ecommerce")!.make();

describe("montants", () => {
  it.each([
    ["Payer 1 299,90 €", 1299.9, 2599.8, "Payer 2 599,80 €"],
    ["$1,299.90", 1299.9, 12.5, "$12.50"],
    ["2.500 DA", 2500, 12500, "12.500 DA"],
    ["12 €", 12, 18.5, "18,50 €"],
    ["12 €", 12, 1200, "1\u00a0200 €"],
  ])("%s", (text, amount, other, written) => {
    expect(amountOf(text)).toBe(amount);
    expect(withAmount(text, other)).toBe(written);
  });
  it("change une quantité sans toucher au reste", () => {
    expect(withQuantity("Taille 42, quantité 1", 3)).toBe("Taille 42, quantité 3");
    expect(withQuantity("x2", 3)).toBe("x3");
  });
});

describe("cartOf", () => {
  it("lit les articles, les totaux et le bouton d'ajout", () => {
    const cart = cartOf(shop())!;
    expect(cart.lines.map((l) => [l.title, l.price, l.quantity])).toEqual([["Sac en toile", "39,90\u00a0€", 1], ["Haltères en fonte", "19,90\u00a0€", 2]]);
    expect([...cart.screens.get("cart")!.totals]).toEqual(["79-70", "79-70-2"]);
    expect([...cart.screens.get("checkout")!.totals]).toEqual(["payer-79-70"]);
    expect([...cart.screens.get("product")!.adds.values()]).toEqual([{ title: "Sac en toile", price: "39,90\u00a0€" }]);
  });

  // Les consignes données à Claude et ChatGPT (get_design_guide, crates/server/src/mcp/draw.rs).
  it("reconnaît un panier d'un seul article dessiné selon le guide", () => {
    const screen = (id: string, name: string, children: Element[]): Screen => ({ id, name, device: "iphone-15", root: { id: `${id}-root`, type: "column", children } });
    const text = (id: string, content: string, variant = "font.body"): Element => ({ id, type: "text", content, variant });
    const button = (id: string, label: string, navigate: string): Element => ({ id, type: "button", label, action: { navigate } });
    const card: Element = { id: "ligne", type: "card", role: "ligne de liste", children: [text("nom", "Bowl poulet", "font.subtitle"), text("quantite", "Quantité : 1"), text("prix", "14,90 €"), { id: "plus", type: "icon", name: "plus" }, { id: "retirer", type: "icon", name: "trash" }] };
    const design: Design = {
      ...shop(),
      screens: [
        screen("plat", "Plat", [text("titre", "Bowl poulet", "font.title"), text("tarif", "14,90 €"), button("ajouter", "Ajouter au panier", "panier")]),
        screen("panier", "Panier", [card, { id: "total", type: "row", children: [text("mot", "Total"), text("somme", "16,89 €")] }, button("commander", "Commander", "paiement")]),
        screen("paiement", "Paiement", [text("a-payer", "16,89 €"), button("payer", "Payer 16,89 €", "merci")]),
        screen("merci", "Merci", [text("ok", "Merci !", "font.title")]),
      ],
    };
    const cart = cartOf(design)!;
    expect(cart.lines).toEqual([{ id: "ligne", title: "Bowl poulet", price: "14,90 €", quantity: 1 }]);
    expect(cart.fees).toBe(1.99);
    expect([...cart.screens.get("plat")!.adds.keys()]).toEqual(["ajouter"]);
    expect([...cart.screens.get("panier")!.edits.keys()]).toEqual(["plus", "retirer"]);
    expect([...cart.screens.get("paiement")!.pays]).toEqual(["payer"]);
  });

  it("dit le vrai montant sur « Voir mon panier », et rien à payer pour un panier vide", () => {
    const screen = (id: string, name: string, children: Element[]): Screen => ({ id, name, device: "iphone-15", root: { id: `${id}-root`, type: "column", children } });
    const text = (id: string, content: string): Element => ({ id, type: "text", content, variant: "font.body" });
    const button = (id: string, label: string, navigate?: string): Element => ({ id, type: "button", label, ...(navigate ? { action: { navigate } } : {}) });
    const design: Design = {
      ...shop(),
      screens: [
        screen("accueil", "Accueil", [text("resto", "Livraison 1,99 €"), button("voir", "Voir mon panier · 14,90 €", "panier"), button("autre", "Menu du jour · 14,90 €")]),
        screen("plat", "Plat", [text("tarif", "14,90 €"), button("ajouter", "Ajouter au panier · 14,90 €"), button("voir-2", "Voir le panier, 16,89 €", "panier")]),
        screen("panier", "Panier", [
          { id: "ligne", type: "card", role: "ligne de liste", children: [text("nom", "Bowl poulet"), text("quantite", "Quantité : 1"), text("prix", "14,90 €"), { id: "plus", type: "icon", name: "plus" }] },
          text("sous-total", "Sous-total 14,90 €"),
          text("livraison", "Livraison 1,99 €"),
          text("somme", "Total 16,89 €"),
          button("commander", "Commander", "paiement"),
        ]),
        screen("paiement", "Paiement", [text("frais", "Livraison 1,99 €"), button("payer", "Payer 16,89 €", "merci")]),
        screen("merci", "Merci", [text("recu", "Payé : 16,89 €"), text("dont", "dont livraison 1,99 €")]),
      ],
    };
    const cart = cartOf(design)!;
    const said = (state: typeof NEW_CART) => {
      const say = (at: string, id: string, t: string) => cartText(cart, state, cart.screens.get(at)!, id, t);
      return [say("accueil", "voir", "Voir mon panier · 14,90 €"), say("plat", "voir-2", "Voir le panier, 16,89 €"), say("panier", "livraison", "Livraison 1,99 €"), say("panier", "somme", "Total 16,89 €"), say("paiement", "frais", "Livraison 1,99 €")];
    };
    expect(said(changeLine(cart, NEW_CART, "ligne", 1))).toEqual(["Voir mon panier · 29,80 €", "Voir le panier, 31,79 €", "Livraison 1,99 €", "Total 31,79 €", "Livraison 1,99 €"]);
    expect(said(changeLine(cart, NEW_CART, "ligne", 0))).toEqual(["Voir mon panier · 0,00 €", "Voir le panier, 0,00 €", "Livraison 0,00 €", "Total 0,00 €", "Livraison 0,00 €"]);
    // Les autres prix ne bougent pas : un restaurant, un bouton sans panier, un ajout, un reçu.
    expect([...cart.screens.values()].map((s) => [...s.totals, ...s.fees])).toEqual([["voir"], ["voir-2"], ["sous-total", "somme", "livraison"], ["payer", "frais"], []]);
    for (const [target, code] of [["react-native", "cart.fee('Livraison 1,99 €')"], ["flutter", "cart.fee('Livraison 1,99\u00a0€')"], ["swiftui", 'cart.fee("Livraison 1,99\u00a0€")'], ["jetpack-compose", 'Cart.fee("Livraison 1,99\u00a0€")']] as const)
      expect(generateProject(design, target).files.find((f) => f.screenId === "panier")!.content.replaceAll("\u00a0", " ")).toContain(code.replaceAll("\u00a0", " "));
  });

  it("n'invente pas de panier, et suit celui des pages créées", () => {
    expect(TEMPLATES.filter((t) => cartOf(t.make())).map((t) => t.id)).toEqual(["ecommerce", "food"]);
    const cart = cartOf(createPages(shopyline()).design);
    expect(cart?.lines.length).toBeGreaterThan(0);
    expect([...cart!.screens.values()].some((s) => s.adds.size)).toBe(true);
  });

  it("ajoute, compte, retire, et garde les frais dans le total", () => {
    const cart = cartOf(shop())!;
    const total = (s: typeof NEW_CART) => cartText(cart, s, cart.screens.get("cart")!, "79-70", "79,70 €");
    let s = addArticle(cart, NEW_CART, { title: "sac en TOILE", price: "39,90 €" });
    expect(linesIn(cart, s)[0].quantity).toBe(2);
    s = addArticle(cart, s, { title: "Veste", price: "89,00 €" });
    s = addArticle(cart, s, { title: "Veste", price: "89,00 €" });
    expect(s.added).toHaveLength(1);
    expect(total(s)).toBe("297,60 €");
    s = changeLine(cart, s, s.added[0].id, 0);
    for (const l of cart.lines) s = changeLine(cart, s, l.id, 0);
    expect(total(s)).toBe("0,00 €");
    expect(changeLine(cart, s, cart.lines[0].id, -1).quantities[cart.lines[0].id]).toBe(0);
  });

  it("garde une ligne par couleur, et se vide une fois payé", () => {
    const cart = cartOf(shop())!;
    expect(cart.lines.map((l) => l.option)).toEqual(["Marin", "Bleu"]);
    expect(cart.screens.get("product")!.options.map((c) => c.labels)).toEqual([["Marin", "Noir", "Olive"]]);
    expect([...cart.screens.get("checkout")!.pays]).toEqual(["payer-79-70"]);
    const bag = { title: "Sac en toile", price: "39,90 €" };
    let s = addArticle(cart, addArticle(cart, addArticle(cart, NEW_CART, bag, "Noir"), bag, "noir"), bag, "Marin");
    expect(linesIn(cart, s).map((l) => [l.option, l.quantity])).toEqual([["Marin", 2], ["Bleu", 2], ["Noir", 2]]);
    s = emptyCart(cart, s);
    // La page « Merci » garde le montant payé : 39,90 × 4 + 19,90 × 2.
    expect(cartText(cart, s, cart.screens.get("confirmation")!, "79-70", "79,70 €")).toBe("199,40 €");
    expect(linesIn(cart, s).every((l) => l.quantity === 0)).toBe(true);
    expect(cartText(cart, s, cart.screens.get("cart")!, "79-70", "79,70 €")).toBe("0,00 €");
  });
  it("n'emporte pas des puces qui ne décrivent pas l'article", () => {
    const d = JSON.parse(JSON.stringify(shop()).replaceAll("Marin", "Description").replaceAll("Noir", "Avis").replaceAll('"Couleur"', '"En savoir plus"').replace("Description, quantité", "Quantité")) as Design;
    expect(cartOf(d)!.screens.get("product")!.options).toEqual([]);
  });
});

describe("code écrit", () => {
  it.each([
    ["react-native", "cart.add(article, ['Marin', 'Noir', 'Olive'][filtres]);", /nav\.go\('confirmation', 'modal'\);\s+cart\.clear\(\);/],
    ["flutter", "cart.add(sheet.open.title, sheet.open.price, ['Marin', 'Noir', 'Olive'][filtres])", /ConfirmationScreen[\s\S]*cart\.clear\(\);/],
    ["swiftui", 'cart.add(sheet.open.title, sheet.open.price, ["Marin", "Noir", "Olive"][filtres])', /; cart\.clear\(\)/],
    ["jetpack-compose", 'Cart.add(sheet.open.title, sheet.open.price, listOf("Marin", "Noir", "Olive")[filtres])', /; Cart\.clear\(\)/],
  ] as const)("emporte la couleur, et vide le panier une fois payé (%s)", (target, add, pay) => {
    const code = (id: string) => generateProject(shop(), target).files.find((f) => f.screenId === id)!.content.replace(/\s+/g, " ");
    expect(code("product")).toContain(add);
    expect(code("checkout")).toMatch(pay);
  });
  it.each(["react-native", "flutter", "swiftui", "jetpack-compose"] as const)("garde un titre hostile dans une chaîne (%s)", (target) => {
    const evil = "'; boum(); //${x} $y \\\\(x)";
    const d = JSON.parse(JSON.stringify(shop()).replaceAll("Sac en toile", evil)) as Design;
    for (const f of generateProject(d, target).files.filter((x) => /cart/i.test(x.path) || x.screenId)) {
      const code = f.content.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\/\/.*/g, "''");
      expect(code).not.toContain("boum");
      if (target === "swiftui") expect(f.content.replaceAll("\\\\", "")).not.toContain("\\(x");
      if (target === "jetpack-compose") expect(f.content.replaceAll("\\$", "")).not.toMatch(/\$(y|\{x)/);
    }
  });
  it("n'écrit le panier que dans une boutique", () => {
    const paths = (d: Design) => generateProject(d, "react-native").files.map((f) => f.path);
    expect(paths(shop())).toContain("src/cartItems.ts");
    expect(paths(shopyline())).not.toContain("src/cart.ts");
  });
  it.each([
    ["swiftui", "swift", "cart.", "article: \"veste-legere\"", "if cart.has(\"halteres-en-fonte-2\") {"],
    ["jetpack-compose", "kt", "Cart.", "article = \"veste-legere\"", "if (Cart.has(\"halteres-en-fonte-2\")) {"],
  ] as const)("panier, fiche et mémoire suivent l'article (%s)", (target, ext, cart, link, line) => {
    const files = generateProject(shop(), target).files;
    const of = (name: string) => files.find((f) => f.path.endsWith(`/${name}.${ext}`))?.content;
    expect(of("CatalogScreen")).toContain(link);
    expect(of("ProductScreen")).toContain(`${cart}add(sheet.open.title, sheet.open.price, `);
    expect(of("ProductScreen")).toContain('sheet.saved("product/header-0")');
    for (const part of [line, `${cart}total("79,70\u00a0€")`, "CartLines()"]) expect(of("CartScreen")).toContain(part);
    expect(of("CheckoutScreen")).toContain(`${cart}total("Payer 79,70\u00a0€")`);
    expect(["Saved", "Cart", "CartItems", "Articles", "ArticleSheet", "Money"].filter((n) => !of(n))).toEqual([]);
    // Un design sans panier ni fiche n'en reçoit pas les fichiers.
    expect(generateProject(shopyline(), target).files.filter((f) => /\/(Cart|CartLines|Article\w*|Money)\.\w+$/.test(f.path))).toEqual([]);
  });
});

describe("éditeur", () => {
  beforeEach(() => localStorage.clear());
  it("met l'article dans le panier, et l'oublie quand on recommence", async () => {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shop(), link: null }));
    const { container } = render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Parcours" }));
    const view = () => within(container.querySelector<HTMLElement>("[data-flow-screen]")!);
    fireEvent.click(view().getByText("Baskets blanches"));
    fireEvent.click(view().getByText("Ajouter au panier"));
    expect(view().getByText("Baskets blanches")).toBeTruthy();
    expect(view().getAllByText("153,70 €")).toHaveLength(2);
    expect(view().getByText("Marin, quantité 1", { selector: ".wm-cart-line *" })).toBeTruthy();
    for (const b of view().getAllByRole("button", { name: /^Retirer/ })) fireEvent.click(b);
    expect(view().getByText("Votre panier est vide.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Recommencer/ }));
    fireEvent.click(view().getByText("Panier"));
    expect(view().getByText("Marin, quantité 1")).toBeTruthy();
  });
});
