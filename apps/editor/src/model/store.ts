/**
 * État de l'éditeur et historique (annuler / rétablir).
 *
 * Chaque changement du design passe par `edit` : l'état précédent est
 * gardé dans `past`. Des frappes successives dans le même champ
 * (même `mergeKey`) ne font qu'une seule étape d'annulation.
 */
import type { EditedCode } from "../codegen/merge";
import { upgradeDesign } from "./motion";
import type { Review } from "./review";
import type { Decision } from "./taste";
import type { Design } from "./types";

export const HISTORY_LIMIT = 200;

/** Une étape de l'historique : les changements à relire s'annulent avec le design. */
export interface Step {
  design: Design;
  /** Changements proposés par l'IA, pas encore acceptés ni refusés (un par écran au plus). */
  reviews: Review[];
  /** Code écrit à la main que l'écran ne sait pas montrer. */
  code: EditedCode;
  /** Le clic de relecture qui a mené à cette étape : l'annuler le fait oublier (étape 15). */
  decision?: Decision;
}

export interface EditorState extends Step {
  screen: number;
  selected: string | null;
  past: Step[];
  future: Step[];
  lastMergeKey: string | null;
}

export type Action =
  | { type: "edit"; design: Design; reviews?: Review[]; code?: EditedCode; decision?: Decision; mergeKey?: string; select?: string | null; screen?: number }
  | { type: "load"; design: Design; code?: EditedCode }
  | { type: "select"; id: string | null; screen?: number }
  | { type: "screen"; index: number }
  | { type: "undo" }
  | { type: "redo" };

/** Un design ouvert (fichier, brouillon, serveur) passe d'abord en version actuelle. */
export function initialState(design: Design, reviews: Review[] = [], code: EditedCode = {}): EditorState {
  return { design: upgradeDesign(design), reviews, code, screen: 0, selected: null, past: [], future: [], lastMergeKey: null };
}

const stepOf = ({ design, reviews, code, decision }: EditorState): Step => ({ design, reviews, code, decision });

function clampScreen(design: Design, i: number): number {
  return Math.max(0, Math.min(i, design.screens.length - 1));
}

export function reducer(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case "edit": {
      const asked = action.reviews ?? state.reviews;
      const code = action.code ?? state.code;
      if (action.design === state.design && asked === state.reviews && code === state.code) return state;
      // Un écran supprimé emporte ses changements à relire.
      const orphan = asked.some((r) => !action.design.screens.some((s) => s.id === r.screenId));
      const reviews = orphan ? asked.filter((r) => action.design.screens.some((s) => s.id === r.screenId)) : asked;
      const merge = action.mergeKey !== undefined && action.mergeKey === state.lastMergeKey;
      const past = merge ? state.past : [...state.past, stepOf(state)].slice(-HISTORY_LIMIT);
      const screen = clampScreen(action.design, action.screen ?? state.screen);
      return {
        design: action.design,
        reviews,
        code,
        decision: action.decision,
        screen,
        selected: action.select !== undefined ? action.select : state.selected,
        past,
        future: [],
        lastMergeKey: action.mergeKey ?? null,
      };
    }
    case "load":
      return initialState(action.design, [], action.code);
    case "select":
      return {
        ...state,
        selected: action.id,
        screen: action.screen !== undefined ? clampScreen(state.design, action.screen) : state.screen,
        lastMergeKey: null,
      };
    case "screen":
      return { ...state, screen: clampScreen(state.design, action.index), selected: null, lastMergeKey: null };
    case "undo": {
      const prev = state.past.at(-1);
      if (!prev) return state;
      return {
        ...state,
        ...prev,
        past: state.past.slice(0, -1),
        future: [stepOf(state), ...state.future],
        screen: clampScreen(prev.design, state.screen),
        lastMergeKey: null,
      };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return {
        ...state,
        ...next,
        past: [...state.past, stepOf(state)],
        future: state.future.slice(1),
        screen: clampScreen(next.design, state.screen),
        lastMergeKey: null,
      };
    }
  }
}
