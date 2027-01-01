import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Auth, OAuthGrant, OAuthRequest, SessionInfo } from "../src/auth/session";
import { ConnectedApps, ConsentPage } from "../src/ui/ConsentPage";

/** Fausse connexion Supabase : juste ce que la page utilise. */
class FakeAuth {
  supabaseEnabled = true;
  config = { providers: ["github"], emailCode: false, supabaseUrl: "https://x.supabase.co", supabaseKey: "k" };
  session: SessionInfo | null;
  listeners = new Set<(s: SessionInfo | null) => void>();
  request: OAuthRequest = {
    kind: "consent",
    id: "auth-123",
    clientName: "Claude Code",
    clientUri: "https://claude.ai",
    redirectUri: "http://localhost:53682/callback",
    scopes: ["openid", "email"],
    email: "hadi@example.com",
  };
  grants: OAuthGrant[] = [{ clientId: "c1", name: "Claude Code", scopes: ["openid"], grantedAt: "2026-12-13T02:00:00Z" }];
  oauthRequest = vi.fn(async (_id: string) => this.request);
  oauthDecide = vi.fn(async (_id: string, approve: boolean) => (approve ? "http://localhost:53682/callback?code=abc" : "http://localhost:53682/callback?error=access_denied"));
  signInWithEmail = vi.fn(async (_email: string, _returnTo?: string) => undefined);
  signInWithProvider = vi.fn(async () => undefined);
  returnError = null;
  openProviders = async () => this.config.providers;
  oauthGrants = vi.fn(async () => this.grants);
  oauthRevoke = vi.fn(async (id: string) => {
    this.grants = this.grants.filter((g) => g.clientId !== id);
  });

  constructor(signedIn: boolean) {
    this.session = signedIn ? { kind: "supabase", label: "hadi@example.com" } : null;
  }
  subscribe(f: (s: SessionInfo | null) => void) {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }
  async restore() {
    return this.session;
  }
  signIn() {
    this.session = { kind: "supabase", label: "hadi@example.com" };
    this.listeners.forEach((f) => f(this.session));
  }
}

function page(fake: FakeAuth, search = "?authorization_id=auth-123") {
  const navigate = vi.fn();
  render(<ConsentPage auth={fake as unknown as Auth} search={search} href={`https://app.test/oauth/consent${search}`} navigate={navigate} />);
  return navigate;
}

describe("page de consentement OAuth", () => {
  it("montre qui demande l'accès, ce qu'il pourra faire, et renvoie vers l'application", async () => {
    const fake = new FakeAuth(true);
    const navigate = page(fake);
    await screen.findByText("Claude Code");
    expect(screen.getByText("hadi@example.com")).toBeTruthy();
    expect(screen.getByText("Lire les écrans et les tokens de vos designs")).toBeTruthy();
    expect(screen.getByText("Supprimer un projet ou un écran, inviter ou partager")).toBeTruthy();
    expect(screen.getByText(/ajouter ou modifier des écrans/)).toBeTruthy();
    expect(screen.getByText("localhost:53682")).toBeTruthy();
    expect(screen.getByText(/C'est votre propre ordinateur/)).toBeTruthy();
    expect(fake.oauthRequest).toHaveBeenCalledWith("auth-123");

    fireEvent.click(screen.getByRole("button", { name: "Autoriser" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("http://localhost:53682/callback?code=abc"));
    expect(fake.oauthDecide).toHaveBeenCalledWith("auth-123", true);
    expect(screen.getByText(/retournez dans l'application/)).toBeTruthy();
  });

  it("refuser renvoie aussi vers l'application, avec un refus", async () => {
    const fake = new FakeAuth(true);
    const navigate = page(fake);
    fireEvent.click(await screen.findByRole("button", { name: "Refuser" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("http://localhost:53682/callback?error=access_denied"));
    expect(fake.oauthDecide).toHaveBeenCalledWith("auth-123", false);
  });

  it("met en garde quand le retour n'est pas l'ordinateur de la personne", async () => {
    const fake = new FakeAuth(true);
    fake.request = { ...(fake.request as Extract<OAuthRequest, { kind: "consent" }>), redirectUri: "https://evil.example/cb" };
    page(fake);
    await screen.findByText("evil.example");
    expect(screen.getByText(/Vérifiez que vous reconnaissez cette adresse/)).toBeTruthy();
  });

  it("demande de se connecter d'abord, et revient sur la même demande", async () => {
    const fake = new FakeAuth(false);
    page(fake);
    await screen.findByText("Connectez-vous pour continuer");
    expect(fake.oauthRequest).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Adresse e-mail"), { target: { value: " hadi@example.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir un lien de connexion" }));
    await waitFor(() => expect(fake.signInWithEmail).toHaveBeenCalledWith("hadi@example.com", "https://app.test/oauth/consent?authorization_id=auth-123"));
    // Une fois connecté, la demande s'affiche.
    fake.signIn();
    await screen.findByText("Claude Code");
  });

  it("une demande déjà acceptée renvoie directement", async () => {
    const fake = new FakeAuth(true);
    fake.request = { kind: "redirect", url: "http://localhost:53682/callback?code=again" };
    const navigate = page(fake);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("http://localhost:53682/callback?code=again"));
  });

  it("refuse un lien incomplet ou sans Supabase", async () => {
    const fake = new FakeAuth(true);
    page(fake, "?authorization_id=<script>");
    await screen.findByText(/Lien incomplet/);
    expect(fake.oauthRequest).not.toHaveBeenCalled();
  });

  it("refuse sans Supabase", async () => {
    const fake = new FakeAuth(true);
    fake.supabaseEnabled = false;
    page(fake);
    await screen.findByText(/demande Supabase Auth/);
  });

  it("dit quand la demande a expiré", async () => {
    const fake = new FakeAuth(true);
    fake.oauthRequest.mockRejectedValueOnce(new Error("not found"));
    page(fake);
    await screen.findByText(/Demande introuvable ou expirée/);
  });
});

describe("applications connectées", () => {
  it("liste les applications et retire un accès", async () => {
    const fake = new FakeAuth(true);
    render(<ConnectedApps auth={fake as unknown as Auth} />);
    await screen.findByText("Claude Code");
    fireEvent.click(screen.getByRole("button", { name: "Retirer l'accès de Claude Code" }));
    await screen.findByText(/Aucune\. Claude, ChatGPT ou Claude Code apparaîtront ici/);
    expect(fake.oauthRevoke).toHaveBeenCalledWith("c1");
  });
});
