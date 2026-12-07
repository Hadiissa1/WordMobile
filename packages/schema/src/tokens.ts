import { z } from "zod";

/** Référence vers un token du thème, ex. "color.primary", "space.4", "radius.md". */
export const TokenRef = z
  .string()
  .regex(/^(color|space|radius|font)\.[A-Za-z0-9_-]+$/, "Référence de token attendue, ex. color.primary")
  .describe("Référence vers un token du thème");
export type TokenRef = z.infer<typeof TokenRef>;

/** Couleur : une référence de token (préférée) ou une valeur hex. */
export const ColorValue = z.union([
  TokenRef,
  z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Couleur hex attendue"),
]);

/** Dimension : référence de token ou nombre en points (dp/pt). */
export const SizeValue = z.union([TokenRef, z.number().nonnegative()]);

export const FontVariant = z.object({
  size: z.number().positive(),
  weight: z.union([z.literal(100), z.literal(200), z.literal(300), z.literal(400), z.literal(500), z.literal(600), z.literal(700), z.literal(800), z.literal(900)]),
  lineHeight: z.number().positive().optional(),
});

export const Tokens = z.object({
  color: z.record(z.string(), z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/)),
  space: z.array(z.number().nonnegative()).min(1),
  radius: z.record(z.string(), z.number().nonnegative()),
  font: z.object({
    family: z.string().min(1),
    variants: z.record(z.string(), FontVariant),
  }),
  /** Variante sombre optionnelle : surcharge des couleurs. */
  dark: z.object({ color: z.record(z.string(), z.string()) }).optional(),
});
export type Tokens = z.infer<typeof Tokens>;
