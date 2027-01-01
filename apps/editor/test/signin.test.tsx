import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Auth, type Provider } from "../src/auth/session";
import { SignIn } from "../src/ui/SignIn";

function show({ open = ["google", "github"] as Provider[], emailCode = false } = {}) {
  const auth = new Auth({ supabaseUrl: "https://x.supabase.co", supabaseKey: "k", providers: ["github"], emailCode });
  vi.spyOn(auth, "openProviders").mockResolvedValue(open);
  const provider = vi.spyOn(auth, "signInWithProvider").mockResolvedValue();
  const email = vi.spyOn(auth, "signInWithEmail").mockResolvedValue();
  const confirm = vi.spyOn(auth, "confirmEmailCode").mockResolvedValue();
  const view = render(<SignIn auth={auth} returnTo="https://app.test/espace" />);
  return { provider, email, confirm, view };
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("se connecter", () => {
  afterEach(() => localStorage.removeItem("wordmobile.signin"));

  it("montre les fournisseurs activés, et rappelle le dernier utilisé", async () => {
    const { provider, view } = show();
    fireEvent.click(await screen.findByRole("button", { name: "Continuer avec Google" }));
    await waitFor(() => expect(provider).toHaveBeenCalledWith("google", "https://app.test/espace"));
    expect(screen.queryByRole("button", { name: "Continuer avec Apple" })).toBeNull();
    view.unmount();
    show();
    await screen.findByRole("button", { name: "Continuer avec Google" });
    expect(screen.getByText("Utilisé la dernière fois").closest("li")?.textContent).toContain("Google");
  });

  it("envoie un lien, puis laisse changer d'adresse", async () => {
    const { email } = show();
    type("Adresse e-mail", " lina@exemple.fr ");
    press("Recevoir un lien de connexion");
    expect((await screen.findByRole("status")).textContent).toContain("lina@exemple.fr");
    expect(email).toHaveBeenCalledWith("lina@exemple.fr", "https://app.test/espace");
    expect(screen.queryByLabelText("Code reçu par e-mail")).toBeNull();
    press("Changer d'adresse ou de façon de se connecter");
    expect(screen.getByLabelText("Adresse e-mail")).toBeTruthy();
  });

  it("connecte avec le code de l'e-mail, et dit quand il est faux", async () => {
    const { confirm } = show({ emailCode: true });
    type("Adresse e-mail", "lina@exemple.fr");
    press("Recevoir un code");
    await screen.findByLabelText("Code reçu par e-mail");
    confirm.mockRejectedValueOnce(new Error("ce code est faux"));
    type("Code reçu par e-mail", "123456");
    press("Me connecter");
    expect((await screen.findByRole("alert")).textContent).toContain("ce code est faux");
    press("Me connecter");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(confirm).toHaveBeenLastCalledWith("lina@exemple.fr", "123456");
  });
});
