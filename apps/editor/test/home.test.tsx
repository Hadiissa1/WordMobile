import { existsSync, readdirSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Auth, readAuthConfig } from "../src/auth/session";
import { DRAFT_KEY } from "../src/model/draft";
import { AskElsewhere } from "../src/ui/AskElsewhere";
import { CHAPTERS, stepsOf, VIDEOS } from "../src/model/videos";
import { Explain } from "../src/ui/Explain";
import { HomePage } from "../src/ui/HomePage";
import { StepsPage } from "../src/ui/StepsPage";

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

  it("joue la vidéo choisie dans sa partie, et aucune avant", () => {
    const { container } = open();
    expect(container.querySelector("video")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Récupérer le code/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Publier" }));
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

  it("répond en vidéo sous une question", () => {
    const { container } = open();
    fireEvent.click(screen.getByRole("button", { name: /^Voir comment relier Claude/ }));
    expect(container.querySelector("dialog video")?.getAttribute("src")).toBe("/videos/claude.mp4");
    fireEvent.click(screen.getByRole("button", { name: "Fermer la vidéo" }));
    expect(container.querySelector("dialog")).toBeNull();
  });

  it("chaque vidéo a son fichier, son image et ses étapes, et aucune n'est oubliée", () => {
    for (const { id } of VIDEOS) {
      for (const type of ["mp4", "jpg"]) expect(existsSync(`public/videos/${id}.${type}`), `${id}.${type}`).toBe(true);
      expect(stepsOf(id).length, id).toBeGreaterThan(3);
    }
    const files = readdirSync("public/videos").filter((f) => f.endsWith(".mp4")).map((f) => f.slice(0, -4));
    expect(files.sort()).toEqual(VIDEOS.map((v) => v.id).sort());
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

describe("la page « Pas à pas »", () => {
  const at = (where: string) => window.history.replaceState(null, "", where);

  it("range les vidéos par parties, et joue celle qu'on touche", () => {
    at("/pas-a-pas");
    const { container } = render(<StepsPage />);
    for (const c of CHAPTERS) expect(within(screen.getByRole("region", { name: c.title })).getAllByRole("button")).toHaveLength(c.videos.length);
    expect(container.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Mettre ses propres photos/ }));
    expect(container.querySelector("video")?.getAttribute("src")).toBe("/videos/photos.mp4");
    expect(window.location.search).toBe("?video=photos");
    fireEvent.click(screen.getByRole("button", { name: /^Suivante/ }));
    expect(window.location.search).toBe("?video=idees");
    fireEvent.click(screen.getByRole("button", { name: "Fermer la vidéo" }));
    expect(window.location.search).toBe("");
    at("/");
  });

  it("ouvre la vidéo de l'adresse, et une étape y mène", () => {
    at("/pas-a-pas?video=creer");
    const { container } = render(<StepsPage />);
    const video = container.querySelector("video")!;
    fireEvent.click(screen.getByRole("button", { name: /Touchez « Commencer »/ }));
    expect(video.currentTime).toBe(6.6);
    expect(screen.getByRole("button", { name: /Touchez « Commencer »/ }).getAttribute("aria-current")).toBe("step");
    at("/");
  });

  it("le petit bouton d'une étape ouvre sa vidéo au bon moment", async () => {
    const { container } = render(<Explain id="creer" from={4.6} />);
    fireEvent.click(screen.getByRole("button", { name: "Voir en vidéo : Créer son application" }));
    await screen.findByRole("dialog", { name: "Créer son application" });
    const video = container.querySelector("video")!;
    fireEvent.loadedMetadata(video);
    expect(video.currentTime).toBe(4.6);
  });
});
