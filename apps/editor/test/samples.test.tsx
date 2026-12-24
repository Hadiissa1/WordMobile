import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { diffScreens } from "../src/model/history";
import { keepTeamFields } from "../src/model/notes";
import { countBinds, fillScreen, linkScreen, ordered, personalFields, readSamples, SAMPLE_LIMITS, trickySamples, unlinkAll, viewsOf, type SampleCollection, type SampleData } from "../src/model/samples";
import { TEMPLATES } from "../src/model/templates";
import { findById, updateElement } from "../src/model/tree";
import type { Design, Element } from "../src/model/types";
import { App } from "../src/ui/App";
import { validateDesign } from "../src/validator";
import { shopyline } from "./helpers";

const read = (text: string, name?: string): SampleData => {
  const r = readSamples(text, name);
  if (!r.ok) throw new Error(r.reason);
  return r.data;
};
const products = trickySamples().collections[0];
const home = () => shopyline().screens[0].root;
const linked = () => linkScreen(home(), products).root;
const el = (root: Element, id: string) => findById(root, id) as Record<string, any>;

describe("lire les données du projet", () => {
  it("une liste JSON : objets aplatis, nombres en texte, images reconnues, absences gardées", () => {
    const d = read(JSON.stringify([
      { "nom complet": "Thé", price: { amount: 4, currency: "EUR" }, photos: ["https://exemple.test/the.jpg"], stock: 0, tags: ["bio", "vrac"] },
      { "nom complet": "", price: null, photos: [], stock: 12 },
    ]), "produits.json");
    const [c] = d.collections;
    expect(c).toMatchObject({ name: "produits", label: "produits" });
    expect(c.fields).toContainEqual({ name: "photos", kind: "image" });
    expect(c.fields).toContainEqual({ name: "nom_complet", kind: "text" });
    expect(c.items[0]).toMatchObject({ nom_complet: "Thé", price_amount: "4", price_currency: "EUR", photos: "https://exemple.test/the.jpg", stock: "0", tags: "bio, vrac" });
    expect(c.items[1]).toMatchObject({ nom_complet: null, price_amount: null, photos: null, stock: "12", tags: null });
  });

  it("une réponse d'API, et le format de WordMobile", () => {
    const api = read('{"data":{"products":[{"name":"A"}],"total":1},"users":[{"name":"B"}]}');
    expect(api.collections.map((c) => c.name)).toEqual(["products", "users"]);
    expect(read(JSON.stringify(trickySamples()))).toEqual(trickySamples());
  });

  it("un CSV avec point-virgule, guillemets et retours à la ligne", () => {
    const [c] = read('\ufeffNom;Prix;Détail\r\n"Sac ""Weekend""";"89,00 €";"Deux\nlignes"\r\nThé;;\r\n', "liste.csv").collections;
    expect(c.fields.map((f) => f.name)).toEqual(["Nom", "Prix", "Detail"]);
    expect(c.items).toEqual([{ Nom: 'Sac "Weekend"', Prix: "89,00 €", Detail: "Deux\nlignes" }, { Nom: "Thé", Prix: null, Detail: null }]);
  });

  it("garde les cas limites d'une longue liste, dans les bornes du serveur", () => {
    const rows: object[] = Array.from({ length: 400 }, (_, i) => ({ nom: `Produit ${i}`, note: "x".repeat(300) }));
    rows[333] = { nom: "Un nom vraiment beaucoup plus long que tous les autres", note: null };
    const d = read(JSON.stringify(rows));
    const [c] = d.collections;
    expect(c.items).toHaveLength(SAMPLE_LIMITS.items);
    expect(c.items.some((i) => i.nom?.startsWith("Un nom vraiment"))).toBe(true);
    const huge = read(JSON.stringify(Array.from({ length: 80 }, () => ({ a: "é".repeat(5000), b: "z".repeat(2000) }))));
    expect(new TextEncoder().encode(JSON.stringify(huge)).length).toBeLessThanOrEqual(SAMPLE_LIMITS.bytes);
    expect([...huge.collections[0].items[0].a!]).toHaveLength(SAMPLE_LIMITS.chars);
  });

  it("dit pourquoi un fichier ne va pas", () => {
    for (const bad of ["[{", "[]", "{}", "[1,2]", "titre seul", ""]) expect(readSamples(bad)).toMatchObject({ ok: false });
  });

  it("repère les adresses e-mail", () => {
    expect(personalFields(read('[{"nom":"A","contact":"a@exemple.test"}]', "clients.json"))).toEqual(["clients › contact"]);
    expect(personalFields(trickySamples())).toEqual([]);
  });
});

describe("relier un écran", () => {
  it("la liste de produits : une carte par exemple, le reste intact", () => {
    const root = linked();
    expect(el(root, "products").bind).toEqual({ collection: "exemples", each: true });
    expect(el(root, "product-2-img").bind).toEqual({ field: "photo" });
    expect(el(root, "product-2-name").bind).toEqual({ field: "nom" });
    expect(el(root, "product-2-price").bind).toEqual({ field: "prix" });
    expect(el(root, "hello").bind).toBeUndefined();
    expect(countBinds(root)).toBe(7);
    expect(linkScreen(root, products).count).toBe(0);
    expect(unlinkAll(root)).toEqual(home());
  });

  it("ne relie pas un écran sans rapport", () => {
    expect(linkScreen(shopyline().screens[1].root, products).count).toBe(0);
  });

  it.each(TEMPLATES.map((t) => [t.name, t.make] as const))("%s : reste valide une fois relié", (_, make) => {
    const d = make();
    const screens = d.screens.map((s) => ({ ...s, root: linkScreen(s.root, products).root }));
    expect(validateDesign({ ...d, screens })).toMatchObject({ ok: true });
  });
});

describe("remplir un écran", () => {
  const data = trickySamples();
  it("tel quel : chaque carte prend l'exemple suivant", () => {
    const { root, missing } = fillScreen(linked(), data, "real");
    expect(el(root, "product-1-name").content).toBe("Sac en toile");
    expect(el(root, "product-2-price").content).toBe("189,00 €");
    expect(el(root, "hello").content).toBe("Bonjour Hadi");
    expect(missing).toEqual([]);
  });

  it("les plus longs d'abord, champ par champ", () => {
    const { root } = fillScreen(linked(), data, "long");
    expect(el(root, "product-1-name").content).toMatch(/^Veste de randonnée/);
    expect(el(root, "product-2-price").content).toBe("12 499,00 €");
    expect(ordered(products, "long", ["nom", "prix"])).toHaveLength(products.items.length);
  });

  it("les absences : texte vide, image signalée", () => {
    const { root, missing } = fillScreen(linked(), data, "missing");
    expect(el(root, "product-1-price").content).toBe("");
    expect(el(root, "product-1-img").alt).toBe("Image manquante");
    expect(missing).toEqual(expect.arrayContaining(["product-1-price", "product-1-img"]));
  });

  it("reprend au début quand il n'y a plus d'exemple, et ignore des données absentes", () => {
    const one: SampleCollection = { ...products, items: products.items.slice(0, 1) };
    const { root } = fillScreen(linked(), { ...data, collections: [one] }, "real");
    expect(el(root, "product-2-name").content).toBe("Sac en toile");
    const other: SampleData = { ...data, collections: [{ ...products, name: "autre" }] };
    expect(fillScreen(linked(), other, "real").root).toEqual(linked());
    expect(viewsOf(linked(), other)).toEqual([]);
    expect(viewsOf(linked(), { ...data, collections: [one] })).toEqual(["real", "long"]);
    expect(viewsOf(linked(), data)).toEqual(["real", "long", "missing"]);
  });
});

describe("ce qui appartient à l'équipe", () => {
  it("l'IA ne change pas les données reliées, et l'historique les nomme", () => {
    const now = linked();
    const fromAi = updateElement(unlinkAll(now), "product-1-name", { content: "Autre", bind: { field: "invente" } });
    const kept = keepTeamFields(fromAi, now);
    expect(el(kept, "product-1-name")).toMatchObject({ content: "Autre", bind: { field: "nom" } });
    expect(el(kept, "products").bind).toEqual({ collection: "exemples", each: true });
    const s = shopyline().screens[0];
    expect(JSON.stringify(diffScreens({ screen: s, tokens: shopyline().tokens }, { screen: { ...s, root: now }, tokens: shopyline().tokens }))).toMatch(/donnée montrée/);
  });
});

describe("l'outil Données", () => {
  const draft = () => JSON.parse(localStorage.getItem("wordmobile.draft.v1") ?? "null") as { design: Design; samples?: SampleData };
  const put = (extra: object = {}) => localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: null, ...extra }));
  beforeEach(() => put());
  afterEach(() => localStorage.clear());
  const open = () => fireEvent.click(screen.getByRole("tab", { name: "Données" }));
  const frame = (container: HTMLElement, view: string) => container.querySelector<HTMLElement>(`[data-sample="${view}"]`);

  it("coller une liste, relier, regarder ; le design ne garde aucune valeur", async () => {
    const { container } = render(<App />);
    open();
    fireEvent.change(screen.getByLabelText(/coller une liste/), { target: { value: '[{"nom":"Lampe secrète","prix":"12 €"},{"nom":"Table","prix":null}]' } });
    fireEvent.click(screen.getByRole("button", { name: "Utiliser cette liste" }));
    expect(screen.getByText(/restent dans ce navigateur/)).toBeTruthy();
    expect(frame(container, "real")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Relier cet écran" }));
    expect(screen.getByText(/5 éléments reliés/)).toBeTruthy();
    expect(within(frame(container, "real")!).getByText("Lampe secrète")).toBeTruthy();
    expect(frame(container, "missing")!.textContent).toContain("1 valeur absente");
    await waitFor(() => expect(draft().samples?.collections[0].items[0].nom).toBe("Lampe secrète"));
    expect(JSON.stringify(draft().design)).not.toContain("Lampe secrète");
    expect(validateDesign(draft().design)).toMatchObject({ ok: true });

    fireEvent.click(screen.getByRole("button", { name: "Tout délier sur cet écran" }));
    expect(frame(container, "real")).toBeNull();
  });

  it("choisir à la main ce que montre un élément", async () => {
    put({ design: { ...shopyline(), screens: [{ ...shopyline().screens[0], root: linked() }] }, samples: trickySamples() });
    const { container } = render(<App />);
    open();
    fireEvent.click(frame(container, "real")!.querySelector('[data-wm-id="product-1-name"]')!);
    fireEvent.change(screen.getByLabelText("Champ montré"), { target: { value: "description" } });
    expect(frame(container, "real")!.querySelector('[data-wm-id="product-1-name"]')!.textContent).toBe("Toile de coton épaisse.");
    fireEvent.change(screen.getByLabelText("Champ montré"), { target: { value: "" } });
    expect(frame(container, "real")!.querySelector('[data-wm-id="product-1-name"]')!.textContent).toBe("Sneakers Urban");
  });

  it("en ligne : montre ce que Claude Code a envoyé, et n'envoie un fichier que sur demande", async () => {
    put({ link: { orgId: "o", projectId: "p1", projectName: "Boutique", revision: 1 } });
    let stored: unknown = null;
    const sent: string[] = [];
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      if (!path.endsWith("/sample-data")) return json({ items: [] });
      const method = init?.method ?? "GET";
      if (method !== "GET") sent.push(method);
      if (method === "DELETE") return (stored = null), new Response(null, { status: 204 });
      if (method === "PUT") stored = { project_id: "p1", revision: 1, updated_at: "2026-12-23T10:00:00Z", data: JSON.parse(String(init!.body)) };
      return stored ? json(stored) : json({ error: { code: "no_sample_data", message: "Aucune donnée." } }, 404);
    }) as unknown as typeof fetch;
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken(`wm_${"a".repeat(43)}`);
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    open();
    await screen.findByText(/Envoie des exemples de données/);
    fireEvent.click(screen.getByRole("button", { name: "Exemples inventés" }));
    await act(async () => {});
    expect(sent).toEqual([]);
    fireEvent.click(await screen.findByRole("button", { name: "Enregistrer avec le projet" }));
    await screen.findByText(/Toute l'équipe les voit/);
    expect(stored).toMatchObject({ data: trickySamples() });
    fireEvent.click(screen.getByRole("button", { name: "Effacer du projet" }));
    await screen.findByText(/Envoie des exemples de données/);
    expect(sent).toEqual(["PUT", "DELETE"]);
  });
});
