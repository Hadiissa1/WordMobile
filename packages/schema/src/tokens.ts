import { z } from "zod";

/** Nom de token : lettres, chiffres, _ et - (ex. "primary", "onPrimary", "4"). */
export const TokenName = z.string().regex(/^[A-Za-z0-9_-]+$/, "nom de token : lettres, chiffres, _ et - uniquement");

/** Référence vers un token du thème, ex. "color.primary", "space.4", "radius.md", "font.title". */
export const TokenRef = z
  .string()
  .regex(/^(color|space|radius|font|motion)\.[A-Za-z0-9_-]+$/, "Référence de token attendue, ex. color.primary")
  .describe("Référence vers un token du thème");
export type TokenRef = z.infer<typeof TokenRef>;

/** Référence vers une couleur : color.<nom>. */
export const ColorRef = z.string().regex(/^color\.[A-Za-z0-9_-]+$/).describe("Référence vers une couleur du thème");
/** Référence vers une dimension : space.<index> ou radius.<nom>. */
export const SizeRef = z.string().regex(/^(space|radius)\.[A-Za-z0-9_-]+$/).describe("Référence vers un espacement ou un rayon");
/** Référence vers une variante de police : font.<nom>. */
export const FontRef = z
  .string()
  .regex(/^font\.[A-Za-z0-9_-]+$/, "variante de texte attendue : token font.<nom>, ex. font.title")
  .describe("Référence vers une variante de police");

/** Référence vers un rythme d'animation : motion.<nom> (format 0.2). */
export const MotionRef = z
  .string()
  .regex(/^motion\.[A-Za-z0-9_-]+$/, "rythme attendu : token motion.<nom>, ex. motion.normal")
  .describe("Référence vers un token de mouvement");

/** Millisecondes : entier entre 0 et max. */
export const Millis = (max: number) => z.number().int().min(0).max(max);

export const EASINGS = ["linear", "ease-in", "ease-out", "ease-in-out", "spring"] as const;

/** Token de mouvement : durée (ms) et courbe. */
export const MotionToken = z.strictObject({
  duration: Millis(2000),
  easing: z.enum(EASINGS),
});

export const HexColor = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Couleur hex attendue");

/** Couleur : une référence color.<nom> (préférée) ou une valeur hex. */
export const ColorValue = z.union([ColorRef, HexColor]);

/** Dimension : référence space.<n> / radius.<nom>, ou nombre en points (dp/pt). */
export const SizeValue = z.union([SizeRef, z.number().nonnegative()]);

export const FontVariant = z.strictObject({
  size: z.number().positive(),
  weight: z.union([z.literal(100), z.literal(200), z.literal(300), z.literal(400), z.literal(500), z.literal(600), z.literal(700), z.literal(800), z.literal(900)]),
  lineHeight: z.number().positive().optional(),
});

export const Tokens = z.strictObject({
  color: z.record(TokenName, HexColor),
  space: z.array(z.number().nonnegative()).min(1),
  radius: z.record(TokenName, z.number().nonnegative()),
  font: z.strictObject({
    family: z.string().min(1),
    variants: z.record(TokenName, FontVariant),
  }),
  /** Variante sombre optionnelle : surcharge des couleurs (mêmes noms que `color`). */
  dark: z.strictObject({ color: z.record(TokenName, HexColor) }).optional(),
  /** Tokens de mouvement (format 0.2) : nom → durée et courbe. */
  motion: z.record(TokenName, MotionToken).optional(),
});
export type Tokens = z.infer<typeof Tokens>;
