import { z } from "zod";
import { Element } from "./elements.js";
import { Tokens } from "./tokens.js";

export const DEVICES = {
  "iphone-15": { width: 393, height: 852 },
  "pixel-8": { width: 412, height: 915 },
} as const;

const ScreenId = z.string().min(1).regex(/^[A-Za-z0-9_-]+$/);

export const STATE_KINDS = ["loading", "empty", "error"] as const;
/** L'écran est un état d'un autre (étape 14, format 0.2), pas une page de plus. */
export const ScreenState = z.strictObject({ of: ScreenId, kind: z.enum(STATE_KINDS) });
export type ScreenState = z.infer<typeof ScreenState>;

export const Screen = z.strictObject({
  id: ScreenId,
  name: z.string().min(1),
  device: z.enum(Object.keys(DEVICES) as [keyof typeof DEVICES, ...(keyof typeof DEVICES)[]]),
  theme: z.enum(["light", "dark"]).optional(),
  state: ScreenState.optional(),
  root: Element,
});
export type Screen = z.infer<typeof Screen>;

/** Version actuelle, celle qu'écrivent l'éditeur et l'IA. */
export const SCHEMA_VERSION = "0.2" as const;
/** Versions lues : une 0.1 reste valide, sans les champs ajoutés par la 0.2 (animations, notes, liens, états). */
export const SUPPORTED_VERSIONS = ["0.1", "0.2"] as const;

/** Passe un design 0.1 en 0.2 : seul le numéro change (la 0.2 n'ajoute que des champs facultatifs). */
export function upgradeDesign<T extends { version: string }>(design: T): T {
  return design.version === "0.1" ? { ...design, version: SCHEMA_VERSION } : design;
}

/** Base de données et hébergement du serveur écrit avec l'application (format 0.2). */
export const Services = z.strictObject({
  /** Toutes parlent PostgreSQL : « postgresql » est la vôtre, où qu'elle soit. */
  database: z.enum(["postgresql", "supabase", "neon"]),
  hosting: z.enum(["docker", "vercel", "cloudflare", "render"]),
});
export type Services = z.infer<typeof Services>;

export const Design = z.strictObject({
  version: z.enum(SUPPORTED_VERSIONS),
  project: z.string().min(1),
  tokens: Tokens,
  screens: z.array(Screen).min(1),
  /** Résumé en langage naturel, régénéré à chaque sauvegarde pour Claude Code. */
  brief: z.string().optional(),
  /** Techno du projet, choisie au démarrage (format 0.2), ex. "react-native". Même forme que l'id d'un profil de cible. */
  target: z
    .string()
    .regex(/^[a-z][a-z0-9-]{1,39}$/, "techno : minuscules, chiffres et tirets (2 à 40), commence par une lettre")
    .optional(),
  services: Services.optional(),
});
export type Design = z.infer<typeof Design>;
