import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClient, type Activity } from "../src/api/client";
import { copyProject } from "../src/api/projects";
import { Auth, readAuthConfig } from "../src/auth/session";
import { activityLines, ago } from "../src/model/activity";
import { setAppearance } from "../src/model/appearance";
import { connectorOf } from "../src/model/connectors";
import { DRAFT_KEY } from "../src/model/draft";
import { invitationLink } from "../src/model/invitation";
import { AccountPage } from "../src/ui/AccountPage";
import { App } from "../src/ui/App";
import { exampleAccount } from "../src/ui/exampleAccount";
import { shopyline } from "./helpers";

afterEach(() => act(() => setAppearance("light")));

async function space(hash = "") {
  window.history.replaceState(null, "", `/espace${hash}`);
  render(<AccountPage {...exampleAccount()} apiUrl="http://api.test" />);
  await screen.findByText("Camille");
}
const menu = (project: string, action: string) => {
  fireEvent.click(screen.getByRole("button", { name: `Actions pour ${project}` }));
  fireEvent.click(screen.getByRole("button", { name: action }));
};

describe("l'espace client", () => {
  it("renomme, copie et supprime un projet, et le journal le dit", async () => {
    await space();
    await screen.findByRole("link", { name: /Boutique Horizon/ });
    menu("Boutique Horizon", "Renommer");
    fireEvent.change(screen.getByLabelText("Nouveau nom"), { target: { value: "Chez Hadi" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Renommer" }));
    await screen.findByRole("link", { name: /Chez Hadi/ });
    expect(screen.queryByRole("dialog")).toBeNull();

    menu("Chez Hadi", "Faire une copie");
    await screen.findByRole("link", { name: /Chez Hadi \(copie\)/ });

    menu("Suivi des ventes", "Supprimer");
    const ask = screen.getByRole("dialog", { name: "Supprimer « Suivi des ventes » ?" });
    // La réponse prudente a le clavier.
    expect(document.activeElement?.textContent).toBe("Annuler");
    fireEvent.click(within(ask).getByRole("button", { name: "Supprimer le projet" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: /Suivi des ventes/ })).toBeNull());

    act(() => {
      window.location.hash = "#activite";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await screen.findByText("Projet « Suivi des ventes » supprimé");
    screen.getByText("Projet renommé en « Chez Hadi »");
  });

  it("cherche sans tenir compte des accents ni des majuscules", async () => {
    await space();
    await screen.findByRole("link", { name: /Boutique Horizon/ });
    fireEvent.change(screen.getByLabelText("Chercher un projet"), { target: { value: "QUARTÍER" } });
    expect(screen.getAllByRole("link", { name: /écran|Livraison|Boutique/ }).map((a) => a.textContent)).toEqual(["Livraison du quartier"]);
  });

  it("retire l'accès de Claude, et explique comment relier ChatGPT", async () => {
    await space("#connecteurs");
    fireEvent.click(await screen.findByRole("button", { name: "Retirer l'accès de Claude" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Retirer l'accès" }));
    await screen.findByRole("button", { name: "Relier Claude" });
    fireEvent.click(screen.getByRole("button", { name: "Relier ChatGPT" }));
    screen.getByText("http://api.test/mcp");
  });

  it("passe en nuit avec le bouton soleil et lune, et s'en souvient", async () => {
    await space();
    const night = screen.getByRole("switch", { name: "Mode nuit" });
    fireEvent.click(night);
    expect(night.getAttribute("aria-checked")).toBe("true");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("wordmobile.appearance")).toBe("dark");
    fireEvent.click(night);
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("sans connexion, montre le design du navigateur et l'espace d'exemple", async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ design: { ...shopyline(), project: "Mon brouillon" }, link: null }));
    render(<AccountPage auth={new Auth(readAuthConfig({}))} />);
    expect((await screen.findByRole("link", { name: /Mon brouillon/ })).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: /espace d'exemple/ }).getAttribute("href")).toBe("/espace?exemple");
  });

  it("retire une copie à moitié faite", async () => {
    const { fetchImpl } = exampleAccount();
    const seen: string[] = [];
    const broken = vi.fn(async (url: string, init: RequestInit) => {
      seen.push(`${init.method} ${new URL(url).pathname}`);
      if (init.method === "PUT") return new Response("{}", { status: 503 });
      return fetchImpl!(url, init);
    });
    const api = new ApiClient("http://api.test", async () => null, broken as unknown as typeof fetch);
    const [p] = (await api.projects("equipe")).items;
    await expect(copyProject(api, p)).rejects.toThrow();
    expect(seen.at(-1)).toMatch(/^DELETE \/v1\/projects\/copie-/);
    expect((await api.projects("equipe")).items).toHaveLength(3);
  });
});

describe("travailler à plusieurs", () => {
  const TOKEN = `wmi_${"a".repeat(43)}`;
  /** Le compte d'exemple, avec d'autres réponses pour certaines demandes. */
  async function visit(hash: string, answers: Record<string, (body: Record<string, unknown>) => Response> = {}) {
    const account = exampleAccount();
    const sent: string[] = [];
    const fetchImpl = async (url: string, init: RequestInit) => {
      const key = `${init.method} ${new URL(url).pathname}`;
      sent.push(`${key} ${init.body ?? ""}`.trim());
      return answers[key]?.(init.body ? JSON.parse(String(init.body)) : {}) ?? account.fetchImpl!(url, init);
    };
    window.history.replaceState(null, "", `/espace${hash}`);
    const page = render(<AccountPage {...account} example={false} fetchImpl={fetchImpl as unknown as typeof fetch} apiUrl="http://api.test" />);
    await screen.findByText("Camille", { selector: ".space-me-name" });
    return { sent, page };
  }
  const refuse = (status: number, code: string) => () => new Response(JSON.stringify({ error: { code, message: "non" } }), { status });

  it("partage un seul projet : il change d'équipe avant que le lien existe", async () => {
    const { sent } = await visit("");
    await screen.findByRole("link", { name: /Boutique Horizon/ });
    menu("Boutique Horizon", "Partager");
    const ask = screen.getByRole("dialog", { name: "Partager « Boutique Horizon »" });
    within(ask).getByText(/Vos autres projets restent privés/);
    fireEvent.click(within(ask).getByRole("radio", { name: /Peut regarder/ }));
    fireEvent.click(within(ask).getByRole("button", { name: "Créer le lien" }));
    await screen.findByText(/\/espace#invitation=wmi_/);
    const writes = sent.filter((x) => x.startsWith("POST"));
    expect(writes).toEqual(["POST /v1/projects/ecommerce/move {}", 'POST /v1/orgs/equipe-ecommerce/invitations {"role":"viewer"}']);
    fireEvent.click(screen.getByRole("button", { name: "Terminé" }));
    expect(screen.getAllByText("Partagé")).toHaveLength(2);

    // Plus partagé : il revient chez soi.
    menu("Boutique Horizon", "Arrêter de partager");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Arrêter de partager" }));
    await waitFor(() => expect(screen.getAllByText("Partagé")).toHaveLength(1));
    expect(sent).toContain('POST /v1/projects/ecommerce/move {"org_id":"equipe"}');
  });

  it("ne crée pas de lien si le projet n'a pas pu être mis à part", async () => {
    const { sent } = await visit("", { "POST /v1/projects/ecommerce/move": refuse(409, "quota_exceeded") });
    await screen.findByRole("link", { name: /Boutique Horizon/ });
    menu("Boutique Horizon", "Partager");
    fireEvent.click(screen.getByRole("button", { name: "Créer le lien" }));
    await within(screen.getByRole("dialog")).findByRole("alert");
    expect(sent.some((x) => x.includes("/invitations {"))).toBe(false);
  });

  it("change les droits, confirme avant de tout donner, et retire quelqu'un", async () => {
    const { sent } = await visit("#equipe");
    const team = await screen.findByRole("listitem", { name: "Carnet de voyage" });
    fireEvent.change(await within(team).findByLabelText("Droits de Nour"), { target: { value: "viewer" } });
    await screen.findByText("Nour : peut regarder.");
    fireEvent.change(within(team).getByLabelText("Droits de Nour"), { target: { value: "owner" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Annuler" }));
    expect(sent.filter((x) => x.startsWith("PATCH"))).toHaveLength(1);
    fireEvent.click(within(team).getByRole("button", { name: "Retirer Sacha" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(within(team).queryByLabelText("Droits de Sacha")).toBeNull());
    // Seule propriétaire : elle ne peut pas laisser l'équipe sans personne.
    expect(within(team).queryByRole("button", { name: "Quitter l'équipe" })).toBeNull();
  });

  it("montre l'invitation avant de l'accepter, et la garde le temps de se connecter", async () => {
    window.history.replaceState(null, "", invitationLink(TOKEN, false, ""));
    const out = render(<AccountPage auth={new Auth(readAuthConfig({}))} />);
    await screen.findByText("Une invitation vous attend");
    // Le secret ne reste pas dans l'adresse.
    expect(window.location.hash).toBe("");
    out.unmount();

    const look = { org_id: "x", team: "Studio", role: "editor", invited_by: "Nour", projects: ["Café du port"], project_count: 1, already_member: false };
    const { sent, page } = await visit("", {
      "POST /v1/invitations/look": () => new Response(JSON.stringify(look)),
      "POST /v1/invitations/accept": () => new Response(JSON.stringify({ org_id: "x", role: "editor" })),
    });
    await screen.findByText("Nour vous invite");
    expect(sent.some((x) => x.includes("accept"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Rejoindre" }));
    await screen.findByText("« Café du port » est maintenant dans vos projets.");
    expect(sent).toContain(`POST /v1/invitations/accept {"token":"${TOKEN}"}`);
    page.unmount();
    // Répondue : elle ne revient pas.
    await visit("");
    expect(screen.queryByText("Nour vous invite")).toBeNull();
  });

  it("dit clairement qu'un lien a déjà servi", async () => {
    await visit(`#invitation=${TOKEN}`, { "POST /v1/invitations/look": refuse(404, "invalid_invitation") });
    await screen.findByText(/n'est plus valable/);
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(localStorage.getItem("wordmobile.invitation")).toBeNull();
  });
});

describe("ouvrir un projet depuis l'espace", () => {
  async function open(draft: object | null) {
    if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    window.history.replaceState(null, "", "/?projet=ecommerce");
    const { auth, fetchImpl } = exampleAccount();
    render(<App apiUrl="http://api.test" auth={auth} fetchImpl={fetchImpl} />);
  }

  it("l'ouvre tout de suite quand rien n'est commencé ici", async () => {
    await open(null);
    await screen.findByText(/« Boutique Horizon » ouvert/);
    expect(window.location.search).toBe("");
  });

  it("demande avant de remplacer un design gardé seulement ici", async () => {
    await open({ design: { ...shopyline(), project: "Mon brouillon" }, link: null });
    const ask = await screen.findByRole("alertdialog");
    expect(screen.getByLabelText<HTMLInputElement>("Nom du design").value).toBe("Mon brouillon");
    fireEvent.click(within(ask).getByRole("button", { name: "Continuer" }));
    await screen.findByText(/« Boutique Horizon » ouvert/);
  });
});

describe("journal et connecteurs", () => {
  const line = (id: number, action: string, at: string, details = {}): Activity => ({ id, at, actor_id: "u", org_id: "o", action, target_type: "project", target_id: "p", via: "oidc", details });

  it("réunit les lignes répétées et tait les lignes techniques", () => {
    const names = new Map([["p", "Essai $& Café"]]);
    const day = "2026-12-20T10:0";
    const lines = activityLines([line(1, "project_photo.saved", `${day}1:00Z`), line(2, "project_photo.saved", `${day}2:00Z`), line(3, "inconnu.fait", `${day}3:00Z`)], names);
    expect(lines).toEqual([{ id: 2, at: `${day}2:00Z`, text: "Photo ajoutée dans « Essai $& Café »", times: 2 }]);
  });

  it("dit qui a fait quoi, quand on est plusieurs", () => {
    const at = "2026-12-20T10:00:00Z";
    const mine = line(1, "project_photo.saved", at);
    const lines = activityLines([mine, { ...mine, id: 2, actor_id: "n" }], new Map([["p", "Café"]]), new Map([["u", "Camille"], ["n", "Nour"]]));
    expect(lines.map((l) => l.who)).toEqual(["Camille", "Nour"]);
  });

  it("dit le temps passé simplement", () => {
    const now = new Date(2026, 11, 28, 12).getTime();
    const at = (...d: [number, number, number, number]) => new Date(...d).toISOString();
    expect(ago(new Date(now - 5 * 60_000).toISOString(), now)).toBe("il y a 5 min");
    expect(ago(at(2026, 11, 28, 9), now)).toBe("il y a 3 h");
    expect(ago(at(2026, 11, 27, 23), now)).toBe("hier");
    expect(ago(at(2025, 11, 3, 9), now)).toBe("le 3 décembre 2025");
  });

  it("reconnaît les applications d'après leur nom", () => {
    expect(["Claude", "Claude Code (wordmobile)", "ChatGPT", "OpenAI", "Autre"].map(connectorOf)).toEqual(["claude", "claude-code", "chatgpt", "chatgpt", null]);
  });
});
