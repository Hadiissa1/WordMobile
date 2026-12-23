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
import { findById, mapById } from "./tree";
import type { Design, Element, Screen, Tokens } from "./types";

/** Demande prête à envoyer au serveur. */
export function buildRequest(design: Design, screenIndex: number, kind: AiKind, prompt: string, elementId: string | null): AiJobRequest {
  const screen = design.screens[screenIndex];
  const req: AiJobRequest = {
    kind,
    prompt: prompt.trim(),
    design: { ...design, screens: [screen] },
  };
  if (kind === "generate") req.other_screen_ids = design.screens.filter((_, i) => i !== screenIndex).map((s) => s.id);
  else if (elementId && elementId !== screen.root.id) req.element_id = elementId;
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

export type Applied = { ok: true; design: Design; screen: number; select: string | null } | { ok: false; reason: string };

/** Applique une proposition de l'IA au design actuel. */
export function applyProposal(design: Design, p: AiProposal): Applied {
  const tokens = addTokens(design.tokens, p.tokens ?? {});
  if (p.screen) {
    const ids = new Set(design.screens.map((s) => s.id));
    let id = p.screen.id;
    for (let n = 2; ids.has(id); n++) id = `${p.screen.id}-${n}`;
    const screen: Screen = { ...p.screen, id };
    return { ok: true, design: { ...design, tokens, screens: [...design.screens, screen] }, screen: design.screens.length, select: null };
  }
  if (p.element && p.screen_id) {
    const index = design.screens.findIndex((s) => s.id === p.screen_id);
    if (index < 0) return { ok: false, reason: `L'écran « ${p.screen_id} » n'existe plus : la proposition ne peut pas être appliquée.` };
    const screen = design.screens[index];
    const proposed = p.element as Element;
    if (!findById(screen.root, proposed.id)) return { ok: false, reason: `L'élément « ${proposed.id} » a été supprimé entre-temps : la proposition ne peut pas être appliquée.` };
    // Une note ou un lien changé pendant que l'IA réfléchissait est gardé.
    const el = keepTeamFields(proposed, screen.root);
    const root = screen.root.id === el.id ? el : mapById(screen.root, el.id, () => el);
    const screens = design.screens.map((s, i) => (i === index ? { ...s, root } : s));
    return { ok: true, design: { ...design, tokens, screens }, screen: index, select: el.id };
  }
  return { ok: false, reason: "La proposition de l'IA est vide." };
}
