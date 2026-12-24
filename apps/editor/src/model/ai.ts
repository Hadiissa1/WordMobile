/**
 * Étape 4 : préparer une demande à l'IA et appliquer sa proposition.
 *
 * L'éditeur envoie seulement ce qu'il faut : les tokens et l'écran ouvert.
 * La proposition revient en morceaux (tokens ajoutés, nouvel écran ou
 * élément restylé) et s'applique au design **actuel** : si la personne a
 * continué à travailler pendant que l'IA réfléchissait, ses changements
 * ailleurs sont gardés.
 */
import type { AiJobRequest, AiKind, AiProposal } from "../api/client";
import { keepTeamFields } from "./notes";
import { actionOf } from "./links";
import { allIds, findById, insertElement, mapById, walk } from "./tree";
import { fitTo, placeIndex, type Place } from "./zone";
import { placeState } from "./states";
import type { ScreenState } from "@wordmobile/schema";
import { isContainer, type Design, type Element, type Screen, type Tokens } from "./types";

/** Demande prête à envoyer au serveur. */
export function buildRequest(design: Design, screenIndex: number, kind: AiKind, prompt: string, elementId: string | null, place: Place | null = null): AiJobRequest {
  const screen = design.screens[screenIndex];
  const req: AiJobRequest = {
    kind,
    prompt: prompt.trim(),
    design: { ...design, screens: [screen] },
  };
  if (kind === "generate" || kind === "recreate" || kind === "import") req.other_screen_ids = design.screens.filter((_, i) => i !== screenIndex).map((s) => s.id);
  else if (kind === "insert") {
    if (place) {
      req.place = { parent_id: place.parentId };
      if (place.afterId !== null) req.place.after_id = place.afterId;
      // Le serveur borne la taille d'une zone.
      if (place.width !== undefined) req.place.width = Math.min(2000, Math.max(1, Math.round(place.width)));
      if (place.height !== undefined) req.place.height = Math.min(2000, Math.max(1, Math.round(place.height)));
    }
  } else if (elementId && (kind === "edit" || elementId !== screen.root.id)) req.element_id = elementId;
  return req;
}

type Dict = Record<string, unknown>;

function addNew(target: Dict | undefined, added: Dict | undefined): Dict | undefined {
  if (!added || !Object.keys(added).length) return target;
  const out: Dict = { ...(target ?? {}) };
  for (const [k, v] of Object.entries(added)) if (!(k in out)) out[k] = v;
  return out;
}

/** Ajoute les tokens proposés, sans jamais remplacer un token existant. */
export function addTokens(tokens: Tokens, added: AiProposal["tokens"]): Tokens {
  const next: Tokens = { ...tokens };
  if (added.color) next.color = addNew(tokens.color, added.color) as Tokens["color"];
  if (added.radius) next.radius = addNew(tokens.radius, added.radius) as Tokens["radius"];
  if (added.motion) next.motion = addNew(tokens.motion as Dict | undefined, added.motion) as Tokens["motion"];
  if (added.font?.variants) next.font = { ...tokens.font, variants: addNew(tokens.font.variants, added.font.variants) as Tokens["font"]["variants"] };
  if (added.dark?.color) next.dark = { ...tokens.dark, color: addNew(tokens.dark?.color, added.dark.color) as NonNullable<Tokens["dark"]>["color"] };
  return next;
}

/** `lost` : notes et liens partis avec les éléments que l'IA a retirés. */
export type Applied = { ok: true; design: Design; screen: number; select: string | null; lost?: number } | { ok: false; reason: string };

/** Renomme les ids pris entre-temps par d'autres éléments. */
function freeIds(el: Element, taken: Set<string>): Element {
  let id = el.id;
  for (let n = 2; taken.has(id); n++) id = `${el.id}-${n}`;
  taken.add(id);
  const next = id === el.id ? el : ({ ...el, id } as Element);
  return isContainer(next) ? { ...next, children: next.children.map((c) => freeIds(c, taken)) } : next;
}

/** Nombre de notes, de liens et de données portés par un élément et ses enfants. */
export function teamFields(el: Element): number {
  let n = 0;
  walk(el, (e) => (n += (e.notes?.length ?? 0) + (actionOf(e) ? 1 : 0) + ("bind" in e && e.bind ? 1 : 0) + (e.type === "tabbar" ? e.tabs.filter((t) => t.action).length : 0) + (e.type === "header" ? (e.actions ?? []).filter((x) => typeof x !== "string").length : 0)));
  return n;
}

/** Applique une proposition de l'IA au design actuel. `state` : le nouvel écran a été demandé comme état d'un autre. */
export function applyProposal(design: Design, p: AiProposal, state?: ScreenState): Applied {
  const tokens = addTokens(design.tokens, p.tokens ?? {});
  if (p.screen) {
    const placed = state && placeState({ ...design, tokens }, p.screen, state);
    if (placed) return { ok: true, design: placed.design, screen: placed.index, select: null };
    const ids = new Set(design.screens.map((s) => s.id));
    let id = p.screen.id;
    for (let n = 2; ids.has(id); n++) id = `${p.screen.id}-${n}`;
    const { state: _, ...own } = p.screen;
    const screen: Screen = { ...own, id };
    return { ok: true, design: { ...design, tokens, screens: [...design.screens, screen] }, screen: design.screens.length, select: null };
  }
  if (p.element && p.screen_id) {
    const index = design.screens.findIndex((s) => s.id === p.screen_id);
    if (index < 0) return { ok: false, reason: `L'écran « ${p.screen_id} » n'existe plus : la proposition ne peut pas être appliquée.` };
    const screen = design.screens[index];
    const proposed = p.element as Element;
    if (p.place) {
      const place: Place = { parentId: p.place.parent_id, afterId: p.place.after_id ?? null, width: p.place.width, height: p.place.height };
      const at = placeIndex(screen.root, place);
      if (at === null) return { ok: false, reason: `Le conteneur « ${place.parentId} » a été supprimé entre-temps : l'ajout ne peut pas être placé.` };
      // L'IA a pu choisir la taille ; sinon, celle de la zone entourée.
      const sized = proposed.style?.height === undefined && proposed.style?.width === undefined ? fitTo(proposed, place) : proposed;
      const el = freeIds(sized, allIds(screen.root));
      const root = insertElement(screen.root, place.parentId, el, at);
      return { ok: true, design: { ...design, tokens, screens: design.screens.map((s, i) => (i === index ? { ...s, root } : s)) }, screen: index, select: el.id };
    }
    const current = findById(screen.root, proposed.id);
    if (!current) return { ok: false, reason: `L'élément « ${proposed.id} » a été supprimé entre-temps : la proposition ne peut pas être appliquée.` };
    // Une note ou un lien changé pendant que l'IA réfléchissait est gardé.
    const taken = allIds(screen.root);
    for (const id of allIds(current)) taken.delete(id);
    const el = keepTeamFields(freeIds(proposed, taken), current);
    const lost = teamFields(current) - teamFields(el);
    const root = screen.root.id === el.id ? el : mapById(screen.root, el.id, () => el);
    const screens = design.screens.map((s, i) => (i === index ? { ...s, root } : s));
    return { ok: true, design: { ...design, tokens, screens }, screen: index, select: el.id, ...(lost > 0 ? { lost } : {}) };
  }
  return { ok: false, reason: "La proposition de l'IA est vide." };
}
