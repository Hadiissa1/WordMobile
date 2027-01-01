import { existsSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { DRAFT_KEY } from "../src/model/draft";
import { AskElsewhere } from "../src/ui/AskElsewhere";
import { HomePage, VIDEOS } from "../src/ui/HomePage";

const open = () => render(<HomePage auth={new Auth(readAuthConfig({}))} />);

describe("page d'accueil", () => {
  it("mène au choix du langage, et propose de se connecter", () => {
    open();
    expect(screen.getAllByRole("link", { name: "Créer mon application" })[0].getAttribute("href")).toBe("/langage");
    fireEvent.click(screen.getByRole("button", { name: "Se connecter" }));
    expect(screen.getByRole("dialog", { name: "Projets en ligne" })).toBeTruthy();
  });

  it("propose de reprendre le design gardé dans le navigateur", () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ design: { project: "Chez Hadi" } }));
    open();
    expect(screen.getAllByRole("link", { name: "Reprendre « Chez Hadi »" })[0].getAttribute("href")).toBe("/");
  });

  it("joue la vidéo du sujet choisi, et aucune avant", () => {
    const { container } = open();
    expect(container.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Récupérer le code/ }));
    expect(container.querySelector("video")?.getAttribute("src")).toBe("/videos/code.mp4");
  });

  it("montre comment travailler avec Claude, là où l'on écrit sa demande", () => {
    const { container } = render(<AskElsewhere address="https://exemple.fr/mcp" request={null} />);
    expect(container.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Voir comment faire/ }));
    expect(container.querySelector("video")?.getAttribute("src")).toBe("/videos/claude.mp4");
    fireEvent.click(screen.getByRole("button", { name: "Fermer la vidéo" }));
    expect(container.querySelector("video")).toBeNull();
  });

  it("chaque sujet a sa vidéo et son image", () => {
    for (const { id } of VIDEOS) for (const type of ["mp4", "jpg"]) expect(existsSync(`public/videos/${id}.${type}`), `${id}.${type}`).toBe(true);
  });

  it("joue l'exemple de la première visite, sans rien créer", () => {
    open();
    const visit = within(screen.getByRole("region", { name: "Première visite ?" }));
    const press = (name: RegExp) => fireEvent.click(visit.getByRole("button", { name }));
    press(/^Ouvrir le modèle/);
    expect(visit.getByText("Sac Horizon")).toBeTruthy();
    press(/^Sélectionner le bouton →/);
    press(/^Ajouter au panier/);
    expect(visit.getByRole("button", { name: "Ajouter au panier" }).className).toContain("styled");
    press(/^Tester le panier →/);
    press(/^Valider la commande/);
    expect(visit.getByText("Commande confirmée")).toBeTruthy();
    press(/^Voir le brief/);
    expect(visit.getByText("Sac Horizon → Mon panier → Commande confirmée")).toBeTruthy();
    press(/^Ouvrir E-commerce/);
    expect(visit.getByText("Étape 2 sur 6")).toBeTruthy();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });
});
