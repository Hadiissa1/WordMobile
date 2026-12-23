import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { appendHeard, defaultLang, heardText, voiceError, type Recognition } from "../src/model/speech";
import { App } from "../src/ui/App";
import { PhonePage } from "../src/ui/PhonePage";
import { shopyline } from "./helpers";

const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const SECRET = `wmp_${"a".repeat(43)}`;
const FAR = "2099-01-01T00:00:00Z";

/** Un navigateur qui sait écouter ; `say` joue ce qu'il entend. */
let mics: FakeRecognition[] = [];
class FakeRecognition implements Recognition {
  lang = "";
  continuous = false;
  interimResults = false;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onend: Recognition["onend"] = null;
  start = vi.fn(() => void mics.push(this));
  stop = vi.fn(() => this.onend?.());
  abort = vi.fn(() => {
    this.onerror?.({ error: "aborted" });
    this.onend?.();
  });
  say(...texts: string[]) {
    act(() => this.onresult?.({ results: texts.map((transcript) => [{ transcript }]) }));
  }
}

beforeEach(() => {
  mics = [];
  vi.stubGlobal("webkitSpeechRecognition", FakeRecognition);
  vi.stubGlobal("isSecureContext", true);
  return () => vi.unstubAllGlobals();
});

describe("texte entendu", () => {
  const heard = (...t: string[]) => heardText(t.map((transcript) => [{ transcript }]));
  it("met les phrases bout à bout, sans les répétitions d'Android", () => {
    expect(heard("ajoute un bouton", " en bas ")).toBe("ajoute un bouton en bas");
    expect(heard("Ajoute", "ajoute un", "ajoute un bouton")).toBe("ajoute un bouton");
    // Un mot qui commence pareil n'est pas une répétition.
    expect(heard("un", "une image")).toBe("un une image");
    expect(heard("", "  ")).toBe("");
  });
  it("s'ajoute à ce qui est écrit, sans dépasser", () => {
    expect(appendHeard("Déjà là ", "et la suite", 100)).toBe("Déjà là et la suite");
    expect(appendHeard("Déjà là ", "", 100)).toBe("Déjà là ");
    expect(appendHeard("abc", "def", 5)).toBe("abc d");
  });
  it("choisit la langue du navigateur si elle est proposée", () => {
    expect(defaultLang("ar-LB")).toBe("ar-SA");
    expect(defaultLang("fi")).toBe("fr-FR");
    expect(defaultLang(undefined)).toBe("fr-FR");
    expect(voiceError("aborted")).toBeNull();
  });
});

describe("sur le téléphone", () => {
  function open(accepts_requests = true) {
    const server = { accepts_requests, request_id: null as string | null, request_status: null as string | null, request_message: null as string | null };
    const sent: Record<string, unknown>[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      if (init!.method === "POST") {
        sent.push(JSON.parse(String(init!.body)));
        return json(201, { id: `r${sent.length}` });
      }
      return json(200, { revision: 1, screen_id: "home", theme: "light", expires_at: FAR, ...server, ...(url.searchParams.has("known") ? {} : { document: shopyline() }) });
    }) as unknown as typeof fetch;
    render(<PhonePage secret={SECRET} apiUrl="http://api.test" fetchImpl={fetchImpl} />);
    return { server, sent };
  }
  const openAsk = async () => fireEvent.click(await screen.findByRole("button", { name: "Demander un changement" }));
  const area = () => screen.getByLabelText("Votre demande") as HTMLTextAreaElement;

  it("n'a pas de micro tant que l'éditeur n'accepte pas", async () => {
    const { server } = open(false);
    await screen.findByRole("button", { name: "Menu de l'aperçu" });
    expect(screen.queryByRole("button", { name: "Demander un changement" })).toBeNull();
    server.accepts_requests = true;
    await screen.findByRole("button", { name: "Demander un changement" }, { timeout: 2500 });
  });

  it("dicte après accord, laisse corriger, envoie, suit, puis annule", async () => {
    const { server, sent } = open();
    await openAsk();
    fireEvent.click(screen.getByRole("button", { name: "Dicter" }));
    // Rien n'écoute avant l'accord.
    expect(mics).toHaveLength(0);
    expect(screen.getByRole("alertdialog").textContent).toContain("Apple, Google");
    fireEvent.click(screen.getByRole("button", { name: "Utiliser le micro" }));
    mics[0].say("ajoute un");
    mics[0].say("ajoute un bouton");
    expect(area().value).toBe("ajoute un bouton");
    fireEvent.click(screen.getByRole("button", { name: "Arrêter la dictée" }));
    expect(mics[0].stop).toHaveBeenCalled();

    // Deuxième écoute : à la suite, sans redemander.
    fireEvent.click(screen.getByRole("button", { name: "Dicter" }));
    mics[1].say("de partage");
    expect(area().value).toBe("ajoute un bouton de partage");
    // Corriger au clavier coupe le micro, et un résultat en retard n'écrase rien.
    fireEvent.change(area(), { target: { value: "ajoute un bouton Partager" } });
    expect(mics[1].abort).toHaveBeenCalled();
    mics[1].say("en retard");
    expect(area().value).toBe("ajoute un bouton Partager");

    fireEvent.click(screen.getByRole("button", { name: "Envoyer à l'IA" }));
    await screen.findByText("Envoyé à l'éditeur…");
    expect(sent[0]).toEqual({ kind: "edit", prompt: "ajoute un bouton Partager", screen_id: "home" });
    Object.assign(server, { request_id: "r1", request_status: "working" });
    await screen.findByText(/L'IA travaille/, undefined, { timeout: 2500 });
    server.request_status = "done";
    await screen.findByText("C'est fait.", undefined, { timeout: 2500 });
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(sent[1]).toEqual({ kind: "undo", prompt: "", screen_id: "home" }));
    Object.assign(server, { request_id: "r2", request_status: "failed", request_message: "Le design a changé." });
    await screen.findByText("Le design a changé.", undefined, { timeout: 2500 });
  }, 15_000);

  it("reste utilisable au clavier sans dictée, ou hors https", async () => {
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    const { sent } = open();
    await openAsk();
    expect(screen.queryByRole("button", { name: "Dicter" })).toBeNull();
    expect(screen.getByText(/touche micro du clavier/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Nouvel écran"));
    fireEvent.change(area(), { target: { value: "un profil" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer à l'IA" }));
    await waitFor(() => expect(sent[0]).toMatchObject({ kind: "generate", prompt: "un profil" }));
  });

  it("dit pourquoi le micro ne marche pas", async () => {
    localStorage.setItem("wordmobile.voice.ok", "1");
    open();
    await openAsk();
    fireEvent.click(screen.getByRole("button", { name: "Dicter" }));
    act(() => mics[0].onerror?.({ error: "not-allowed" }));
    expect(screen.getByRole("alert").textContent).toContain("bloqué");
    vi.stubGlobal("isSecureContext", false);
    act(() => mics[0].onend?.());
    fireEvent.click(screen.getByRole("button", { name: "Dicter" }));
    expect(screen.getByRole("alert").textContent).toContain("https");
    expect(mics).toHaveLength(1);
  });
});

describe("dans l'éditeur", () => {
  /** Un serveur avec un aperçu ouvert et une IA qui change le titre de l'écran. */
  async function open({ aiFails = false } = {}) {
    localStorage.setItem("wordmobile.draft.v1", JSON.stringify({ design: shopyline(), link: { orgId: "o", projectId: "p1", projectName: "ShopyLine", revision: 1 } }));
    const server = { accepts_requests: false, request: null as Record<string, unknown> | null };
    const jobs: Record<string, unknown>[] = [];
    const answers: string[] = [];
    const preview = () => ({ id: "v1", revision: 1, expires_at: FAR, watching: true, ...server });
    const login = shopyline().screens[1];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (path.endsWith("/phone-preview")) return json(201, { secret: SECRET, preview: preview() });
      if (path.endsWith("/v1/requests")) {
        server.accepts_requests = body.allowed;
        return json(200, preview());
      }
      if (path.includes("/v1/requests/")) {
        answers.push(`${path.split("/").at(-1)} ${body.status}${body.message ? ` ${body.message}` : ""}`);
        server.request = null;
        return json(204, null);
      }
      if (path.includes("/phone-preview/")) return json(200, preview());
      if (path.endsWith("/ai/usage")) return json(200, { enabled: true, model: "m", used_today: 0, daily_limit: 30, available: true });
      if (path.endsWith("/ai/jobs")) {
        if (aiFails) return json(429, { error: { code: "ai_quota", message: "quota du jour atteint" } });
        jobs.push(body);
        return json(202, { id: "job1", status: "queued", used_today: 1, daily_limit: 30 });
      }
      if (path.endsWith("/ai/jobs/job1")) {
        const element = structuredClone(login.root) as { children: unknown[] };
        element.children.push({ id: "share", type: "button", label: "Partager" });
        return json(200, { id: "job1", status: "done", kind: "edit", project_id: "p1", result: { tokens: {}, screen_id: "login", element, changes: [{ id: "share", why: "Demandé" }] } });
      }
      return json(200, []);
    }) as unknown as typeof fetch;
    const auth = new Auth(readAuthConfig({}));
    auth.useApiToken(`wm_${"b".repeat(43)}`);
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: "Sur téléphone" }));
    fireEvent.click(screen.getByRole("button", { name: "Afficher le QR code" }));
    const allow = (await screen.findByLabelText("Accepter les demandes de ce téléphone")) as HTMLInputElement;
    expect(allow.checked).toBe(false);
    fireEvent.click(allow);
    await waitFor(() => expect(allow.checked).toBe(true));
    return { server, jobs, answers };
  }
  const shared = () => document.querySelector('.phone [data-wm-id="share"]');

  it("prend la demande, l'applique sur l'écran du téléphone, et l'annule à la demande", async () => {
    const { server, jobs, answers } = await open();
    server.request = { id: "r1", kind: "edit", prompt: "ajoute un bouton de partage", screen_id: "login" };
    await waitFor(() => expect(answers).toEqual(["r1 working", "r1 done"]), { timeout: 6000 });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ kind: "edit", prompt: "ajoute un bouton de partage", design: { screens: [{ id: "login" }] } });
    // Appliquée tout de suite : la personne regarde son téléphone.
    expect(shared()).toBeTruthy();
    server.request = { id: "r2", kind: "undo", prompt: "", screen_id: "login" };
    await waitFor(() => expect(answers.slice(2)).toEqual(["r2 working", "r2 done"]), { timeout: 4000 });
    expect(shared()).toBeNull();
    server.request = { id: "r3", kind: "edit", prompt: "x", screen_id: "parti" };
    await waitFor(() => expect(answers.at(-1)).toContain("n'existe plus"), { timeout: 4000 });
    expect(jobs).toHaveLength(1);
  }, 20_000);

  it("dit au téléphone pourquoi l'IA n'a pas pu", async () => {
    const { server, answers } = await open({ aiFails: true });
    server.request = { id: "r1", kind: "generate", prompt: "un profil", screen_id: "home" };
    await waitFor(() => expect(answers).toEqual(["r1 working", "r1 failed Quota du jour atteint."]), { timeout: 5000 });
  }, 10_000);

  it("dicte aussi dans la barre sous le téléphone", async () => {
    localStorage.setItem("wordmobile.voice.ok", "1");
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    const bar = document.querySelector(".prompt-bar")!;
    fireEvent.click(bar.querySelector(".mic")!);
    mics[0].say("plus moderne");
    expect((screen.getByLabelText("Demande à l'IA") as HTMLInputElement).value).toBe("plus moderne");
  });
});
