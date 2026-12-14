/**
 * Le vrai projet (étape 6) : son profil, envoyé par Claude Code avec l'outil
 * MCP `push_project_profile`, et la reprise de son thème dans le design.
 *
 * « Reprendre le thème du projet » copie les valeurs du projet dans les
 * tokens du design : un token qui existe des deux côtés prend la valeur du
 * projet, un token que seul le projet a est ajouté. Rien n'est retiré : les
 * écrans continuent de citer les mêmes noms. Le résultat passe ensuite par
 * le validateur, comme toute modification.
 */
import type { Design, Tokens } from "./types";

export interface ProjectComponent {
  name: string;
  file: string;
  element: string;
  description?: string;
  props?: string[];
  variants?: Record<string, string>;
  usage?: string;
}

export interface ProjectProfile {
  format: string;
  target: string;
  name: string;
  detected_from: string[];
  theme: { files: string[]; tokens?: Partial<Tokens> };
  components?: ProjectComponent[];
  conventions?: string[];
}

export interface StoredProjectProfile {
  project_id: string;
  revision: number;
  target: string;
  target_supported: boolean;
  updated_by: string | null;
  updated_at: string;
  profile: ProjectProfile;
}

/** Un token qui change ou qui arrive. */
export interface ThemeChange {
  /** Nom complet : `color.primary`, `space.4`, `font.family`... */
  token: string;
  /** Valeur actuelle du design (`undefined` : le design ne l'a pas). */
  from?: string;
  to: string;
}

function show(v: unknown): string {
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("duration" in o) return `${o.duration} ms, ${o.easing}`;
    if ("size" in o) return `${o.size} / ${o.weight}${o.lineHeight ? ` / ${o.lineHeight}` : ""}`;
    return JSON.stringify(v);
  }
  return String(v);
}

function same(a: unknown, b: unknown): boolean {
  if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
  return JSON.stringify(a) === JSON.stringify(b);
}

function mergeRecord<T>(
  group: string,
  current: Record<string, T> | undefined,
  incoming: Record<string, T> | undefined,
  changes: ThemeChange[],
): Record<string, T> | undefined {
  if (!incoming) return current;
  const out: Record<string, T> = { ...(current ?? {}) };
  for (const [k, v] of Object.entries(incoming)) {
    const before = current?.[k];
    if (before === undefined || !same(before, v)) {
      changes.push({ token: `${group}.${k}`, from: before === undefined ? undefined : show(before), to: show(v) });
    }
    out[k] = v;
  }
  return out;
}

/** Les tokens du design une fois le thème du projet repris, et la liste des changements. */
export function adoptProjectTheme(tokens: Tokens, project: Partial<Tokens> | undefined): { tokens: Tokens; changes: ThemeChange[] } {
  const changes: ThemeChange[] = [];
  if (!project) return { tokens, changes };
  const next: Tokens = { ...tokens };

  next.color = mergeRecord("color", tokens.color, project.color, changes) ?? tokens.color;
  next.radius = mergeRecord("radius", tokens.radius, project.radius, changes) ?? tokens.radius;

  if (project.space) {
    // Les écrans citent space.N par position : on remplace position par position.
    const space = [...tokens.space];
    project.space.forEach((v, i) => {
      if (space[i] !== v) changes.push({ token: `space.${i}`, from: space[i] === undefined ? undefined : String(space[i]), to: String(v) });
      space[i] = v;
    });
    next.space = space;
  }

  if (project.font) {
    const font = { ...tokens.font, variants: { ...tokens.font.variants } };
    if (project.font.family && project.font.family !== tokens.font.family) {
      changes.push({ token: "font.family", from: tokens.font.family, to: project.font.family });
      font.family = project.font.family;
    }
    font.variants = mergeRecord("font", tokens.font.variants, project.font.variants, changes) ?? font.variants;
    next.font = font;
  }

  if (project.dark?.color) {
    const color = mergeRecord("dark.color", tokens.dark?.color, project.dark.color, changes);
    if (color) next.dark = { color };
  }

  if (project.motion) {
    next.motion = mergeRecord("motion", tokens.motion, project.motion, changes);
  }
  return { tokens: next, changes };
}

/** Le design avec le thème du projet repris. */
export function adoptIntoDesign(design: Design, project: Partial<Tokens> | undefined) {
  const { tokens, changes } = adoptProjectTheme(design.tokens, project);
  return { design: changes.length ? { ...design, tokens } : design, changes };
}

/** Composants du projet, regroupés par type d'élément du format. */
export function componentsByElement(profile: ProjectProfile): Map<string, ProjectComponent[]> {
  const out = new Map<string, ProjectComponent[]>();
  for (const c of profile.components ?? []) {
    out.set(c.element, [...(out.get(c.element) ?? []), c]);
  }
  return out;
}
