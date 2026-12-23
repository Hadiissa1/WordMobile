import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { buildRequest } from "../src/model/ai";
import { MAX_IMPORT, overflows } from "../src/model/importedPrompt";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

describe("un collage trop long pour la demande", () => {
  it("compte ce qui est déjà écrit, moins ce qui est remplacé", () => {
    const field = (value: string, selectionStart: number, selectionEnd: number) => ({ value, selectionStart, selectionEnd });
    expect(overflows(field("", 0, 0), "a".repeat(2000))).toBe(false);
    expect(overflows(field("b", 1, 1), "a".repeat(2000))).toBe(true);
    expect(overflows(field("b", 0, 1), "a".repeat(2000))).toBe(false);
  });
});

describe("créer un écran depuis un prompt importé", () => {
  beforeEach(() => {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 3 } }));
  });

  it("envoie les autres écrans déjà pris", () => {
    const d = shopyline();
    expect(buildRequest(d, 0, "import", "", null).other_screen_ids).toEqual(d.screens.slice(1).map((s) => s.id));
  });

  it("range un long collage, l'envoie à part de la demande, et ajoute l'écran", async () => {
    const bodies: Record<string, unknown>[] = [];
    const made = { id: "studio", name: "Studio", device: "iphone-15", root: { id: "page", type: "column", children: [{ id: "hello", type: "text", content: "Nos séances" }] } };
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      if (u.endsWith("/v1/ai/usage")) return json(200, { enabled: true, model: "m", used_today: 0, daily_limit: 30, available: true });
      if (u.endsWith("/ai/jobs")) {
        bodies.push(JSON.parse(String(init?.body)));
        return json(202, { id: "job1", status: "queued", used_today: 1, daily_limit: 30 });
      }
      if (u.endsWith("/v1/ai/jobs/job1")) return json(200, { id: "job1", status: "done", kind: "import", project_id: "p1", result: { tokens: {}, screen: made, changes: [{ why: "Ignoré : la vidéo de fond" }] } });
      return json(404, { error: { code: "not_found", message: "?" } });
    }) as unknown as typeof fetch;
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("tab", { name: "IA" }));

    const request = (await screen.findByLabelText(/Votre demande/)) as HTMLTextAreaElement;
    const paste = (text: string) => fireEvent.paste(request, { clipboardData: { files: [], getData: () => text } });
    // Un texte court reste un collage ordinaire.
    expect(paste("plus rond")).toBe(true);
    const long = `Hero sombre. ${"Très aéré. ".repeat(300)}`;
    expect(paste(long)).toBe(false);
    const source = screen.getByLabelText("Prompt à importer") as HTMLTextAreaElement;
    expect(source.value).toBe(long);
    expect(screen.getByText(/rangé ici/)).toBeTruthy();

    const ask = screen.getByRole("button", { name: "Demander à l'IA" }) as HTMLButtonElement;
    fireEvent.change(source, { target: { value: "x".repeat(MAX_IMPORT + 1) } });
    expect(ask.disabled).toBe(true);
    expect(screen.getByText(/Texte trop long/)).toBeTruthy();
    fireEvent.change(source, { target: { value: long } });
    expect(ask.disabled).toBe(false);
    fireEvent.click(ask);

    await screen.findByText("Nouvel écran ajouté.", {}, { timeout: 5000 });
    expect(bodies[0]).toMatchObject({ kind: "import", prompt: "", imported: long.trim() });
    expect(screen.getByText(/Ignoré : la vidéo de fond/)).toBeTruthy();
    expect(document.querySelector('.phone [data-wm-id="hello"]')?.textContent).toBe("Nos séances");
  });
});
