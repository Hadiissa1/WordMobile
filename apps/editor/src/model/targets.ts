/**
 * Le langage du projet, choisi au démarrage et gardé dans le design
 * (`target`, format 0.2). `get_screen` s'en sert pour donner à Claude Code le
 * bon profil de cible sans qu'il ait à le demander.
 *
 * Chacune a un guide dans le catalogue (crates/profiles, docs/42). Une autre
 * techno est quand même transmise : Claude Code suit alors le guide ajouté par
 * l'équipe, sinon les conventions du projet.
 */
import catalog from "../../../../crates/profiles/catalog.json";
import type { DeviceId } from "./types";

export interface TargetChoice {
  /** Id de profil de cible, écrit dans le design. */
  id: string;
  name: string;
  language: string;
  /** Téléphones visés. */
  platforms: string;
  /** Appareil des écrans de départ. */
  device: DeviceId;
}

export const TARGETS: TargetChoice[] = [
  { id: "react-native", name: "React Native", language: "TypeScript", platforms: "Android et iOS", device: "iphone-15" },
  { id: "flutter", name: "Flutter", language: "Dart", platforms: "Android et iOS", device: "iphone-15" },
  { id: "jetpack-compose", name: "Jetpack Compose", language: "Kotlin", platforms: "Android", device: "pixel-8" },
  { id: "swiftui", name: "SwiftUI", language: "Swift", platforms: "iOS", device: "iphone-15" },
  { id: "kotlin-multiplatform", name: "Kotlin Multiplatform", language: "Kotlin", platforms: "Android et iOS", device: "pixel-8" },
  { id: "dotnet-maui", name: ".NET MAUI", language: "C#", platforms: "Android et iOS", device: "iphone-15" },
  { id: "ionic", name: "Ionic / Capacitor", language: "HTML, CSS et TypeScript", platforms: "Android et iOS", device: "iphone-15" },
];

export function findTarget(id: string | undefined): TargetChoice | undefined {
  return TARGETS.find((t) => t.id === id);
}

const TESTED = new Set(catalog.flatMap((e) => ("tested_in" in e ? [e.id] : [])));

/** Le guide de cette techno a déjà servi dans une vraie application. */
export function isTested(id: string): boolean {
  return TESTED.has(id);
}
