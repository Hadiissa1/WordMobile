/**
 * Le langage du projet, choisi au démarrage et gardé dans le design
 * (`target`, format 0.2). `get_screen` s'en sert pour donner à Claude Code le
 * bon profil de cible sans qu'il ait à le demander.
 *
 * `guide` : WordMobile a un profil de cible pour cette techno
 * (crates/profiles/targets). Sans profil, la techno est quand même transmise :
 * Claude Code suit alors les conventions du projet.
 */
import type { DeviceId } from "./types";

export interface TargetChoice {
  /** Id de profil de cible, écrit dans le design. */
  id: string;
  name: string;
  language: string;
  /** Téléphones visés. */
  platforms: string;
  guide: boolean;
  /** Appareil des écrans de départ. */
  device: DeviceId;
}

export const TARGETS: TargetChoice[] = [
  { id: "react-native", name: "React Native", language: "TypeScript", platforms: "Android et iOS", guide: true, device: "iphone-15" },
  { id: "flutter", name: "Flutter", language: "Dart", platforms: "Android et iOS", guide: true, device: "iphone-15" },
  { id: "jetpack-compose", name: "Jetpack Compose", language: "Kotlin", platforms: "Android", guide: false, device: "pixel-8" },
  { id: "swiftui", name: "SwiftUI", language: "Swift", platforms: "iOS", guide: false, device: "iphone-15" },
  { id: "kotlin-multiplatform", name: "Kotlin Multiplatform", language: "Kotlin", platforms: "Android et iOS", guide: false, device: "pixel-8" },
  { id: "dotnet-maui", name: ".NET MAUI", language: "C#", platforms: "Android et iOS", guide: false, device: "iphone-15" },
  { id: "ionic", name: "Ionic / Capacitor", language: "HTML, CSS et TypeScript", platforms: "Android et iOS", guide: false, device: "iphone-15" },
];

export function findTarget(id: string | undefined): TargetChoice | undefined {
  return TARGETS.find((t) => t.id === id);
}
