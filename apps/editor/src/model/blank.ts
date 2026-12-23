import { DEFAULT_MOTION, SCHEMA_VERSION } from "./motion";
import { PRESETS } from "./presets";
import type { Design, Screen } from "./types";
import type { DeviceId } from "./types";

/**
 * Un écran vide : une colonne qui remplit l'écran, avec une zone de
 * contenu défilante. Barre de titre et barre d'onglets se posent autour.
 */
export function blankScreen(id: string, name: string, device: DeviceId = "iphone-15"): Screen {
  return {
    id,
    name,
    device,
    root: {
      id: "page",
      type: "column",
      style: { bg: "color.background", height: "fill" },
      children: [{ id: "content", type: "column", scroll: true, gap: "space.3", style: { padding: "space.4", flex: 1 }, children: [] }],
    },
  };
}

/** Un design neuf : un écran vide, les tokens du préréglage « Minimal clair » et les rythmes d'animation par défaut. */
export function blankDesign(project = "Nouveau design", device: DeviceId = "iphone-15"): Design {
  return {
    version: SCHEMA_VERSION as Design["version"],
    project,
    tokens: { ...structuredClone(PRESETS[0].tokens), motion: structuredClone(DEFAULT_MOTION) },
    screens: [blankScreen("screen-1", "Écran 1", device)],
  };
}
