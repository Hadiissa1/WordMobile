import type { Design } from "../model/types";
import type { CodeTarget, GeneratedProject } from "./common";
import { CODE_TARGETS } from "./common";
import { composeProject } from "./compose";
import { flutterProject } from "./flutter";
import { reactNativeProject } from "./reactNative";
import { serverFiles } from "./server";
import { swiftuiProject } from "./swiftui";

export { CODE_TARGETS, type CodeFile, type CodeTarget, type GeneratedProject } from "./common";

/** L'application, et son serveur dans `server/` si une base et un hébergement sont choisis. */
export function generateProject(design: Design, target: CodeTarget): GeneratedProject {
  const app = appProject(design, target);
  return design.services ? { ...app, files: [...app.files, ...serverFiles(design, design.services, app)] } : app;
}

function appProject(design: Design, target: CodeTarget): GeneratedProject {
  switch (target) {
    case "react-native":
      return reactNativeProject(design);
    case "flutter":
      return flutterProject(design);
    case "swiftui":
      return swiftuiProject(design);
    case "jetpack-compose":
      return composeProject(design);
  }
}
/** La techno du projet, si WordMobile sait écrire son code. Sans choix : React Native. */
export function codeTargetOf(target: string | undefined): CodeTarget | null {
  if (!target) return "react-native";
  return CODE_TARGETS.find((t) => t.id === target)?.id ?? null;
}
