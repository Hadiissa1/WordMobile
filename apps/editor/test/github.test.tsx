import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeGitHub } from "../e2e/fake-github.mjs";
import { generateProject, type GeneratedProject } from "../src/codegen";
import { MANIFEST } from "../src/codegen/folder";
import { blobSha, parseRepo, sendToGitHub, TOKEN_PAGE } from "../src/codegen/github";
import { TEMPLATES } from "../src/model/templates";
import { GitHubSend } from "../src/ui/GitHubSend";

const shop = generateProject(TEMPLATES[0].make(), "react-native");
const HOME = shop.files.find((f) => f.screenId)!.path;
/** Le même projet, après un changement d'écran. */
const changed = (p: GeneratedProject, path = HOME): GeneratedProject => ({ ...p, files: p.files.map((f) => (f.path === path ? { ...f, content: `${f.content}// neuf\n` } : f)) });

function plug(gh: FakeGitHub) {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const { status, body } = gh.handle(init.method!, url, new Headers(init.headers).get("authorization"), init.body ? JSON.parse(init.body as string) : undefined);
    return new Response(JSON.stringify(body), { status });
  });
  return (p = shop, now = new Date()) => sendToGitHub("moi/mon-app", "github_pat_bon", p, "Ma boutique", now);
}
afterEach(() => vi.unstubAllGlobals());

describe("envoi vers GitHub", () => {
  it("reconnaît un dépôt, écrit ou collé", () => {
    for (const t of ["moi/mon-app", " https://github.com/moi/mon-app ", "github.com/moi/mon-app.git", "https://github.com/moi/mon-app/"]) expect(parseRepo(t)).toBe("moi/mon-app");
    for (const t of ["", "mon-app", "a/b/c", "moi/..", "https://evil.test/moi/mon-app", "moi/mon app", "moi/app?x=1"]) expect(parseRepo(t)).toBeNull();
  });

  it("calcule l'empreinte de git", async () => {
    // printf 'hello\n' | git hash-object --stdin
    expect(await blobSha(new TextEncoder().encode("hello\n"))).toBe("ce013625030ba8dba906f756967f9e9ca394464a");
  });

  it("ouvre une pull request avec tout le projet, sans toucher à la branche principale", async () => {
    const gh = new FakeGitHub();
    const r = await plug(gh)();
    expect(r).toMatchObject({ url: "https://github.com/moi/mon-app/pull/1", opened: true, kept: ["README.md"] });
    expect(gh.files("main")).toEqual({ "README.md": "# Bonjour\n" });
    const files = gh.files(gh.pulls[0].head.ref);
    for (const f of shop.files) if (f.path !== "README.md") expect(files[f.path]).toBe(f.content);
    expect(files["README.md"]).toBe("# Bonjour\n");
    expect(files[MANIFEST]).toBeTruthy();
    expect(gh.pulls[0].body).toContain(shop.run[0]);
  });

  it("ajoute les changements suivants à la pull request ouverte, et seulement eux", async () => {
    const gh = new FakeGitHub();
    const send = plug(gh);
    await send();
    expect(await send()).toMatchObject({ opened: false, changed: 0, url: gh.pulls[0].html_url });
    expect(await send(changed(shop))).toMatchObject({ opened: false, changed: 1 });
    expect(gh.pulls).toHaveLength(1);
    expect(gh.files(gh.pulls[0].head.ref)[HOME]).toMatch(/neuf/);
  });

  it("après la fusion, part de la branche principale avec une autre pull request", async () => {
    const gh = new FakeGitHub();
    const send = plug(gh);
    await send(shop, new Date("2026-12-24T10:00:00Z"));
    gh.merge(gh.pulls[0]);
    expect(await send()).toMatchObject({ url: null, changed: 0 });
    expect(await send(changed(shop))).toMatchObject({ opened: true, changed: 1 });
    expect(gh.pulls).toHaveLength(2);
  });

  it("ne remplace pas un fichier changé sur GitHub, et retire ceux qui ne servent plus", async () => {
    const gh = new FakeGitHub();
    const send = plug(gh);
    await send();
    const branch = gh.pulls[0].head.ref;
    gh.edit(branch, { [HOME]: "// à moi\n" });
    const gone = shop.files.filter((f) => f.screenId)[1].path;
    const r = await send({ ...changed(shop), files: changed(shop).files.filter((f) => f.path !== gone) });
    expect(r.kept).toContain(HOME);
    expect(gh.files(branch)[HOME]).toBe("// à moi\n");
    expect(gh.files(branch)[gone]).toBeUndefined();
  });

  it("range le projet dans un dossier si le dépôt contient déjà autre chose", async () => {
    const gh = new FakeGitHub({ "README.md": "# Site\n", "index.html": "<p>" });
    const send = plug(gh);
    await send();
    const files = gh.files(gh.pulls[0].head.ref);
    expect(files["index.html"]).toBe("<p>");
    expect(files[`${shop.slug}/${HOME}`]).toBeTruthy();
    expect(files[HOME]).toBeUndefined();
    expect(await send()).toMatchObject({ changed: 0 });
    plug(new FakeGitHub({ "index.html": "<p>", [`${shop.slug}/x`]: "x" }));
    await expect(send()).rejects.toThrow(/n'a pas écrit/);
  });

  it("commence un dépôt vide", async () => {
    const gh = new FakeGitHub(null);
    expect(await plug(gh)()).toMatchObject({ opened: true, kept: [] });
    expect(Object.keys(gh.files("main"))).toEqual(["README.md"]);
  });

  it("n'écrase pas un envoi arrivé entre-temps", async () => {
    const gh = new FakeGitHub();
    const send = plug(gh);
    await send();
    const handle = gh.handle.bind(gh);
    gh.handle = (method, ...rest) => {
      if (method === "PATCH") gh.edit(gh.pulls[0].head.ref, { "autre.txt": "x" });
      return handle(method, ...rest);
    };
    await expect(send(changed(shop))).rejects.toThrow(/rien n'a été écrasé/);
    expect(gh.files(gh.pulls[0].head.ref)["autre.txt"]).toBe("x");
  });

  it("explique les refus", async () => {
    const gh = new FakeGitHub();
    const send = plug(gh);
    gh.token = "autre";
    await expect(send()).rejects.toThrow(/faux ou expiré/);
    gh.token = "github_pat_bon";
    await expect(sendToGitHub("moi/rien", "github_pat_bon", shop, "x")).rejects.toThrow(/introuvable/);
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 403 }));
    await expect(send()).rejects.toThrow(/Pull requests/);
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("réseau")));
    await expect(send()).rejects.toThrow(/ne répond pas/);
  });

  it("l'écran d'export envoie, montre la pull request et ne garde pas le jeton sur le disque", async () => {
    const gh = new FakeGitHub();
    plug(gh);
    render(<GitHubSend project={shop} name="Ma boutique" ready />);
    fireEvent.click(screen.getByRole("button", { name: "Relier GitHub" }));
    expect(screen.getByRole("link", { name: "Créer le jeton sur GitHub" }).getAttribute("href")).toBe(TOKEN_PAGE);
    fireEvent.change(screen.getByLabelText("Dépôt"), { target: { value: "mon-app" } });
    fireEvent.change(screen.getByLabelText("Jeton GitHub"), { target: { value: "github_pat_bon" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer sur GitHub" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/mon-compte/);
    fireEvent.change(screen.getByLabelText("Dépôt"), { target: { value: "https://github.com/moi/mon-app" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer sur GitHub" }));
    expect((await screen.findByRole("link", { name: "Ouvrir la pull request" })).getAttribute("href")).toBe(gh.pulls[0].html_url);
    expect(JSON.stringify({ ...localStorage })).not.toContain("github_pat_bon");
    expect(localStorage.getItem("wordmobile.github")).toBe("moi/mon-app");
  });
});
