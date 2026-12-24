/**
 * Les fichiers des projets générés qui ne dépendent pas du design : de vrais
 * fichiers, dans kits/, lus ici comme du texte.
 */
const read = (files: Record<string, unknown>, root: string): Record<string, string> => Object.fromEntries(Object.entries(files).map(([path, text]) => [path.slice(path.indexOf(root) + root.length), text as string]));

export const reactNativeKit = read(
  import.meta.glob(["../../kits/react-native/**/*", "!**/node_modules/**", "!**/package-lock.json"], { query: "?raw", import: "default", eager: true }),
  "kits/react-native/",
);
export const serverKit = read(import.meta.glob("../../kits/server/**/*", { query: "?raw", import: "default", eager: true }), "kits/server/");
export const flutterKit = read(import.meta.glob(["../../kits/flutter/**/*", "!**/pubspec.lock"], { query: "?raw", import: "default", eager: true }), "kits/flutter/");
export const composeKit = read(import.meta.glob("../../kits/compose/**/*", { query: "?raw", import: "default", eager: true }), "kits/compose/");
export const swiftuiKit = read(import.meta.glob("../../kits/swiftui/**/*", { query: "?raw", import: "default", eager: true }), "kits/swiftui/");
