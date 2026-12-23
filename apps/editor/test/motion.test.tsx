import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { blankDesign } from "../src/model/blank";
import { DEFAULT_MOTION, motionFields, upgradeDesign, withDefaultMotion } from "../src/model/motion";
import { PRESETS, applyPreset } from "../src/model/presets";
import { initialState } from "../src/model/store";
import type { Design } from "../src/model/types";
import { ScreenView } from "../src/render/Renderer";
import { Auth, readAuthConfig } from "../src/auth/session";
import { App } from "../src/ui/App";
import { loadValidator, validateDesign } from "../src/validator";
import { shopyline, startBlank } from "./helpers";

beforeAll(async () => {
  await loadValidator();
});

describe("animations : modèle", () => {
  it("un design neuf est en 0.2, avec les rythmes par défaut, et valide", () => {
    const d = blankDesign();
    expect(d.version).toBe("0.2");
    expect(d.tokens.motion).toEqual(DEFAULT_MOTION);
    expect(validateDesign(d).ok).toBe(true);
  });

  it("un design 0.1 ouvert passe en 0.2, sans rien changer d'autre", () => {
    const old = { ...blankDesign(), version: "0.1" } as unknown as Design;
    delete (old.tokens as { motion?: unknown }).motion;
    const state = initialState(old);
    expect(state.design.version).toBe("0.2");
    expect(state.design.tokens).toEqual(old.tokens);
    expect(validateDesign(state.design).ok).toBe(true);
    const current = blankDesign();
    expect(upgradeDesign(current)).toBe(current);
  });

  it("règles des champs : toucher sur ce qu'on touche, cascade sur les conteneurs", () => {
    expect(motionFields("text")).toEqual(["enter"]);
    expect(motionFields("button")).toEqual(["enter", "press"]);
    expect(motionFields("list")).toEqual(["enter", "stagger", "loop"]);
    expect(motionFields("card")).toEqual(["enter", "press", "stagger", "loop"]);
  });

  it("ajouter les rythmes par défaut garde ceux qui existent ; un préréglage n'y touche pas", () => {
    const t = { ...blankDesign().tokens, motion: { normal: { duration: 300, easing: "linear" as const } } };
    const withDefaults = withDefaultMotion(t);
    expect(withDefaults.motion!.normal).toEqual({ duration: 300, easing: "linear" });
    expect(withDefaults.motion!.fast).toEqual(DEFAULT_MOTION.fast);
    expect(applyPreset(t, PRESETS[1]).motion).toEqual(t.motion);
  });
});

describe("animations : aperçu", () => {
  const d = shopyline();

  it("joue apparition, cascade et toucher avec les tokens du design", () => {
    const { container } = render(<ScreenView root={d.screens[0].root} tokens={d.tokens} theme="light" animate />);
    const p1 = container.querySelector<HTMLElement>('[data-wm-id="product-1"]')!;
    const p2 = container.querySelector<HTMLElement>('[data-wm-id="product-2"]')!;
    expect(p2.classList.contains("wm-enter-fadeUp")).toBe(true);
    expect(p2.classList.contains("wm-press")).toBe(true);
    expect(p1.style.getPropertyValue("--wm-enter-delay")).toBe("0ms");
    expect(p2.style.getPropertyValue("--wm-enter-delay")).toBe("80ms"); // cascade de 80 ms
    expect(p2.style.getPropertyValue("--wm-enter-dur")).toBe("250ms");
    expect(p2.style.getPropertyValue("--wm-press-dur")).toBe("150ms");
    const promo = container.querySelector<HTMLElement>('[data-wm-id="promo"]')!;
    expect(promo.classList.contains("wm-enter-scaleIn")).toBe(true);
    expect(promo.style.getPropertyValue("--wm-enter-ease")).toBe("ease-in-out");
  });

  it("le ressort devient une courbe avec dépassement ; sans animate, rien ne bouge", () => {
    const { container, unmount } = render(<ScreenView root={d.screens[1].root} tokens={d.tokens} theme="light" animate />);
    const submit = container.querySelector<HTMLElement>('[data-wm-id="submit"]')!;
    expect(submit.style.getPropertyValue("--wm-enter-delay")).toBe("200ms");
    expect(submit.style.getPropertyValue("--wm-press-ease")).toContain("cubic-bezier");
    unmount();
    const still = render(<ScreenView root={d.screens[1].root} tokens={d.tokens} theme="light" />);
    expect(still.container.querySelector(".wm-enter, .wm-press")).toBeNull();
  });
});

describe("animations : éditeur", () => {
  it("anime un bouton depuis le panneau, reste valide, et s'annule", async () => {
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    startBlank();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Bouton principal/ }));
    fireEvent.click(screen.getByRole("tab", { name: "Animation" }));
    const button = () => document.querySelector<HTMLElement>('.phone [data-wm-id="button"]')!;

    fireEvent.change(screen.getByLabelText("Apparition"), { target: { value: "fadeUp" } });
    expect(button().classList.contains("wm-enter-fadeUp")).toBe(true);
    expect((screen.getByLabelText("Rythme de l'apparition") as HTMLSelectElement).value).toBe("motion.normal");
    fireEvent.change(screen.getByLabelText("Délai avant l'apparition (ms)"), { target: { value: "120" } });
    expect(button().style.getPropertyValue("--wm-enter-delay")).toBe("120ms");

    fireEvent.click(screen.getByLabelText("Rétrécit un peu au toucher"));
    expect(button().classList.contains("wm-press")).toBe(true);
    expect(await screen.findByText(/Design valide/)).toBeTruthy();
    // Un bouton n'a pas de cascade (réservée aux conteneurs).
    expect(screen.queryByLabelText("Enfants en cascade : écart (ms)")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Annuler/ }));
    expect(button().classList.contains("wm-press")).toBe(false);
    fireEvent.change(screen.getByLabelText("Apparition"), { target: { value: "" } });
    expect(button().classList.contains("wm-enter")).toBe(false);

    // Rejouer remonte l'écran sans perdre la sélection.
    fireEvent.click(screen.getByRole("button", { name: /Rejouer les animations/ }));
    expect(button()).not.toBeNull();
  });

  it("modifie un rythme dans l'onglet Thème et refuse de retirer un rythme utilisé", async () => {
    render(<App apiUrl="http://api.test" auth={new Auth(readAuthConfig({}))} />);
    startBlank();
    await screen.findByText(/Design valide/);
    fireEvent.click(screen.getByRole("button", { name: /^Bouton principal/ }));
    fireEvent.click(screen.getByRole("tab", { name: "Animation" }));
    fireEvent.change(screen.getByLabelText("Apparition"), { target: { value: "fade" } });
    fireEvent.click(screen.getByRole("tab", { name: "Thème" }));
    fireEvent.change(screen.getByLabelText("motion.normal : durée"), { target: { value: "300" } });
    fireEvent.change(screen.getByLabelText("motion.normal : courbe"), { target: { value: "spring" } });
    const row = screen.getByText("motion.normal").closest("tr")!;
    expect((row.querySelector("button") as HTMLButtonElement).disabled).toBe(true);
    const fastRow = screen.getByText("motion.fast").closest("tr")!;
    fireEvent.click(fastRow.querySelector("button")!);
    expect(screen.queryByText("motion.fast")).toBeNull();
    expect(await screen.findByText(/Design valide/)).toBeTruthy();
    const button = document.querySelector<HTMLElement>('.phone [data-wm-id="button"]')!;
    expect(button.style.getPropertyValue("--wm-enter-dur")).toBe("300ms");
  });
});
