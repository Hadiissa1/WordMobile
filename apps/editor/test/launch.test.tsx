import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CODE_TARGETS, generateProject, type CodeTarget } from "../src/codegen";
import { launchSteps, serverAddress } from "../src/model/launch";
import { DATABASES, HOSTINGS, type Services } from "../src/model/services";
import { TEMPLATES } from "../src/model/templates";
import type { Design } from "../src/model/types";
import { LaunchPage } from "../src/ui/LaunchPage";
import type { CodeState } from "../src/ui/useCode";

const shop = (services?: Services): Design => ({ ...TEMPLATES.find((t) => t.id === "ecommerce")!.make(), ...(services ? { services } : {}) });
const steps = (services: Services, target: CodeTarget = "react-native", address = "") => launchSteps({ services, target, address, files: generateProject(shop(services), target).files });

describe("les étapes de la mise en ligne", () => {
  it("existent pour chaque base, chaque hébergement et chaque techno, avec des liens sûrs", () => {
    for (const { id: target } of CODE_TARGETS)
      for (const { id: database } of DATABASES)
        for (const { id: hosting } of HOSTINGS) {
          const all = steps({ database, hosting }, target);
          expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
          expect(all.map((s) => s.id).slice(0, 2)).toEqual(["code", "database"]);
          for (const s of all) {
            expect(s.todo.length, s.id).toBeGreaterThan(0);
            for (const l of s.links ?? []) expect(l.url).toMatch(/^https:\/\//);
            for (const c of s.copies ?? []) expect(c.text.trim()).not.toBe("");
          }
        }
  });

  it("donnent les tables et les articles du design à coller, sauf avec Docker qui les crée", () => {
    const sql = steps({ database: "supabase", hosting: "render" }).find((s) => s.id === "tables")!.copies![0].text;
    expect(sql).toContain("create table if not exists orders");
    expect(sql).toContain("Sac en toile");
    expect(steps({ database: "postgresql", hosting: "docker" }).some((s) => s.id === "tables")).toBe(false);
  });

  it("choisissent la bonne adresse de base, et le certificat quand il le faut", () => {
    const server = (services: Services) => steps(services).find((s) => s.id === "server")!;
    expect(server({ database: "supabase", hosting: "render" }).todo.join()).toContain("Session pooler");
    const vercel = server({ database: "supabase", hosting: "vercel" });
    expect(vercel.todo.join()).toContain("Transaction pooler");
    expect(vercel.copies![0].text).toMatch(/^-----BEGIN CERTIFICATE-----/);
    const yaml = generateProject(shop({ database: "supabase", hosting: "render" }), "react-native").files.find((f) => f.path === "render.yaml")!.content;
    expect(yaml).toContain("        value: |\n          -----BEGIN CERTIFICATE-----");
    expect(yaml).toMatch(/key: DATABASE_URL\n\s+sync: false/);
  });

  it("n'acceptent qu'une adresse https, sans mot de passe", () => {
    expect(serverAddress(" https://api.exemple.com/health ")).toBe("https://api.exemple.com");
    expect(serverAddress("api.exemple.com")).toBe("https://api.exemple.com");
    for (const bad of ["", "http://api.exemple.com", "https://moi:secret@api.exemple.com", "javascript:alert(1)", "postgresql://a:b@c.d/e", "bonjour"]) expect(serverAddress(bad), bad).toBeNull();
  });
});

function Page({ services }: { services?: Services }) {
  const [design, setDesign] = useState(() => shop(services));
  const code = { project: generateProject(design, "react-native"), current: true } as unknown as CodeState;
  return <LaunchPage github={null} design={design} code={code} onServices={(next) => setDesign(shop(next))} onClose={() => {}} />;
}

describe("la page Mettre en ligne", () => {
  beforeEach(() => localStorage.clear());

  it("choisit la base, avance d'une étape à la fois et retient où on en est", async () => {
    const write = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText: write } }));
    const { unmount } = render(<Page />);
    const page = screen;
    fireEvent.click(page.getByRole("button", { name: "Choisir Supabase et Render" }));
    const step = (name: RegExp) => page.getByRole("button", { name });
    expect((await page.findByRole("button", { name: /Envoyer le code sur GitHub/ })).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(step(/^C'est fait$/));
    expect(step(/Créer la base Supabase/).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(step(/^C'est fait$/));
    fireEvent.click(step(/^Copier les tables$/));
    expect(await page.findByRole("button", { name: "Copié ✓" })).toBeTruthy();
    expect(write).toHaveBeenCalledWith(expect.stringContaining("create table"));

    fireEvent.click(step(/Vérifier le serveur/));
    const field = page.getByLabelText(/Adresse du serveur/);
    fireEvent.change(field, { target: { value: "https://moi:secret@base.exemple.com" } });
    expect(localStorage.getItem(`wordmobile.launch.${shop().project}`)).not.toContain("secret");
    fireEvent.change(field, { target: { value: "https://api.exemple.com/" } });
    expect(page.getByRole("link", { name: /Page de contrôle/ }).getAttribute("href")).toBe("https://api.exemple.com/health");

    unmount();
    render(<Page services={{ database: "supabase", hosting: "render" }} />);
    expect(screen.getByText("2 étapes faites sur 6")).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
