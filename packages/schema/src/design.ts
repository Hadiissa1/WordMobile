import { z } from "zod";
import { Element } from "./elements.js";
import { Tokens } from "./tokens.js";

export const DEVICES = {
  "iphone-15": { width: 393, height: 852 },
  "pixel-8": { width: 412, height: 915 },
} as const;

export const Screen = z.strictObject({
  id: z.string().min(1).regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().min(1),
  device: z.enum(Object.keys(DEVICES) as [keyof typeof DEVICES, ...(keyof typeof DEVICES)[]]),
  theme: z.enum(["light", "dark"]).optional(),
  root: Element,
});
export type Screen = z.infer<typeof Screen>;

export const SCHEMA_VERSION = "0.1" as const;

export const Design = z.strictObject({
  version: z.literal(SCHEMA_VERSION),
  project: z.string().min(1),
  tokens: Tokens,
  screens: z.array(Screen).min(1),
  /** Résumé en langage naturel, régénéré à chaque sauvegarde pour Claude Code. */
  brief: z.string().optional(),
});
export type Design = z.infer<typeof Design>;
