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

export const ENTER_EFFECTS = ["fade", "fadeUp", "slideUp", "scaleIn"] as const;
export const PRESS_EFFECTS = ["pressScale"] as const;

const Enter = z.strictObject({ effect: z.enum(ENTER_EFFECTS), timing: MotionRef, delay: Millis(2000).optional() });
const Press = z.strictObject({ effect: z.enum(PRESS_EFFECTS), timing: MotionRef });

/**
 * Animations d'un élément (format 0.2). Les champs permis dépendent du type :
 * `press` sur ce qu'on touche, `stagger` (écart en ms entre les enfants) sur les conteneurs.
 */
export const Motion = z.strictObject({ enter: Enter.optional(), press: Press.optional(), stagger: Millis(500).optional() });
export type Motion = z.infer<typeof Motion>;
const MotionEnter = Motion.pick({ enter: true });
const MotionPress = Motion.pick({ enter: true, press: true });

/** Mêmes règles que le validateur Rust (`motion_fields`). */
export function motionFields(type: string): ReadonlyArray<keyof Motion> {
  if (type === "row" || type === "card") return ["enter", "press", "stagger"];
  if (type === "column" || type === "list") return ["enter", "stagger"];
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

export const TextEl = z.strictObject({ ...Base, type: z.literal("text"), content: z.string(), variant: TextVariant.optional() });
export const ButtonEl = z.strictObject({ ...Pressable, type: z.literal("button"), label: z.string(), variant: z.enum(["primary", "secondary", "ghost"]).optional(), icon: z.string().optional() });
export const InputEl = z.strictObject({ ...Base, type: z.literal("input"), placeholder: z.string().optional(), label: z.string().optional(), kind: z.enum(["text", "email", "password", "number", "search"]).optional() });
export const ImageEl = z.strictObject({ ...Pressable, type: z.literal("image"), src: z.string().optional(), alt: z.string(), fit: z.enum(["cover", "contain"]).optional() });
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

export type Element =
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
  type: "column" | "row" | "card" | "list";
  gap?: z.infer<typeof SizeValue>;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between" | "around";
  scroll?: boolean;
  children: Element[];
}

export const Element: z.ZodType<Element> = z.lazy(() =>
  z.discriminatedUnion("type", [TextEl, ButtonEl, InputEl, ImageEl, IconEl, HeaderEl, TabBarEl, ContainerEl]),
);

export const ContainerEl = z.strictObject({
  ...Base,
  /** `press` n'est permis que sur `row` et `card` : vérifié dans validateDesign. */
  motion: Motion.optional(),
  /** Seulement sur `row` et `card` : vérifié dans validateDesign. */
  action: Action.optional(),
  ...Layout,
  type: z.enum(["column", "row", "card", "list"]),
  children: z.array(Element),
});

export const ELEMENT_TYPES = ["column", "row", "card", "list", "text", "button", "input", "image", "icon", "header", "tabbar"] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];
