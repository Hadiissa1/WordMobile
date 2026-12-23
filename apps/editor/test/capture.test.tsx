import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { buildRequest } from "../src/model/ai";
import { CaptureError, imageIn, readCapture, sentSize } from "../src/model/capture";
import { App } from "../src/ui/App";
import { shopyline } from "./helpers";

const image = (name = "ecran.png") => new File([new Uint8Array([1, 2, 3])], name, { type: "image/png" });

/** jsdom n'a ni décodeur d'image ni canevas : `weights` est le poids du PNG à chaque essai. */
function fakeBrowser(size: { width: number; height: number }, weights = [10]) {
  const sizes: [number, number][] = [];
  vi.stubGlobal("createImageBitmap", async () => ({ ...size, close: () => undefined }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect: () => undefined, drawImage: () => undefined } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, done) {
    sizes.push([this.width, this.height]);
    done(new Blob([new Uint8Array(weights[Math.min(sizes.length, weights.length) - 1])]));
  });
  return sizes;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("préparer une capture", () => {
  it("réduit au plus grand côté utile, sans jamais agrandir", () => {
    expect(sentSize(1179, 2556)).toEqual({ width: 723, height: 1568 });
    expect(sentSize(393, 852)).toEqual({ width: 393, height: 852 });
    expect(() => sentSize(100, 800)).toThrow(CaptureError);
    expect(() => sentSize(400, 5000)).toThrow(/un seul écran/);
  });

  it("réduit encore une photo trop lourde", async () => {
    const sizes = fakeBrowser({ width: 1000, height: 1500 }, [3 * 1024 * 1024 + 1, 100]);
    const c = await readCapture(image());
    expect(sizes).toEqual([[1000, 1500], [800, 1200]]);
    expect(atob(c.data)).toHaveLength(100);
  });

  it("explique une image illisible", async () => {
    vi.stubGlobal("createImageBitmap", async () => Promise.reject(new Error("x")));
    await expect(readCapture(image())).rejects.toThrow(/PNG, JPEG ou WebP/);
  });

  it("ne prend que les images d'un collage", () => {
    const text = new File(["a"], "a.txt", { type: "text/plain" });
    expect(imageIn({ files: [text] } as never)).toBeNull();
    expect(imageIn({ files: [text, image("b.png")] } as never)?.name).toBe("b.png");
    expect(imageIn(null)).toBeNull();
  });
});

describe("recréer un écran", () => {
  beforeEach(() => {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 3 } }));
  });

  it("envoie les autres écrans déjà pris", () => {
    const d = shopyline();
    expect(buildRequest(d, 0, "recreate", "", null).other_screen_ids).toEqual(d.screens.slice(1).map((s) => s.id));
  });

  it("part sans texte, avec l'image collée, et ajoute l'écran", async () => {
    fakeBrowser({ width: 393, height: 852 });
    const bodies: Record<string, unknown>[] = [];
    const recreated = { id: "feed", name: "Fil", device: "iphone-15", root: { id: "page", type: "column", children: [{ id: "hello", type: "text", content: "Pour vous" }] } };
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      if (u.endsWith("/v1/ai/usage")) return json(200, { enabled: true, model: "m", used_today: 0, daily_limit: 30, available: true });
      if (u.endsWith("/ai/jobs")) {
        bodies.push(JSON.parse(String(init?.body)));
        return json(202, { id: "job1", status: "queued", used_today: 1, daily_limit: 30 });
      }
      if (u.endsWith("/v1/ai/jobs/job1")) return json(200, { id: "job1", status: "done", kind: "recreate", project_id: "p1", result: { tokens: {}, screen: recreated, changes: [{ id: "hello", why: "Vos couleurs" }] } });
      return json(404, { error: { code: "not_found", message: "?" } });
    }) as unknown as typeof fetch;
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken("wm_abcdefghijklmnopqrstuvwxyz");
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    await screen.findByText(/Design valide/);

    // Hors de l'onglet IA, un collage n'est pas intercepté.
    expect(fireEvent.paste(document.body, { clipboardData: { files: [image()] } })).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: "IA" }));
    fireEvent.click(await screen.findByRole("radio", { name: /Recréer un écran/ }));
    const ask = screen.getByRole("button", { name: "Demander à l'IA" }) as HTMLButtonElement;
    expect(ask.disabled).toBe(true);
    expect(fireEvent.paste(document.body, { clipboardData: { files: [image("voyage.png")] } })).toBe(false);
    await screen.findByText("voyage.png");
    await waitFor(() => expect(ask.disabled).toBe(false));
    fireEvent.click(ask);

    await screen.findByText("Nouvel écran ajouté.", {}, { timeout: 5000 });
    expect(bodies[0]).toMatchObject({ kind: "recreate", prompt: "" });
    expect(atob(bodies[0].image as string)).toHaveLength(10);
    expect(document.querySelector('.phone [data-wm-id="hello"]')?.textContent).toBe("Pour vous");
    expect(screen.getByAltText(/Capture d'origine/)).toBeTruthy();
  });
});
