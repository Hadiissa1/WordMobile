import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import type { Design } from "../src/model/types";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

const KEY = "wordmobile.draft.v1";
const open = (fetchImpl?: typeof fetch) => render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} fetchImpl={fetchImpl} />);
const radio = (name: RegExp) => screen.getByRole("radio", { name }) as HTMLInputElement;
const language = (name: RegExp) => screen.getByRole("button", { name });
const go = () => screen.getByRole("button", { name: /ommencer$/ }) as HTMLButtonElement;
const saved = () => (JSON.parse(localStorage.getItem(KEY) ?? "null") as { design: Design } | null)?.design;
const projectName = () => (screen.getByLabelText("Nom du design") as HTMLInputElement).value;

describe("page de démarrage", () => {
  it("joue l'exemple de la première visite, sans rien créer", () => {
    open();
    const visit = within(screen.getByRole("region", { name: "Première visite ?" }));
    const press = (name: RegExp) => fireEvent.click(visit.getByRole("button", { name }));
    press(/^Ouvrir le modèle/);
    expect(visit.getByText("Sac Horizon")).toBeTruthy();
    press(/^Sélectionner le bouton →/);
    press(/^Ajouter au panier/);
    expect(visit.getByRole("button", { name: "Ajouter au panier" }).className).toContain("styled");
    press(/^Tester le panier →/);
    press(/^Valider la commande/);
    expect(visit.getByText("Commande confirmée")).toBeTruthy();
    press(/^Voir le brief/);
    expect(visit.getByText("Sac Horizon → Mon panier → Commande confirmée")).toBeTruthy();
    press(/^Ouvrir E-commerce/);
    expect(visit.getByText("Étape 2 sur 6")).toBeTruthy();
    expect(saved()).toBeUndefined();
    expect(location.pathname).toBe("/langage");
  });

  it("demande le langage, puis ouvre le modèle choisi, déjà relié", async () => {
    open();
    // Rien d'autre à choisir tant que le langage ne l'est pas.
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.click(language(/React Native/));
    fireEvent.click(radio(/^E-commerce/));
    expect((screen.getByLabelText("Nom du projet") as HTMLInputElement).value).toBe("Ma boutique");
    fireEvent.change(screen.getByLabelText("Nom du projet"), { target: { value: "Chez Hadi" } });
    fireEvent.click(go());

    await screen.findByText(/Design valide/);
    expect(projectName()).toBe("Chez Hadi");
    expect(within(screen.getByRole("navigation", { name: "Écrans" })).getByText("Panier")).toBeTruthy();
    await waitFor(() => expect(saved()?.target).toBe("react-native"), { timeout: 2000 });

    // Le langage se change dans l'onglet Projet, et s'annule.
    fireEvent.click(screen.getByRole("tab", { name: "Projet" }));
    const select = screen.getByLabelText(/Langage du projet/) as HTMLSelectElement;
    expect(select.value).toBe("react-native");
    fireEvent.change(select, { target: { value: "" } });
    expect(select.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: /Annuler/ }));
    expect(select.value).toBe("react-native");
  });

  it("commence avec un exemple blanc, à la taille d'un appareil de la techno", async () => {
    open();
    fireEvent.click(language(/Jetpack Compose/));
    fireEvent.click(go());
    await screen.findByText(/Design valide/);
    expect(screen.getByText("Conteneur vide")).toBeTruthy();
    expect((screen.getByLabelText("Appareil") as HTMLSelectElement).value).toBe("pixel-8");
  });

  it("chaque page a son adresse, et « Précédent » marche", async () => {
    const at = (path: string) => waitFor(() => expect(window.location.pathname).toBe(path));
    open();
    await at("/langage");
    fireEvent.click(screen.getByRole("button", { name: "Découvrir le scénario" }));
    await at("/scenario");
    fireEvent.click(screen.getByRole("button", { name: "Nouveau projet" }));
    await at("/langage");
    fireEvent.click(language(/Flutter/));
    await at("/modeles");
    act(() => window.history.back());
    await at("/langage");
    // Le langage choisi reste encadré.
    expect(language(/Flutter/).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(language(/Flutter/));
    fireEvent.click(go());
    await screen.findByText(/Design valide/);
    await at("/");
    // Revenir en arrière garde le design ouvert.
    act(() => window.history.back());
    await screen.findByRole("button", { name: /^Revenir à/ });
    act(() => window.history.forward());
    await screen.findByText(/Design valide/);
  });

  it("sans langage choisi, l'adresse des modèles mène au langage et garde la fin de l'adresse", () => {
    window.history.replaceState(null, "", "/modeles?code=abc");
    open();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(window.location.pathname + window.location.search).toBe("/langage?code=abc");
  });

  it("avec un brouillon, l'adresse du langage ouvre la page, et on peut revenir", async () => {
    localStorage.setItem(KEY, JSON.stringify({ design: { ...shopyline(), target: "flutter" }, link: null }));
    window.history.replaceState(null, "", "/langage");
    open();
    expect(language(/Flutter/).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /^Revenir à/ }));
    await screen.findByText(/Design valide/);
    expect(window.location.pathname).toBe("/");
  });

  it("n'enregistre aucun brouillon tant que rien n'est choisi", async () => {
    open();
    await act(() => new Promise((r) => setTimeout(r, 450)));
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("« Nouveau » prévient avant de remplacer, et permet de revenir", async () => {
    localStorage.setItem(KEY, JSON.stringify({ design: { ...shopyline(), target: "flutter" }, link: null }));
    open();
    await screen.findByText(/Design valide/);
    const before = projectName();
    fireEvent.click(screen.getByRole("button", { name: "Nouveau" }));
    expect(language(/Flutter/).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(language(/Flutter/));
    expect(screen.getByText(/n'est pas enregistré en ligne et sera remplacé/)).toBeTruthy();
    // Les raccourcis ne touchent pas au design caché derrière.
    fireEvent.keyDown(window, { key: "Delete" });
    fireEvent.click(screen.getByRole("button", { name: /^Revenir à/ }));
    expect(projectName()).toBe(before);

    fireEvent.click(screen.getByRole("button", { name: "Nouveau" }));
    fireEvent.click(language(/Flutter/));
    fireEvent.click(radio(/^SaaS/));
    fireEvent.click(screen.getByRole("button", { name: "Remplacer et commencer" }));
    await screen.findByText(/Design valide/);
    expect(projectName()).toBe("Mon SaaS");
  });

  it("range le modèle dans un projet en ligne encore vide", async () => {
    const calls: string[] = [];
    const f = vi.fn(async (url: string, init: RequestInit) => {
      const path = url.replace("http://api.test/v1", "");
      calls.push(`${init.method ?? "GET"} ${path}`);
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
      if (path === "/me") return json({ id: "u", display_name: "Hadi", auth: "api_token" });
      if (path === "/orgs") return json([{ id: "o", name: "Perso", role: "owner" }]);
      if (init.method === "PUT") return json({ project_id: "p", revision: 1, updated_at: "" }, 201);
      if (path.endsWith("/design")) return json({ error: { code: "no_design", message: "vide" } }, 404);
      return json({ items: [{ id: "p", org_id: "o", name: "Boutique", updated_at: "", design_revision: null }], next: null });
    }) as unknown as typeof fetch;
    open(f);
    fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));
    fireEvent.change(screen.getByLabelText(/Jeton wm_/), { target: { value: "wm_" + "b".repeat(43) } });
    fireEvent.click(screen.getByRole("button", { name: "Utiliser ce jeton" }));
    await screen.findByText("Boutique");
    // Rien à créer « avec le design actuel » : aucun design n'est ouvert.
    expect(screen.queryByLabelText("Nom du nouveau projet")).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ouvrir" })));
    await screen.findByText(/le modèle choisi y sera enregistré/);
    fireEvent.click(language(/Flutter/));
    expect((screen.getByLabelText("Nom du projet") as HTMLInputElement).value).toBe("Boutique");
    fireEvent.click(radio(/^Agent IA/));
    fireEvent.click(go());
    await screen.findByText(/Design valide/);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Enregistrer" })));
    await screen.findByText(/révision 1/);
    expect(calls.some((c) => c.startsWith("PUT /projects/p/design"))).toBe(true);
  });
});
