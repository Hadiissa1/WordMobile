/** Corrections en un clic (étape 12). Chacune rend un design neuf : l'éditeur peut l'annuler. */
import { resolveSize } from "../model/tokens";
import { findById, updateElement, updateStyle } from "../model/tree";
import type { Design } from "../model/types";
import { shortSides, TOUCH, type Fix } from "./rules";

export function applyFix(design: Design, screen: number, fix: Fix): Design {
  const { tokens } = design;
  if (fix.do === "dark") return { ...design, tokens: { ...tokens, dark: { color: { ...fix.colors, ...tokens.dark?.color } } } };
  if (fix.do === "color") {
    if (fix.theme === "dark" && tokens.dark) return { ...design, tokens: { ...tokens, dark: { color: { ...tokens.dark.color, [fix.token]: fix.to } } } };
    // Le mode sombre reprend la valeur claire quand il n'a pas la sienne : il garde celle d'avant.
    const dark = tokens.dark && !Object.hasOwn(tokens.dark.color, fix.token) ? { dark: { color: { ...tokens.dark.color, [fix.token]: tokens.color[fix.token] } } } : {};
    return { ...design, tokens: { ...tokens, color: { ...tokens.color, [fix.token]: fix.to }, ...dark } };
  }
  const { root } = design.screens[screen];
  const el = findById(root, fix.id);
  if (!el) return design;
  let next = root;
  if (fix.do === "scroll") next = updateElement(root, fix.id, { scroll: true });
  else if (fix.do === "fill") next = updateStyle(root, fix.id, { width: "fill" });
  else if (el.type === "icon") next = updateStyle(root, fix.id, { padding: Math.ceil((TOUCH - (resolveSize(tokens, el.size) ?? 24)) / 2), width: undefined, height: undefined });
  else next = updateStyle(root, fix.id, Object.fromEntries(shortSides(el, tokens).map((side) => [side, TOUCH])));
  return { ...design, screens: design.screens.map((s, i) => (i === screen ? { ...s, root: next } : s)) };
}

/** Ce que fera le bouton, en quelques mots. */
export function fixLabel(fix: Fix): string {
  switch (fix.do) {
    case "color":
      return `Régler ${fix.token}${fix.theme === "dark" ? " (sombre)" : ""}`;
    case "dark":
      return "Créer les couleurs sombres";
    case "touch":
      return `Agrandir à ${TOUCH}`;
    case "scroll":
      return "Faire défiler ce conteneur";
    case "fill":
      return "Suivre la largeur de l'écran";
  }
}
