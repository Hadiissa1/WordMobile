import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeGitHub } from "../e2e/fake-github.mjs";
import { ApiClient } from "../src/api/client";
import { Auth, type SessionInfo } from "../src/auth/session";
import { generateProject } from "../src/codegen";
import { TEMPLATES } from "../src/model/templates";
import { AccountPage } from "../src/ui/AccountPage";
import { GitHubPage, takeGitHubReturn, type GitHubReturn } from "../src/ui/GitHubPage";
import { GitHubSend } from "../src/ui/GitHubSend";
import { useGitHubLink } from "../src/ui/useGitHubLink";

const shop = generateProject(TEMPLATES[0].make(), "react-native");
const CHOOSE = "https://github.com/apps/wordmobile/installations/new";

class FakeAuth extends Auth {
  constructor(private who: SessionInfo | null = { kind: "supabase", label: "ada@exemple.fr" }) {
    super({ providers: [], emailCode: false });
  }
  override get session() {
    return this.who;
  }
  override restore() {
    return Promise.resolve(this.who);
  }
  override accessToken() {
    return Promise.resolve("jwt");
  }
  override oauthGrants() {
    return Promise.resolve([]);
  }
}

/** Le serveur WordMobile, réduit au lien avec GitHub. */
class Server {
  available = true;
  login: string | null = "ada-dev";
  token = "github_pat_bon";
  /** Le jeton encore gardé, que GitHub refuse déjà. */
  stale: string | null = null;
  /** L'accès a été retiré sur GitHub. */
  gone = false;
  revoked = true;
  asked: string[] = [];
  fetch: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    this.asked.push(`${method} ${path}${body.renew ? " renew" : ""}`);
    const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    const no = (status: number, code: string) => ok({ error: { code, message: code } }, status);
    const status = () => ok({ available: this.available, linked: this.login && { login: this.login, linked_at: "2027-01-01T12:00:00Z" }, choose_url: this.available ? CHOOSE : null });
    if (path === "/v1/me") return ok({ id: "ada", display_name: "Ada", auth: "oidc" });
    if (path === "/v1/orgs") return ok([]);
    if (path === "/v1/me/github/start") return ok({ url: "https://github.com/login/oauth/authorize?state=abc" });
    if (path === "/v1/me/github/token") {
      if (!this.login || (body.renew && this.gone)) {
        this.login = null;
        return no(409, "github_unlinked");
      }
      if (this.stale && !body.renew) return ok({ token: this.stale });
      return ok({ token: this.token });
    }
    if (path !== "/v1/me/github") return no(404, "not_found");
    if (method === "POST") {
      if (body.code !== "bon" || body.state !== "abc") return no(400, "github_refused");
      this.login = "ada-dev";
    }
    if (method === "DELETE") {
      this.login = null;
      return ok({ revoked: this.revoked });
    }
    return status();
  };
}

let gh: FakeGitHub;
let server: Server;
beforeEach(() => {
  gh = new FakeGitHub();
  server = new Server();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const { status, body } = gh.handle(init.method!, url, new Headers(init.headers).get("authorization"), init.body ? JSON.parse(init.body as string) : undefined);
    return new Response(JSON.stringify(body), { status });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const api = () => new ApiClient("http://api.test", async () => "jwt", server.fetch);
function Send({ api, on = true }: { api: ApiClient; on?: boolean }) {
  return <GitHubSend project={shop} name="Ma boutique" ready link={useGitHubLink(api, on)} />;
}
const back = () => act(() => void document.dispatchEvent(new Event("visibilitychange")));

describe("le lien permanent avec GitHub", () => {
  it("relié : on choisit le dépôt dans la liste et on envoie, sans jeton", async () => {
    render(<Send api={api()} />);
    const list = (await screen.findByLabelText("Dépôt")) as HTMLSelectElement;
    // Un seul dépôt où écrire : déjà choisi. Ni l'archivé, ni celui en lecture.
    expect([...list.options].map((o) => o.textContent)).toEqual(["Choisir…", "moi/mon-app (privé)"]);
    expect(list.value).toBe("moi/mon-app");
    expect(screen.queryByLabelText("Jeton GitHub")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Envoyer sur GitHub" }));
    expect((await screen.findByRole("link", { name: "Ouvrir la pull request" })).getAttribute("href")).toBe(gh.pulls[0].html_url);
    expect(JSON.stringify({ ...localStorage })).not.toContain("github_pat_bon");
  });

  it("pas encore relié : GitHub s'ouvre à côté, et l'onglet se met à jour au retour", async () => {
    server.login = null;
    render(<Send api={api()} />);
    const go = await screen.findByRole("link", { name: "Relier GitHub" });
    expect([go.getAttribute("href"), go.getAttribute("target")]).toEqual(["/github", "_blank"]);
    screen.getByRole("button", { name: /^Voir en vidéo/ });
    fireEvent.click(screen.getByRole("button", { name: "Utiliser plutôt un jeton" }));
    screen.getByLabelText("Jeton GitHub");
    server.login = "ada-dev";
    back();
    await screen.findByText(/Relié au compte ada-dev/);
    expect(screen.queryByLabelText("Jeton GitHub")).toBeNull();
  });

  it("aucun dépôt choisi : le dit, puis le trouve au retour de GitHub", async () => {
    gh.chosen = false;
    render(<Send api={api()} />);
    await screen.findByText(/aucun dépôt/);
    expect(screen.getByRole("link", { name: "Choisir les dépôts" }).getAttribute("href")).toBe(CHOOSE);
    expect((screen.getByRole("button", { name: "Envoyer sur GitHub" }) as HTMLButtonElement).disabled).toBe(true);
    gh.chosen = true;
    back();
    await screen.findByLabelText("Dépôt");
  });

  it("remplace un jeton refusé, et propose de relier si l'accès a été retiré", async () => {
    server.stale = "ghu_vieux";
    const { unmount } = render(<Send api={api()} />);
    await screen.findByLabelText("Dépôt");
    expect(server.asked).toContain("POST /v1/me/github/token renew");
    unmount();
    server.gone = true;
    render(<Send api={api()} />);
    await screen.findByRole("link", { name: "Relier GitHub" });
  });

  it("sans GitHub App, ou sans compte, l'envoi avec un jeton reste comme avant", async () => {
    server.available = false;
    const { unmount } = render(<Send api={api()} />);
    await waitFor(() => expect(server.asked).toEqual(["GET /v1/me/github"]));
    fireEvent.click(screen.getByRole("button", { name: "Relier GitHub" }));
    screen.getByLabelText("Jeton GitHub");
    unmount();
    server.asked = [];
    render(<Send api={api()} on={false} />);
    screen.getByRole("button", { name: "Relier GitHub" });
    expect(server.asked).toEqual([]);
  });

  it("se retire dans l'espace client, et prévient si GitHub n'a pas répondu", async () => {
    window.history.replaceState(null, "", "/espace#connecteurs");
    server.revoked = false;
    render(<AccountPage auth={new FakeAuth()} apiUrl="http://api.test" fetchImpl={server.fetch} />);
    await screen.findByText(/Compte ada-dev, relié le 1 janvier 2027/);
    fireEvent.click(screen.getByRole("button", { name: "Retirer l'accès à GitHub" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Retirer l'accès" }));
    await screen.findByText(/Retirez aussi WordMobile dans GitHub/);
    screen.getByRole("link", { name: "Relier GitHub" });
  });
});

describe("la page qui relie GitHub", () => {
  const nothing: GitHubReturn = { code: null, state: null, error: null, setup: null };
  const open = (from: Partial<GitHubReturn> = {}, auth = new FakeAuth()) => {
    const navigate = vi.fn();
    render(<GitHubPage back={{ ...nothing, ...from }} auth={auth} apiUrl="http://api.test" fetchImpl={server.fetch} navigate={navigate} />);
    return navigate;
  };

  it("mène à GitHub, puis garde le lien au retour et efface le code de l'adresse", async () => {
    server.login = null;
    const navigate = open();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("https://github.com/login/oauth/authorize?state=abc"));
    window.history.replaceState(null, "", "/github?code=bon&state=abc");
    const from = takeGitHubReturn();
    expect(window.location.search).toBe("");
    open(from);
    await screen.findByText(/C'est relié, avec le compte ada-dev et un dépôt/);
    expect(server.asked.filter((a) => a === "POST /v1/me/github")).toHaveLength(1);
  });

  it("demande de choisir un dépôt s'il n'y en a pas", async () => {
    gh.chosen = false;
    open({ code: "bon", state: "abc" });
    expect((await screen.findByRole("link", { name: "Choisir mes dépôts" })).getAttribute("href")).toBe(CHOOSE);
  });

  it("explique une annulation ou un refus, et permet de recommencer", async () => {
    server.login = null;
    const navigate = open({ error: "access_denied", state: "abc" });
    await screen.findByText(/Vous avez annulé/);
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    open({ code: "faux", state: "abc" });
    await screen.findByText(/n'a pas confirmé/);
  });

  it("demande un compte WordMobile, et le dit quand le lien n'est pas ouvert", async () => {
    open({}, new FakeAuth(null));
    await screen.findByRole("link", { name: "Me connecter" });
    server.available = false;
    open();
    await screen.findByText(/pas encore ouvert/);
  });
});
