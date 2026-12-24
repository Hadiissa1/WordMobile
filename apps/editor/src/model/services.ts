/**
 * La base de données et l'hébergement de l'application (`services`, format 0.2).
 * Avec eux, le code généré a un serveur (src/codegen/server.ts). Le design garde
 * seulement les noms : aucune adresse ni aucun mot de passe. Voir docs/50.
 */
import type { Services } from "@wordmobile/schema";

export type { Services } from "@wordmobile/schema";

export interface ServiceChoice<T extends string> {
  id: T;
  name: string;
  hint: string;
}

export const DATABASES: ServiceChoice<Services["database"]>[] = [
  { id: "postgresql", name: "PostgreSQL", hint: "La vôtre : sur votre ordinateur, votre serveur ou chez l'hébergeur de votre choix." },
  { id: "supabase", name: "Supabase", hint: "PostgreSQL en ligne, avec un tableau de bord pour voir et modifier les données." },
  { id: "neon", name: "Neon", hint: "PostgreSQL en ligne, qui se met en veille quand personne ne s'en sert." },
];

export const HOSTINGS: ServiceChoice<Services["hosting"]>[] = [
  { id: "vercel", name: "Vercel", hint: "Le serveur s'allume à chaque demande." },
  { id: "cloudflare", name: "Cloudflare Workers", hint: "Le serveur tourne près de chaque client, et Hyperdrive le relie à la base." },
  { id: "render", name: "Render", hint: "Un serveur toujours prêt, ou en veille avec l'offre gratuite." },
  { id: "docker", name: "Docker", hint: "Sur votre ordinateur ou votre propre serveur." },
];

/** Cloudflare et Vercel ne peuvent pas joindre une base restée sur un ordinateur. */
export const needsOnlineDatabase = ({ database, hosting }: Services): boolean => database === "postgresql" && hosting !== "docker";

export const databaseOf = (id: Services["database"]) => DATABASES.find((d) => d.id === id)!;
export const hostingOf = (id: Services["hosting"]) => HOSTINGS.find((h) => h.id === id)!;
