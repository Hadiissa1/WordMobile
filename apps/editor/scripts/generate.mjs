// Écrit sur le disque le code que l'éditeur génère, pour le compiler vraiment.
//   node scripts/generate.mjs <react-native|flutter|swiftui|jetpack-compose> <dossier> [modèle...]
// SERVICES=postgresql,docker : ajoute le serveur, avec cette base et cet hébergement.
// Modèles : ceux de la page de démarrage, `shopyline` et `tout` (tous les
// éléments et réglages du format). Sans modèle : tous, un dossier chacun.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const [target, out, ...wanted] = process.argv.slice(2);
if (!["react-native", "flutter", "swiftui", "jetpack-compose"].includes(target) || !out) {
  console.error("usage : node scripts/generate.mjs <react-native|flutter|swiftui|jetpack-compose> <dossier> [modèle...]");
  process.exit(2);
}
const vite = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const { generateProject } = await vite.ssrLoadModule("/src/codegen/index.ts");
  const { withPhotos } = await vite.ssrLoadModule("/src/photos/export.ts");
  const { sampleUrl } = await vite.ssrLoadModule("/src/model/photos.ts");
  const { TEMPLATES } = await vite.ssrLoadModule("/src/model/templates/index.ts");
  const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
  const designs = {
    ...Object.fromEntries(TEMPLATES.map((t) => [t.id, t.make()])),
    shopyline: read("../../../examples/shopyline.wordmobile.json"),
    tout: read("../test/tout.wordmobile.json"),
  };
  const sample = async (name) => new Uint8Array(readFileSync(new URL(`../public${sampleUrl(name)}`, import.meta.url)));
  const [database, hosting] = (process.env.SERVICES ?? "").split(",");
  for (const id of wanted.length ? wanted : Object.keys(designs)) {
    if (!designs[id]) throw new Error(`modèle inconnu : ${id} (${Object.keys(designs).join(", ")})`);
    const project = await withPhotos(generateProject(hosting ? { ...designs[id], services: { database, hosting } } : designs[id], target), () => null, sample);
    for (const f of project.files) {
      const path = join(resolve(out), id, f.path);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, f.bytes ?? f.content);
    }
    console.log(`${id} : ${project.files.length} fichiers`);
  }
  // Pour vérifier sur un Mac que chaque icône existe chez Apple.
  if (target === "swiftui") {
    const { SYMBOLS } = await vite.ssrLoadModule("/src/codegen/swiftui.ts");
    writeFileSync(join(resolve(out), "_symboles.json"), JSON.stringify([...new Set(Object.values(SYMBOLS)), "circle"]));
  }
} finally {
  await vite.close();
}
