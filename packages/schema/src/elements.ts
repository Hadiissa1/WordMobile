import { z } from "zod";
import { ColorValue, FontRef, Millis, MotionRef, SizeValue } from "./tokens.js";

const Spacing = z.union([
  SizeValue,
  z.strictObject({ x: SizeValue.optional(), y: SizeValue.optional(), top: SizeValue.optional(), right: SizeValue.optional(), bottom: SizeValue.optional(), left: SizeValue.optional() }),
]);

/** Style visuel commun à tous les éléments. Les valeurs pointent de préférence vers des tokens. */
export const Style = z
  .strictObject({
    bg: ColorValue,
    color: ColorValue,
    radius: SizeValue,
    padding: Spacing,
    margin: Spacing,
    borderWidth: z.number().nonnegative(),
    borderColor: ColorValue,
    width: z.union([SizeValue, z.literal("fill"), z.literal("hug")]),
    height: z.union([SizeValue, z.literal("fill"), z.literal("hug")]),
    flex: z.number().nonnegative(),
    opacity: z.number().min(0).max(1),
    shadow: z.enum(["none", "sm", "md", "lg"]),
  })
  .partial();
export type Style = z.infer<typeof Style>;

/** Mise en page Flexbox des conteneurs. */
const Layout = {
  gap: SizeValue.optional(),
  align: z.enum(["start", "center", "end", "stretch"]).optional(),
  justify: z.enum(["start", "center", "end", "between", "around"]).optional(),
  scroll: z.boolean().optional(),
};

export const ENTER_EFFECTS = ["fade", "fadeUp", "slideUp", "scaleIn", "slideLeft", "slideRight", "dropIn", "flipIn", "countUp"] as const;
export const PRESS_EFFECTS = ["pressScale"] as const;
export const LOOP_EFFECTS = ["pulse", "float"] as const;

const Enter = z.strictObject({ effect: z.enum(ENTER_EFFECTS), timing: MotionRef, delay: Millis(2000).optional() });
const Press = z.strictObject({ effect: z.enum(PRESS_EFFECTS), timing: MotionRef });
const Loop = z.strictObject({ effect: z.enum(LOOP_EFFECTS), timing: MotionRef });

/**
 * Animations d'un élément (format 0.2). Les champs permis dépendent du type :
 * `press` sur ce qu'on touche, `stagger` (écart en ms entre les enfants) et
 * `loop` (tant que l'élément est affiché) sur les conteneurs, `countUp` sur un texte.
 */
export const Motion = z.strictObject({ enter: Enter.optional(), press: Press.optional(), stagger: Millis(500).optional(), loop: Loop.optional() });
export type Motion = z.infer<typeof Motion>;
const MotionEnter = Motion.pick({ enter: true });
const MotionPress = Motion.pick({ enter: true, press: true });

/** Mêmes règles que le validateur Rust (`motion_fields`). */
export function motionFields(type: string): ReadonlyArray<keyof Motion> {
  if (type === "row" || type === "card") return ["enter", "press", "stagger", "loop"];
  if (type === "column" || type === "list") return ["enter", "stagger", "loop"];
  if (type === "button" || type === "image" || type === "icon") return ["enter", "press"];
  return ["enter"];
}

export const MAX_NOTES = 20;
export const MAX_NOTE_CHARS = 1000;

/** Note posée sur un élément (étape 9). `done` : réglée, plus transmise à Claude Code. */
export const Note = z.strictObject({
  text: z
    .string()
    .min(1)
    // En caractères, comme le validateur Rust (`length` compte un emoji pour deux).
    .refine((s) => [...s].length <= MAX_NOTE_CHARS, `note trop longue (maximum ${MAX_NOTE_CHARS} caractères)`),
  done: z.boolean().optional(),
});
export type Note = z.infer<typeof Note>;

const Id = z.string().min(1).regex(/^[A-Za-z0-9_-]+$/, "id : lettres, chiffres, _ et - uniquement");

export const TRANSITIONS = ["push", "modal", "fade", "none"] as const;

/**
 * Au toucher (étape 10) : `{ navigate, transition? }` ouvre un écran,
 * `{ back: true }` revient au précédent. Jamais les deux : vérifié dans
 * validateDesign, comme l'existence de l'écran visé.
 */
export const Action = z.strictObject({
  /** Id de l'écran à ouvrir. */
  navigate: Id.optional(),
  /** Arrivée de l'écran : glisse depuis la droite (`push`, par défaut), monte du bas, fondu, ou rien. */
  transition: z.enum(TRANSITIONS).optional(),
  back: z.literal(true).optional(),
});
export type Action = z.infer<typeof Action>;
/** Un onglet ne fait qu'ouvrir un écran. */
export const TabAction = z.strictObject({ navigate: Id });

/** Mêmes règles que le validateur Rust (`has_action`) : ce qu'on touche. */
export function hasAction(type: string): boolean {
  return motionFields(type).includes("press");
}

/** Nom d'un jeu de données ou d'un champ (étape 19). */
const BindName = z.string().max(64).regex(/^[A-Za-z0-9_-]+$/, "nom : lettres, chiffres, _ et - (64 au plus)");
/** Texte ou image : le champ de l'exemple montré par le conteneur relié le plus proche. */
export const FieldBind = z.strictObject({ field: BindName });
/** Conteneur : montre un exemple du jeu de données, ou un par enfant (`each`). */
export const CollectionBind = z.strictObject({ collection: BindName, each: z.boolean().optional() });
export type CollectionBind = z.infer<typeof CollectionBind>;

const Base = {
  id: Id,
  /** Intention lisible par Claude Code, ex. "bouton principal", "carte produit". */
  role: z.string().optional(),
  style: Style.optional(),
  motion: MotionEnter.optional(),
  notes: z.array(Note).min(1).max(MAX_NOTES).optional(),
};
const Pressable = { ...Base, motion: MotionPress.optional(), action: Action.optional() };

/** Variante de texte : uniquement une référence font.<nom> (docs/07, problème 2). */
const TextVariant = FontRef;

export const TextEl = z.strictObject({ ...Base, type: z.literal("text"), content: z.string(), variant: TextVariant.optional(), bind: FieldBind.optional() });
export const ButtonEl = z.strictObject({ ...Pressable, type: z.literal("button"), label: z.string(), variant: z.enum(["primary", "secondary", "ghost"]).optional(), icon: z.string().optional() });
export const InputEl = z.strictObject({ ...Base, type: z.literal("input"), placeholder: z.string().optional(), label: z.string().optional(), kind: z.enum(["text", "email", "password", "number", "search"]).optional() });
export const ImageEl = z.strictObject({ ...Pressable, type: z.literal("image"), src: z.string().optional(), alt: z.string(), fit: z.enum(["cover", "contain"]).optional(), bind: FieldBind.optional() });
export const IconEl = z.strictObject({ ...Pressable, type: z.literal("icon"), name: z.string().min(1), size: SizeValue.optional() });
/** Icône d'une barre de titre : son nom, ou `{ icon, action }` si elle mène quelque part (format 0.2). */
export const HeaderAction = z.union([z.string(), z.strictObject({ icon: z.string().min(1), action: Action })]);
export type HeaderAction = z.infer<typeof HeaderAction>;

export const HeaderEl = z.strictObject({ ...Base, type: z.literal("header"), title: z.string(), back: z.boolean().optional(), actions: z.array(HeaderAction).optional() });
export const TabBarEl = z.strictObject({
  ...Base,
  type: z.literal("tabbar"),
  tabs: z.array(z.strictObject({ label: z.string(), icon: z.string(), action: TabAction.optional() })).min(2).max(6),
  active: z.number().int().nonnegative().optional(),
});

/* ---------- Éléments visuels (format 0.2) : mêmes règles que rules/visuals.rs ---------- */

/** Bornes des éléments visuels (mêmes valeurs que le validateur Rust). */
export const VISUAL_LIMITS = { coord: 10_000, shapes: 200, polyPoints: 200, pathChars: 5_000, objects: 50, points: 50, columns: 8, rows: 100, nodes: 30, links: 60 } as const;
const L = VISUAL_LIMITS;

const Coord = z.number().min(-L.coord).max(L.coord);
const Extent = z.number().positive().max(L.coord);
const Angle = z.number().min(-360).max(360);
const vec3 = <T extends z.ZodType>(n: T) => z.tuple([n, n, n]);

const Paint = {
  fill: ColorValue.optional(),
  stroke: ColorValue.optional(),
  strokeWidth: z.number().min(0).max(L.coord).optional(),
  opacity: z.number().min(0).max(1).optional(),
};
const Point2 = z.tuple([Coord, Coord]);

/** Une forme d'un dessin 2D, dans le repère `view` (y vers le bas). */
export const Shape = z.discriminatedUnion("shape", [
  z.strictObject({ shape: z.literal("rect"), x: Coord, y: Coord, width: Extent, height: Extent, radius: z.number().min(0).max(L.coord).optional(), ...Paint }),
  z.strictObject({ shape: z.literal("ellipse"), cx: Coord, cy: Coord, rx: Extent, ry: Extent, ...Paint }),
  z.strictObject({ shape: z.literal("line"), points: z.array(Point2).min(2).max(L.polyPoints), ...Paint }),
  z.strictObject({ shape: z.literal("polygon"), points: z.array(Point2).min(3).max(L.polyPoints), ...Paint }),
  z.strictObject({ shape: z.literal("path"), d: z.string().max(L.pathChars).regex(/^[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE+\-., \n]*$/, "tracé SVG attendu"), ...Paint }),
  /** `y` : ligne de base du texte. */
  z.strictObject({ shape: z.literal("text"), x: Coord, y: Coord, text: z.string(), size: Extent, anchor: z.enum(["start", "middle", "end"]).optional(), ...Paint }),
]);
export type Shape = z.infer<typeof Shape>;

export const DrawingEl = z.strictObject({
  ...Base,
  type: z.literal("drawing"),
  alt: z.string(),
  view: z.strictObject({ width: Extent, height: Extent }),
  shapes: z.array(Shape).min(1).max(L.shapes),
});

/** Un volume d'une scène 3D : y vers le haut, taille et position dans la même unité libre, rotation en degrés. */
export const SceneObject = z.strictObject({
  shape: z.enum(["box", "sphere", "cylinder", "cone", "torus"]),
  size: vec3(Extent),
  position: vec3(Coord).optional(),
  rotation: vec3(Angle).optional(),
  color: ColorValue.optional(),
});
export type SceneObject = z.infer<typeof SceneObject>;

export const SceneEl = z.strictObject({
  ...Base,
  type: z.literal("scene"),
  alt: z.string(),
  objects: z.array(SceneObject).min(1).max(L.objects),
  /** Angle de vue en degrés ; la distance s'ajuste au contenu. */
  camera: z.strictObject({ yaw: Angle, pitch: z.number().min(-90).max(90) }).optional(),
  /** La scène tourne lentement sur elle-même. */
  spin: z.boolean().optional(),
});

export const ChartEl = z.strictObject({
  ...Base,
  type: z.literal("chart"),
  alt: z.string(),
  kind: z.enum(["bar", "line", "area", "donut"]),
  data: z.array(z.strictObject({ label: z.string(), value: z.number().nonnegative(), color: ColorValue.optional() })).min(1).max(L.points),
});

export const TableEl = z.strictObject({
  ...Base,
  type: z.literal("table"),
  columns: z.array(z.string()).min(1).max(L.columns),
  /** Une cellule par colonne : vérifié dans validateDesign. */
  rows: z.array(z.array(z.string())).max(L.rows),
});

export const DiagramEl = z.strictObject({
  ...Base,
  type: z.literal("diagram"),
  alt: z.string(),
  direction: z.enum(["down", "right"]).optional(),
  nodes: z.array(z.strictObject({ id: Id, label: z.string(), shape: z.enum(["box", "pill", "diamond"]).optional(), color: ColorValue.optional() })).min(1).max(L.nodes),
  /** Les nœuds cités existent : vérifié dans validateDesign. */
  links: z.array(z.strictObject({ from: Id, to: Id, label: z.string().optional() })).max(L.links),
});

export const VISUAL_TYPES = ["drawing", "scene", "chart", "table", "diagram"] as const;

export type Element =
  | z.infer<typeof DrawingEl>
  | z.infer<typeof SceneEl>
  | z.infer<typeof ChartEl>
  | z.infer<typeof TableEl>
  | z.infer<typeof DiagramEl>
  | z.infer<typeof TextEl>
  | z.infer<typeof ButtonEl>
  | z.infer<typeof InputEl>
  | z.infer<typeof ImageEl>
  | z.infer<typeof IconEl>
  | z.infer<typeof HeaderEl>
  | z.infer<typeof TabBarEl>
  | Container;

export interface Container {
  id: string;
  role?: string;
  style?: Style;
  motion?: Motion;
  notes?: Note[];
  /** Seulement sur `row` et `card`. */
  action?: Action;
  bind?: CollectionBind;
  type: "column" | "row" | "card" | "list";
  gap?: z.infer<typeof SizeValue>;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between" | "around";
  scroll?: boolean;
  children: Element[];
}

export const Element: z.ZodType<Element> = z.lazy(() =>
  z.discriminatedUnion("type", [TextEl, ButtonEl, InputEl, ImageEl, IconEl, HeaderEl, TabBarEl, DrawingEl, SceneEl, ChartEl, TableEl, DiagramEl, ContainerEl]),
);

export const ContainerEl = z.strictObject({
  ...Base,
  /** `press` n'est permis que sur `row` et `card` : vérifié dans validateDesign. */
  motion: Motion.optional(),
  /** Seulement sur `row` et `card` : vérifié dans validateDesign. */
  action: Action.optional(),
  bind: CollectionBind.optional(),
  ...Layout,
  type: z.enum(["column", "row", "card", "list"]),
  children: z.array(Element),
});

export const ELEMENT_TYPES = ["column", "row", "card", "list", "text", "button", "input", "image", "icon", "header", "tabbar", ...VISUAL_TYPES] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];
