import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { App } from "../src/ui/App";
import { startBlank } from "./helpers";

// jsdom n'a pas ResizeObserver : le canevas garde l'échelle 1.
function setup(fetchImpl?: typeof fetch) {
  const auth = new Auth(readAuthConfig({}));
  const utils = render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
  // Un brouillon gardé rouvre directement l'éditeur.
  if (!localStorage.getItem("wordmobile.draft.v1")) startBlank();
  return { auth, ...utils };
}

const canvas = () => document.querySelector(".phone") as HTMLElement;

describe("éditeur", () => {
  it("s'ouvre sur un écran vierge valide", async () => {
    setup();
    await screen.findByText(/Design valide/);
    expect(canvas().querySelector('[data-wm-id="page"]')).not.toBeNull();
    expect(screen.getByText("Conteneur vide")).toBeTruthy();
  });

  it("garde le dernier changement quand la page se ferme aussitôt", async () => {
    setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Titre\s*Heading/ }));
    window.dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem("wordmobile.draft.v1")).toContain(`"id":"title"`);
  });

  it("ajoute un élément, le modifie, puis annule", async () => {
    setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Titre\s*Heading/ }));
    const title = canvas().querySelector<HTMLElement>('[data-wm-id="title"]')!;
    expect(title.textContent).toBe("Titre");
    // L'élément ajouté est sélectionné : ses propriétés s'affichent.
    const textarea = screen.getByLabelText("Texte") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "B" } });
    fireEvent.change(textarea, { target: { value: "Bonjour" } });
    expect(canvas().querySelector('[data-wm-id="title"]')!.textContent).toBe("Bonjour");
    // Une seule étape d'annulation pour la frappe, une pour l'ajout.
    fireEvent.click(screen.getByRole("button", { name: /Annuler/ }));
    expect(canvas().querySelector('[data-wm-id="title"]')!.textContent).toBe("Titre");
    fireEvent.click(screen.getByRole("button", { name: /Annuler/ }));
    expect(canvas().querySelector('[data-wm-id="title"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Rétablir/ }));
    expect(canvas().querySelector('[data-wm-id="title"]')).not.toBeNull();
  });

  it("signale un token inconnu et désigne l'élément fautif", async () => {
    setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Bouton principal/ }));
    fireEvent.click(screen.getByRole("tab", { name: "Thème" }));
    const primaryRow = screen.getByText("color.primary").closest("tr")!;
    fireEvent.click(within(primaryRow).getByRole("button", { name: "Retirer color.primary" }));
    // Le bouton principal ne référence pas color.primary directement : le design reste valide.
    expect(await screen.findByText(/Design valide/)).toBeTruthy();
    // Une référence directe vers un token retiré est signalée.
    fireEvent.click(screen.getByRole("tab", { name: "Style" }));
    fireEvent.click(canvas().querySelector('[data-wm-id="button"]')!);
    const bg = screen.getAllByRole("combobox").find((s) => s.closest(".field")?.textContent?.startsWith("Fond"))!;
    fireEvent.change(bg, { target: { value: "color.surface" } });
    fireEvent.click(screen.getByRole("tab", { name: "Thème" }));
    fireEvent.click(screen.getByRole("button", { name: "Retirer color.surface" }));
    expect(await screen.findByText("1 problème")).toBeTruthy();
    expect(screen.getByText(/token inconnu : color.surface/)).toBeTruthy();
    expect(canvas().querySelector('[data-wm-id="button"]')!.className).toContain("wm-flagged");
  });

  it("raccourcis : supprimer, dupliquer, annuler", async () => {
    setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Paragraphe/ }));
    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    expect(canvas().querySelector('[data-wm-id="text-2"]')).not.toBeNull();
    fireEvent.keyDown(window, { key: "Delete" });
    expect(canvas().querySelector('[data-wm-id="text-2"]')).toBeNull();
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(canvas().querySelector('[data-wm-id="text-2"]')).not.toBeNull();
  });

  it("applique un préréglage de style sans casser le design", async () => {
    setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Carte produit/ }));
    fireEvent.click(screen.getByRole("tab", { name: "Thème" }));
    fireEvent.click(screen.getByRole("button", { name: /Néo-brutal/ }));
    expect(await screen.findByText(/Design valide/)).toBeTruthy();
    const price = canvas().querySelector<HTMLElement>('[data-wm-id="product-price"]')!;
    expect(price.style.color).toBe("rgb(255, 210, 63)");
  });

  it("garde le brouillon dans le navigateur", async () => {
    const first = setup();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Légende/ }));
    await waitFor(() => expect(localStorage.getItem("wordmobile.draft.v1")).toContain("caption"), { timeout: 2000 });
    first.unmount();
    setup();
    await screen.findByText(/Design valide/);
    expect(canvas().querySelector('[data-wm-id="caption"]')).not.toBeNull();
  });

  it("crée un projet en ligne puis gère un conflit sans rien écraser", async () => {
    const replies: Array<{ status: number; body: unknown; headers?: Record<string, string> }> = [
      { status: 200, body: { id: "u", display_name: "Hadi", auth: "api_token" } },
      { status: 200, body: [{ id: "o", name: "Perso", role: "owner" }] },
      { status: 200, body: { items: [], next: null } },
      { status: 201, body: { id: "p", org_id: "o", name: "Essai", updated_at: "", design_revision: null } },
      { status: 201, body: { project_id: "p", revision: 1, updated_at: "" } },
      { status: 412, body: { error: { code: "revision_conflict", message: "changé", current_revision: 2 } } },
      { status: 200, body: { project_id: "p", revision: 3, updated_at: "" } },
      { status: 200, body: {} },
    ];
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const f = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const r = replies.shift()!;
      return new Response(JSON.stringify(r.body), { status: r.status, headers: r.headers });
    }) as unknown as typeof fetch;
    setup(f);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));
    fireEvent.change(screen.getByLabelText(/Jeton wm_/), { target: { value: "wm_" + "b".repeat(43) } });
    fireEvent.click(screen.getByRole("button", { name: "Utiliser ce jeton" }));
    await screen.findByText("Hadi");
    fireEvent.change(screen.getByLabelText("Nom du nouveau projet"), { target: { value: "Essai" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Créer avec le design actuel/ })));
    await screen.findByText(/révision 1/);
    expect(calls[4].init.method).toBe("PUT");
    expect((calls[4].init.headers as Record<string, string>)["If-Match"]).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: /^Titre\s*Heading/ }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Enregistrer" })));
    await screen.findByText(/Rien n'a été écrasé/);
    expect((calls[5].init.headers as Record<string, string>)["If-Match"]).toBe('"1"');

    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Garder la mienne/ })));
    await screen.findByText(/révision 3/);
    expect((calls[6].init.headers as Record<string, string>)["If-Match"]).toBe('"2"');
    // Garder la mienne vaut aussi pour le code écrit à la main.
    expect(calls[7].url).toMatch(/\/v1\/projects\/p\/code$/);
    expect((calls[7].init.headers as Record<string, string>)["If-Match"]).toBe('"3"');
  });
});
