import { useSyncExternalStore } from "react";

/** Assez de place pour montrer tout le studio (voir la règle « 640px » d'editor.css). */
const query = () => (typeof matchMedia === "undefined" ? null : matchMedia("(min-width: 641px)"));

export function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const q = query();
      q?.addEventListener("change", changed);
      return () => q?.removeEventListener("change", changed);
    },
    () => query()?.matches ?? false,
  );
}
