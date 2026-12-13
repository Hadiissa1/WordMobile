/**
 * Types du format, repris du paquet de référence `@wordmobile/schema`
 * (types seulement : rien de Zod n'arrive dans le navigateur). Les règles,
 * elles, viennent du validateur Rust compilé en WebAssembly.
 */
export type { Design, Element, Container, Screen, Style, Tokens, ElementType } from "@wordmobile/schema";
import type { Element } from "@wordmobile/schema";

export type ContainerType = "column" | "row" | "card" | "list";
export const CONTAINER_TYPES: readonly ContainerType[] = ["column", "row", "card", "list"];

export type ElementOf<T extends Element["type"]> = Extract<Element, { type: T }>;

export function isContainer(el: Element): el is ElementOf<ContainerType> {
  return (CONTAINER_TYPES as readonly string[]).includes(el.type);
}

/** Tailles d'écran du format (mêmes valeurs que `DEVICES` du schéma). */
export const DEVICES = {
  "iphone-15": { label: "iPhone 15", width: 393, height: 852 },
  "pixel-8": { label: "Pixel 8", width: 412, height: 915 },
} as const;
export type DeviceId = keyof typeof DEVICES;
