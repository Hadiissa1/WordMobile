import type { Design } from "../model/types";
import type { CodeTarget, GeneratedProject } from "./common";
import { flutterProject } from "./flutter";
import { reactNativeProject } from "./reactNative";

export { CODE_TARGETS, type CodeFile, type CodeTarget, type GeneratedProject } from "./common";

export function generateProject(design: Design, target: CodeTarget): GeneratedProject {
  return target === "flutter" ? flutterProject(design) : reactNativeProject(design);
}
/** La techno du projet, si WordMobile sait écrire son code. Sans choix : React Native. */
export function codeTargetOf(target: string | undefined): CodeTarget | null {
  if (!target) return "react-native";
  return target === "react-native" || target === "flutter" ? target : null;
}
