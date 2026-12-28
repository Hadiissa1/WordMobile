/**
 * Le mode clair ou nuit de WordMobile lui-même. Il ne change rien aux écrans
 * dessinés, qui ont leur propre aperçu sombre. Le choix reste dans ce navigateur.
 */
import { useSyncExternalStore } from "react";

export type Appearance = "light" | "dark";
const KEY = "wordmobile.appearance";
const listeners = new Set<() => void>();

function saved(): Appearance {
  try {
    return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

const shown = (): Appearance => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function show(appearance: Appearance): void {
  document.documentElement.dataset.theme = appearance;
  listeners.forEach((f) => f());
}

/** À l'ouverture : le mode gardé, et celui qu'un autre onglet choisit ensuite. */
export function showAppearance(): void {
  show(saved());
  window.addEventListener("storage", (e) => {
    if (e.key === KEY || e.key === null) show(saved());
  });
}

export function setAppearance(appearance: Appearance): void {
  try {
    localStorage.setItem(KEY, appearance);
  } catch {
    // Stockage refusé : le choix ne dure que cette visite.
  }
  show(appearance);
}

export function useAppearance(): Appearance {
  return useSyncExternalStore((f) => {
    listeners.add(f);
    return () => listeners.delete(f);
  }, shown);
}
