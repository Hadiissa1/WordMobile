/**
 * Les écarts en phrases (étape 7) : pour la personne dans l'éditeur, et pour
 * Claude Code dans la demande de correction à copier.
 */
import { findById } from "../model/tree";
import { resolveColor, type Theme } from "../model/tokens";
import type { Element, Screen, Tokens } from "../model/types";
import type { Box, Comparison, ElementResult, Finding } from "./diff";

export interface Context {
  screen: Screen;
  tokens: Tokens;
  theme: Theme;
  boxes: Box[];
}

export interface Line {
  /** Identifiant du résultat (`top`, ou `top#3` pour une partie de barre). */
  key: string;
  /** Élément du design à sélectionner. */
  elementId: string;
  /** Partie de la barre : titre, nom d'icône, onglet. */
  part?: string;
  texts: string[];
}

const pt = (n: number) => `${Math.abs(n)} pt`;

/** Couleur demandée par le design : le token s'il y en a un, avec sa valeur. */
function wanted(el: Element | null, box: Box | undefined, f: Extract<Finding, { kind: "background" | "ink" }>, c: Context): string {
  let ref: string | undefined = f.kind === "background" ? el?.style?.bg : el?.style?.color;
  if (!ref && !box?.part && f.kind === "ink" && el?.type === "text") ref = "color.text";
  const value = resolveColor(c.tokens, ref, c.theme)?.toUpperCase();
  if (!ref || !value) return f.expected;
  return ref.startsWith("#") ? value : `${ref} (${value})`;
}

function phrase(f: Finding, el: Element | null, box: Box | undefined, c: Context): string {
  switch (f.kind) {
    case "missing":
      return "introuvable à l'endroit prévu, ou très différent";
    case "moved": {
      const parts = [f.dx ? `${pt(f.dx)} ${f.dx > 0 ? "trop à droite" : "trop à gauche"}` : "", f.dy ? `${pt(f.dy)} ${f.dy > 0 ? "trop bas" : "trop haut"}` : ""];
      return parts.filter(Boolean).join(" et ");
    }
    case "resized": {
      const parts = [f.dw ? `${pt(f.dw)} de ${f.dw > 0 ? "plus" : "moins"} en largeur` : "", f.dh ? `${pt(f.dh)} de ${f.dh > 0 ? "plus" : "moins"} en hauteur` : ""];
      return `taille différente : ${parts.filter(Boolean).join(" et ")}`;
    }
    case "background":
      return `fond ${f.seen} au lieu de ${wanted(el, box, f, c)}`;
    case "ink":
      return `couleur du ${el?.type === "icon" ? "dessin" : "texte ou de l'icône"} proche de ${f.seen} au lieu de ${wanted(el, box, f, c)}`;
    case "content":
      return "texte, taille ou police différents";
  }
}

export function describe(r: ElementResult, c: Context): Line {
  const box = c.boxes.find((b) => b.id === r.id);
  const elementId = box?.part !== undefined ? box.parent! : r.id;
  const el = findById(c.screen.root, elementId);
  return { key: r.id, elementId, part: box?.part, texts: r.findings.map((f) => phrase(f, el, box, c)) };
}

export function summary(c: Comparison): string {
  const n = c.differences.length;
  if (n === 0) return `Aucun écart relevé sur ${c.compared} éléments comparés.`;
  return `${n} élément${n > 1 ? "s" : ""} à vérifier sur ${c.compared} comparés.`;
}

/** Demande à coller dans Claude Code, avec les écarts gardés par la personne. */
export function correctionRequest(lines: Line[], c: Context, project?: { id: string; name: string }): string {
  const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
  const where = project ? `projet WordMobile « ${oneLine(project.name)} », project_id ${project.id}` : "design WordMobile";
  return [
    `L'écran « ${oneLine(c.screen.name)} » (screen_id ${c.screen.id}, ${where}) ne correspond pas encore au design, thème ${c.theme === "dark" ? "sombre" : "clair"}. Écarts relevés sur la capture :`,
    "",
    ...lines.map((l) => `- \`${l.elementId}\`${l.part ? `, partie « ${oneLine(l.part)} »` : ""} : ${l.texts.join(" ; ")}`),
    "",
    `Relis l'écran avec get_screen, corrige ces points dans le code (1 pt = 1 point du design) sans changer le reste, puis envoie une nouvelle capture avec push_implementation_screenshot. Les mesures viennent d'images : vérifie dans le code avant de corriger, et dis-moi si un écart est voulu.`,
  ].join("\n");
}
