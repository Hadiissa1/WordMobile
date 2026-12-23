/**
 * Le scénario d'utilisation : une histoire, étape par étape, tirée des liens
 * du design. Rien n'est enregistré : il suit toujours le design.
 *
 * - `essential` : le chemin court d'une personne qui va au bout (se connecter,
 *   chercher, choisir, payer…), avec les écrans que le design a ;
 * - `full` : la visite qui passe par tous les écrans atteignables.
 */
import { screenLinks, type Link, type Transition } from "./links";
import { screenKind } from "./pages";
import { walk } from "./tree";
import type { Design, Screen } from "./types";

export type ScenarioKind = "essential" | "full";

export interface ScenarioStep {
  /** Écrans empilés avant le toucher ; le dernier est affiché. */
  stack: { screenId: string; transition: Transition }[];
  link: Link;
  /** Écran affiché après le toucher. */
  to: string;
  text: string;
}

type Stack = ScenarioStep["stack"];

/** Désigne ce qu'un lien fait toucher, pour l'éclairer dans l'aperçu. */
export function spotOf(l: Link): string {
  if (l.tab !== undefined) return `${l.el.id}#tab${l.tab}`;
  if (l.icon !== undefined) return `${l.el.id}#icon${l.icon}`;
  return l.el.type === "header" ? `${l.el.id}#back` : l.el.id;
}

/** La pile après un toucher (mêmes règles que `openScreen`, `openTab` et `goBack`). */
function after(stack: Stack, l: Link): Stack | null {
  if (l.to === null) return stack.length > 1 ? stack.slice(0, -1) : null;
  if (l.tab !== undefined) return [{ screenId: l.to, transition: "none" }];
  return [...stack, { screenId: l.to, transition: l.transition }];
}

const top = (s: Stack) => s[s.length - 1].screenId;

const firstText = (l: Link): string => {
  let text = "";
  walk(l.el, (e) => {
    if (!text && e.type === "text") text = e.content.trim();
  });
  return text;
};

function touched(l: Link): string {
  const { el } = l;
  if (l.tab !== undefined && el.type === "tabbar") return `l'onglet « ${el.tabs[l.tab].label} »`;
  if (l.icon !== undefined && el.type === "header") {
    const a = el.actions![l.icon];
    return `l'icône « ${typeof a === "string" ? a : a.icon} » en haut`;
  }
  switch (el.type) {
    case "header":
      return "la flèche de retour";
    case "button":
      return `« ${el.label} »`;
    case "icon":
      return `l'icône « ${el.name} »`;
    case "image":
      return `l'image « ${el.alt} »`;
    default:
      return firstText(l) ? `« ${firstText(l)} »` : el.type === "card" ? "la carte" : "la ligne";
  }
}

/** Les champs à remplir avant d'appuyer sur un bouton ; la recherche n'en est pas un. */
function fieldsOf(screen: Screen): string[] {
  const out: string[] = [];
  walk(screen.root, (e) => {
    if (e.type === "input" && e.kind !== "search" && (e.label || e.placeholder)) out.push(`« ${e.label || e.placeholder} »`);
  });
  return out;
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} et ${xs[xs.length - 1]}`);

function tell(design: Design, screen: Screen, l: Link, to: string): string {
  const name = design.screens.find((s) => s.id === to)!.name;
  const what = touched(l);
  const fields = l.el.type === "button" && l.to !== null && (l.el.variant ?? "primary") === "primary" ? fieldsOf(screen) : [];
  const act = fields.length ? `Remplir ${list(fields)}, puis toucher ${what}` : `Toucher ${what}`;
  if (l.to === null) return `${act} : retour à « ${name} ».`;
  return `${act} : « ${name} » s'${l.tab !== undefined ? "affiche" : "ouvre"}.`;
}

/** Plus court chemin de `stack` à un écran qui convient ; `null` si aucun n'est atteignable. */
function route(links: Map<string, Link[]>, stack: Stack, wanted: (id: string) => boolean): { link: Link; stack: Stack }[] | null {
  interface Node {
    stack: Stack;
    by?: Link;
    from?: Node;
  }
  const seen = new Set([top(stack)]);
  let layer: Node[] = [{ stack }];
  while (layer.length) {
    const next: Node[] = [];
    for (const node of layer) {
      for (const by of links.get(top(node.stack)) ?? []) {
        const s = after(node.stack, by);
        if (!s || seen.has(top(s))) continue;
        seen.add(top(s));
        const reached: Node = { stack: s, by, from: node };
        if (wanted(top(s))) {
          const path: { link: Link; stack: Stack }[] = [];
          for (let n: Node = reached; n.from; n = n.from) path.unshift({ link: n.by!, stack: n.from.stack });
          return path;
        }
        next.push(reached);
      }
    }
    layer = next;
  }
  return null;
}

/** Les temps forts d'une histoire, dans l'ordre ; un design n'en a qu'une partie. */
const HIGHLIGHTS = ["signup", "login", "home", "search", "catalog", "product", "cart", "checkout", "paid", "dashboard", "chat", "form", "done"] as const;

export function buildScenario(design: Design, kind: ScenarioKind): ScenarioStep[] {
  // L'histoire passe d'abord par le contenu, puis la flèche de retour, puis les onglets.
  const rank = (l: Link) => (l.tab !== undefined ? 2 : l.el.type === "header" && l.icon === undefined ? 1 : 0);
  const links = new Map(design.screens.map((s) => [s.id, screenLinks(s.root).sort((a, b) => rank(a) - rank(b))]));
  const steps: ScenarioStep[] = [];
  let stack: Stack = [{ screenId: design.screens[0].id, transition: "none" }];
  const visited = new Set([design.screens[0].id]);
  const walkTo = (wanted: (id: string) => boolean): boolean => {
    const path = route(links, stack, wanted);
    if (!path) return false;
    for (const p of path) {
      const screen = design.screens.find((s) => s.id === top(p.stack))!;
      const then = after(p.stack, p.link)!;
      steps.push({ stack: p.stack, link: p.link, to: top(then), text: tell(design, screen, p.link, top(then)) });
      visited.add(top(then));
      stack = then;
    }
    return true;
  };
  if (kind === "full") {
    while (walkTo((id) => !visited.has(id)));
    return steps;
  }
  const kinds = new Map(design.screens.map((s) => [s.id, s.state ? undefined : screenKind(s)]));
  const start = kinds.get(design.screens[0].id);
  const shop = [...kinds.values()].includes("cart");
  for (const k of HIGHLIGHTS) {
    // Une histoire qui commence dans l'application ne repasse pas par la connexion.
    if ((k === "signup" || k === "login") && start !== "signup" && start !== "login") continue;
    // Dans une boutique, l'histoire finit au paiement.
    if (shop && (k === "dashboard" || k === "chat" || k === "form" || k === "done")) continue;
    if (kinds.get(top(stack)) !== k) walkTo((id) => !visited.has(id) && kinds.get(id) === k);
  }
  // Sans temps fort reconnu, l'histoire est la visite, écourtée.
  if (!steps.length) return buildScenario(design, "full").slice(0, 8);
  // Une fois au bout, retour à l'accueil.
  const end = kinds.get(top(stack));
  if (end === "paid" || end === "done") walkTo((id) => kinds.get(id) === "home");
  return steps;
}

/** Le scénario en texte, à donner à un testeur ou à garder avec le projet. */
export function scenarioText(design: Design, kind: ScenarioKind, steps: ScenarioStep[]): string {
  const line = (s: string) => s.replace(/\s+/g, " ").trim();
  const name = (id: string) => line(design.screens.find((s) => s.id === id)?.name ?? id);
  return [
    `# ${line(design.project)} : ${kind === "full" ? "visite complète" : "scénario principal"}`,
    "",
    `Départ : « ${name(design.screens[0].id)} ».`,
    "",
    ...steps.map((s, i) => `${i + 1}. Sur « ${name(s.stack[s.stack.length - 1].screenId)} » : ${line(s.text)}`),
    "",
  ].join("\n");
}
