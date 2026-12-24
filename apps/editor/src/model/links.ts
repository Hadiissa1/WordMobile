/**
 * Parcours entre écrans (étape 10), partie logique : les liens posés sur les
 * éléments (`action`) et la navigation simulée. Tout est pur.
 *
 * Un lien vise l'**id** d'un écran. Le format refuse un lien vers un écran
 * absent : supprimer ou renommer un écran met donc ses liens à jour ici.
 */
import type { Action, HeaderAction } from "@wordmobile/schema";
import { walk } from "./tree";
import { isContainer, type Design, type Element, type Screen } from "./types";

export type { Action, HeaderAction };
export type Transition = NonNullable<Action["transition"]>;

export const TRANSITIONS: { value: Transition; label: string }[] = [
  { value: "push", label: "glisse depuis la droite" },
  { value: "modal", label: "monte depuis le bas" },
  { value: "fade", label: "fondu" },
  { value: "none", label: "aucune" },
];

/** Mêmes types que le validateur Rust (`has_action`) ; une barre d'onglets relie chaque onglet. */
export function hasAction(type: Element["type"]): boolean {
  return type === "row" || type === "card" || type === "button" || type === "image" || type === "icon";
}

export function actionOf(el: Element): Action | undefined {
  return "action" in el ? el.action : undefined;
}

/** Nom d'une icône de barre de titre, reliée ou non. */
export function iconOf(a: HeaderAction): string {
  return typeof a === "string" ? a : a.icon;
}

export interface Link {
  el: Element;
  /** Id de l'écran ouvert ; `null` : retour à l'écran précédent. */
  to: string | null;
  transition: Transition;
  /** Onglet qui porte le lien. */
  tab?: number;
  /** Icône d'une barre de titre qui porte le lien. */
  icon?: number;
}

/** Les liens d'un écran, dans l'ordre de l'arbre, bouton retour d'une barre de titre compris. */
export function screenLinks(root: Element): Link[] {
  const out: Link[] = [];
  walk(root, (el) => {
    const a = actionOf(el);
    if (a) out.push({ el, to: a.navigate ?? null, transition: a.transition ?? "push" });
    if (el.type === "header" && el.back) out.push({ el, to: null, transition: "push" });
    if (el.type === "header") el.actions?.forEach((x, icon) => typeof x !== "string" && out.push({ el, to: x.action.navigate ?? null, transition: x.action.transition ?? "push", icon }));
    if (el.type === "tabbar") el.tabs.forEach((t, tab) => t.action && out.push({ el, to: t.action.navigate, transition: "none", tab }));
  });
  return out;
}

/** Change ou retire (`undefined`) chaque lien vers un écran. L'arbre reste le même objet si rien ne change. */
function mapTargets(el: Element, f: (id: string) => string | undefined): Element {
  let next = el;
  const a = actionOf(el);
  if (a?.navigate !== undefined) {
    const to = f(a.navigate);
    if (to !== a.navigate) {
      const { action: _, ...rest } = el as Element & { action: Action };
      next = (to === undefined ? rest : { ...rest, action: { ...a, navigate: to } }) as Element;
    }
  }
  if (next.type === "tabbar" && next.tabs.some((t) => t.action && f(t.action.navigate) !== t.action.navigate)) {
    next = {
      ...next,
      tabs: next.tabs.map((t) => {
        if (!t.action) return t;
        const { action, ...rest } = t;
        const to = f(action.navigate);
        return to === undefined ? rest : { ...rest, action: { navigate: to } };
      }),
    };
  }
  if (next.type === "header" && next.actions?.some((x) => typeof x !== "string" && x.action.navigate !== undefined && f(x.action.navigate) !== x.action.navigate)) {
    next = {
      ...next,
      actions: next.actions.map((x) => {
        if (typeof x === "string" || x.action.navigate === undefined) return x;
        const to = f(x.action.navigate);
        return to === undefined ? x.icon : { ...x, action: { ...x.action, navigate: to } };
      }),
    };
  }
  if (isContainer(next)) {
    const children = next.children.map((c) => mapTargets(c, f));
    if (children.some((c, i) => c !== (next as typeof next & { children: Element[] }).children[i])) next = { ...next, children } as Element;
  }
  return next;
}

function mapScreens(design: Design, f: (id: string) => string | undefined): Design {
  let changed = false;
  const screens = design.screens.map((s) => {
    const root = mapTargets(s.root, f);
    if (root === s.root) return s;
    changed = true;
    return { ...s, root };
  });
  return changed ? { ...design, screens } : design;
}

/** Retire les liens vers des écrans qui ne sont plus dans le design ; `cut` les compte. L'état d'un écran disparu devient un écran ordinaire. */
export function pruneLinks(design: Design): { design: Design; cut: number } {
  const ids = new Set(design.screens.map((s) => s.id));
  const count = (d: Design) => d.screens.reduce((n, s) => n + screenLinks(s.root).length, 0);
  const next = mapScreens(design, (id) => (ids.has(id) ? id : undefined));
  const cut = next === design ? 0 : count(design) - count(next);
  if (!next.screens.some((s) => s.state && !ids.has(s.state.of))) return { design: next, cut };
  const screens = next.screens.map((s) => {
    if (!s.state || ids.has(s.state.of)) return s;
    const { state: _, ...rest } = s;
    return rest;
  });
  return { design: { ...next, screens }, cut };
}

/** Un écran change d'id : ses liens et ses états le suivent. */
export function renameTarget(design: Design, from: string, to: string): Design {
  if (from === to) return design;
  const next = mapScreens(design, (id) => (id === from ? to : id));
  if (!next.screens.some((s) => s.state?.of === from)) return next;
  return { ...next, screens: next.screens.map((s) => (s.state?.of === from ? { ...s, state: { ...s.state, of: to } } : s)) };
}

/** Nombre de liens qui mènent à un écran, depuis les autres. */
export function linksTo(design: Design, id: string): number {
  return design.screens.reduce((n, s) => n + (s.id === id ? 0 : screenLinks(s.root).filter((l) => l.to === id).length), 0);
}

export interface FlowIssue {
  screen: Screen;
  kind: "unreachable" | "stuck";
}

/**
 * Ce qui cloche dans le parcours : écrans où rien ne mène depuis le premier,
 * et écrans atteints d'où l'on ne peut pas repartir. Rien tant qu'aucun lien n'existe.
 */
export function flowIssues(design: Design): FlowIssue[] {
  const links = new Map(design.screens.map((s) => [s.id, screenLinks(s.root)]));
  if (![...links.values()].some((l) => l.some((x) => x.to !== null))) return [];
  const seen = new Set<string>();
  const todo = [design.screens[0].id];
  for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);
    for (const l of links.get(id) ?? []) if (l.to !== null) todo.push(l.to);
  }
  return design.screens.flatMap((screen): FlowIssue[] => {
    // Un état s'affiche à la place de son écran : aucun lien n'y mène.
    if (screen.state) return [];
    if (!seen.has(screen.id)) return [{ screen, kind: "unreachable" }];
    return links.get(screen.id)!.some((l) => l.to !== screen.id) ? [] : [{ screen, kind: "stuck" }];
  });
}

/* ---------- Navigation simulée ---------- */

export interface Step {
  /** Unique : deux visites du même écran sont deux étapes. */
  key: number;
  screenId: string;
  /** Comment l'écran est arrivé ; le retour joue la même transition à l'envers. */
  transition: Transition;
  /** Article dont la fiche s'ouvre (model/article.ts). */
  article?: string;
}

export interface Flow {
  /** Écrans empilés, le dernier est affiché. Jamais vide. */
  stack: Step[];
  /** Étape qui vient de s'ouvrir : sa transition se joue une seule fois. */
  arriving: number | null;
  /** Écran qui s'en va pendant un retour. */
  leaving: Step | null;
  next: number;
}

/** Au-delà, les plus anciens écrans sont oubliés. */
export const MAX_STACK = 50;

export function startFlow(screenId: string, key = 0): Flow {
  return { stack: [{ key, screenId, transition: "none" }], arriving: null, leaving: null, next: key + 1 };
}

export function openScreen(f: Flow, screenId: string, transition: Transition, article?: string): Flow {
  const step = { key: f.next, screenId, transition, ...(article === undefined ? {} : { article }) };
  return { stack: [...f.stack, step].slice(-MAX_STACK), arriving: step.key, leaving: null, next: f.next + 1 };
}

/** Pose le parcours à un moment précis d'un scénario, sans transition. */
export function placeFlow(f: Flow, stack: { screenId: string; transition: Transition }[]): Flow {
  return { stack: stack.map((s, i) => ({ ...s, key: f.next + i })), arriving: null, leaving: null, next: f.next + stack.length };
}

/** Un onglet change de section : il remplace la pile au lieu de s'y ajouter. */
export function openTab(f: Flow, screenId: string): Flow {
  if (f.stack.length === 1 && f.stack[0].screenId === screenId) return f;
  return startFlow(screenId, f.next);
}

/** Retour ; la pile reste telle quelle s'il n'y a rien avant. */
export function goBack(f: Flow): Flow {
  if (f.stack.length < 2) return f;
  return { ...f, stack: f.stack.slice(0, -1), arriving: null, leaving: f.stack.at(-1)! };
}

/** Oublie les écrans supprimés du design entre-temps. */
export function keepExisting(f: Flow, design: Design): Flow {
  const ids = new Set(design.screens.map((s) => s.id));
  if (f.stack.every((s) => ids.has(s.screenId)) && (!f.leaving || ids.has(f.leaving.screenId))) return f;
  const stack = f.stack.filter((s) => ids.has(s.screenId));
  return stack.length ? { ...f, stack, arriving: null, leaving: null } : startFlow(design.screens[0].id, f.next);
}
