import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import catalog from "../../../crates/profiles/catalog.json";
import { Auth, readAuthConfig } from "../src/auth/session";
import { ELEMENT_NAMES, guideFile, guideIds, guidePrompt, type TargetProfile } from "../src/model/targetCatalog";
import { isTested, TARGETS } from "../src/model/targets";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

const KEY = "wordmobile.draft.v1";
const ORG = { id: "o1", name: "Atelier", role: "owner" };

async function nativescript(): Promise<TargetProfile> {
  return { ...(JSON.parse(await guideFile("react-native")) as TargetProfile), id: "nativescript", name: "NativeScript" };
}

/** Un serveur qui garde les guides de l'équipe en mémoire. */
function server(role = "owner", refuse?: string) {
  let items: { target: string; revision: number; updated_at: string; profile: TargetProfile }[] = [];
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (url.endsWith("/v1/orgs")) return json(200, [{ ...ORG, role }]);
    if (url.includes("/v1/orgs/o1/targets")) {
      if (init?.method === "PUT") {
        if (refuse) return json(422, { error: { code: "invalid_target_profile", message: refuse } });
        const profile = JSON.parse(String(init.body)) as TargetProfile;
        items = [{ target: profile.id, revision: 1, updated_at: "2026-12-24T03:00:00Z", profile }];
        return json(200, items[0]);
      }
      if (init?.method === "DELETE") {
        items = [];
        return new Response(null, { status: 204 });
      }
      return json(200, { items });
    }
    return json(404, { error: { code: "not_found", message: "?" } });
  }) as unknown as typeof fetch;
}

function open(fetchImpl?: typeof fetch) {
  const auth = new Auth(readAuthConfig({}));
  if (fetchImpl) auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
  render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
}

const page = () => within(screen.getByRole("region", { name: "Catalogue des technos" }));
function upload(profile: unknown) {
  const text = JSON.stringify(profile);
  // jsdom n'a pas encore File.text().
  const file = Object.assign(new File([text], "guide.json"), { text: async () => text });
  fireEvent.change(screen.getByLabelText("Fichier du guide"), { target: { files: [file] } });
}

afterEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("catalogue des guides", () => {
  it("liste les mêmes technos que le serveur, chacune avec son guide complet", async () => {
    expect(TARGETS.map((t) => t.id).sort()).toEqual(catalog.map((e) => e.id).sort());
    expect(guideIds().sort()).toEqual(catalog.map((e) => e.id).sort());
    for (const t of TARGETS) {
      const guide = JSON.parse(await guideFile(t.id)) as TargetProfile;
      expect(guide.id).toBe(t.id);
      expect(Object.keys(guide.elements).sort()).toEqual(Object.keys(ELEMENT_NAMES).sort());
    }
    expect(isTested("flutter")).toBe(true);
    expect(isTested("swiftui")).toBe(false);
  });

  it("ne laisse pas le nom de la techno ajouter une consigne", () => {
    expect(guidePrompt(" Native\n\nScript ")).toContain("pour Native Script.");
    expect(guidePrompt("")).toContain("[nom de la techno]");
  });

  it("montre un guide, puis démarre un projet avec sa techno", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Voir le guide de chaque techno/ }));
    expect(location.pathname).toBe("/catalogue");
    fireEvent.change(page().getByRole("searchbox"), { target: { value: "swift" } });
    expect(page().queryByRole("button", { name: /Flutter/ })).toBeNull();
    fireEvent.click(page().getByRole("button", { name: /SwiftUI/ }));
    expect(await page().findByText("NavigationStack et sa barre")).toBeTruthy();
    expect(page().getByText(/pas encore utilisé dans une vraie application/)).toBeTruthy();
    fireEvent.click(page().getByRole("button", { name: "Choisir pour mon projet" }));
    expect(location.pathname).toBe("/modeles");
    fireEvent.click(screen.getByRole("button", { name: "Commencer" }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(KEY)!).design.target).toBe("swiftui"), { timeout: 2000 });
  });

  it("ajoute la techno de l'équipe, la choisit pour le projet, puis la retire", async () => {
    localStorage.setItem(KEY, JSON.stringify({ design: shopyline(), link: null }));
    open(server());
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "Projet" }));
    fireEvent.click(screen.getByRole("button", { name: /Voir les guides/ }));
    await waitFor(() => expect((page().getByRole("button", { name: "Ajouter un guide…" }) as HTMLButtonElement).disabled).toBe(false));
    upload(await nativescript());
    expect(await screen.findByText("Guide « NativeScript » ajouté pour Atelier.")).toBeTruthy();
    const guide = within(await page().findByRole("article", { name: "Guide NativeScript" }));
    expect(guide.getByText(/a vérifié sa forme, pas ses conseils/)).toBeTruthy();
    fireEvent.click(guide.getByRole("button", { name: "Choisir pour mon projet" }));

    const select = screen.getByLabelText(/Langage du projet/) as HTMLSelectElement;
    expect(select.value).toBe("nativescript");
    expect(screen.getByText(/guide ajouté par Atelier/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Voir les guides/ }));
    fireEvent.click(await page().findByRole("button", { name: "Retirer" }));
    fireEvent.click(screen.getByRole("button", { name: "Retirer le guide" }));
    expect(await screen.findByText("Guide « NativeScript » retiré.")).toBeTruthy();
    await waitFor(() => expect(page().queryByRole("button", { name: /NativeScript/ })).toBeNull());
  });

  it("dit pourquoi un guide est refusé, et qui peut en ajouter", async () => {
    window.history.replaceState(null, "", "/catalogue");
    open(server("owner", "profil de cible refusé : elements : « tabbar » manque"));
    await waitFor(() => expect((page().getByRole("button", { name: "Ajouter un guide…" }) as HTMLButtonElement).disabled).toBe(false));
    upload({ nom: "x" });
    expect((await page().findByRole("alert")).textContent).toContain("n'a pas d'id");
    upload(await nativescript());
    await waitFor(() => expect(page().getByRole("alert").textContent).toContain("« tabbar » manque"));
  });

  it("réserve l'ajout aux propriétaires", async () => {
    window.history.replaceState(null, "", "/catalogue");
    open(server("editor"));
    expect(await page().findByText(/Seul un propriétaire/)).toBeTruthy();
    expect((page().getByRole("button", { name: "Ajouter un guide…" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
