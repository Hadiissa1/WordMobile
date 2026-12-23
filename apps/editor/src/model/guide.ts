/**
 * Le scénario guidé de la maquette (« Mission 01 / Lancer une boutique »),
 * joué dans le vrai studio sur le modèle e-commerce.
 */
import { ecommerce } from "./templates/commerce";
import { findById, updateStyle } from "./tree";
import type { Design } from "./types";

export const GUIDE_SCREEN = "product";
export const GUIDE_BUTTON = "ajouter-au-panier";
const GUIDE_CART = "cart";

export const GUIDE_STEPS: { title: string; detail: string }[] = [
  { title: "Choisir le langage", detail: "Une app React Native, en TypeScript." },
  { title: "Ouvrir le modèle E-commerce", detail: "La fiche du Sac Horizon." },
  { title: "Sélectionner le bouton", detail: "Cliquez sur « Ajouter au panier » dans le téléphone." },
  { title: "Appliquer un style", detail: "Changez le fond ou l'arrondi du bouton, onglet Style." },
  { title: "Tester le panier", detail: "Ouvrez l'aperçu, puis touchez « Ajouter au panier »." },
  { title: "Exporter le brief", detail: "Ouvrez Exporter : tout est prêt pour Claude Code." },
];

const PRODUCT = {
  "Sac en toile": "Sac Horizon",
  "sac en toile": "sac Horizon",
  "Toile de coton épaisse": "Toile recyclée",
  "39,90": "89,00",
  "79,70": "128,80",
};

export function guideDesign(): Design {
  // Le produit de la maquette : le sac Horizon à 89 €, et les totaux qui vont avec.
  const shop = Object.entries(PRODUCT).reduce((text, [from, to]) => text.replaceAll(from, to), JSON.stringify(ecommerce.make("iphone-15")));
  return { ...(JSON.parse(shop) as Design), project: "Boutique de Lina", target: "react-native" };
}

const button = (d: Design) => {
  const s = d.screens.find((x) => x.id === GUIDE_SCREEN);
  return s ? findById(s.root, GUIDE_BUTTON) : null;
};

export interface GuideFacts {
  design: Design;
  selected: string | null;
  /** Écran affiché dans l'aperçu, s'il est ouvert. */
  previewed: string | null;
  exporting: boolean;
}

/** L'étape atteinte : avance d'autant d'étapes que les faits le permettent, sans jamais reculer. */
export function guideStep(step: number, start: Design, f: GuideFacts): number {
  const styled = JSON.stringify(button(f.design)?.style) !== JSON.stringify(button(start)?.style);
  const done = [true, true, f.selected === GUIDE_BUTTON || styled, styled, f.previewed === GUIDE_CART, f.exporting];
  let at = step;
  while (at < done.length && done[at]) at++;
  return at;
}

/** Le style proposé par la maquette : violet, coins ronds, sur ce bouton seulement. */
export function styleForGuide(design: Design): Design {
  return {
    ...design,
    screens: design.screens.map((s) => (s.id === GUIDE_SCREEN ? { ...s, root: updateStyle(s.root, GUIDE_BUTTON, { bg: "#6245E7", color: "#FFFFFF", radius: 28 }) } : s)),
  };
}
