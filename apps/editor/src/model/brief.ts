/**
 * Le message à donner à Claude Code pour appliquer le design. Il ne recopie
 * pas les écrans : Claude Code les lit par le serveur MCP (docs/18), ou dans
 * le fichier exporté quand le design n'est pas en ligne.
 */
import { screenLinks } from "./links";
import { countOpen } from "./notes";
import { STATE_NAMES } from "./states";
import { databaseOf, hostingOf } from "./services";
import { findTarget } from "./targets";
import type { Design } from "./types";

/** Nom de fichier sûr, tiré du nom du projet. */
export function fileName(design: Design): string {
  return `${design.project.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "") || "design"}.wordmobile.json`;
}

/** Une seule ligne : un nom ne doit pas pouvoir ajouter de consigne. */
const line = (s: string) => s.replace(/\s+/g, " ").trim();

export function briefText(design: Design, online: { projectName: string } | null): string {
  const target = findTarget(design.target);
  const notes = design.screens.reduce((n, s) => n + countOpen(s.root), 0);
  const source = online
    ? `Lis le projet « ${line(online.projectName)} » avec le serveur MCP « wordmobile » : list_screens, puis get_screen pour chaque écran.`
    : `Lis le fichier « ${fileName(design)} » que je te donne avec ce message (format WordMobile ${design.version}).`;
  const states = design.screens.some((s) => s.state);
  const screens = design.screens.map((s) => {
    if (s.state) return `  - état ${STATE_NAMES[s.state.kind]} de \`${s.state.of}\` : \`${s.id}\``;
    const to = [...new Set(screenLinks(s.root).flatMap((l) => (l.to === null ? [] : [design.screens.find((x) => x.id === l.to)?.name ?? l.to])))];
    return `- ${line(s.name)} (\`${s.id}\`)${to.length ? ` → ${to.map(line).join(", ")}` : ""}`;
  });
  return [
    `# Appliquer le design « ${line(design.project)} »`,
    "",
    source,
    "",
    target ? `Techno : ${target.name} (${target.language}).` : design.target ? `Techno : ${line(design.target)}.` : "Techno : celle de ce projet.",
    ...(design.services ? [`Base de données : ${databaseOf(design.services.database).name}. Hébergement du serveur : ${hostingOf(design.services.hosting).name}.`] : []),
    "",
    "## Écrans",
    ...screens,
    "",
    "## Consignes",
    "- Reprends les composants et le thème du projet quand ils existent.",
    "- Relie les tokens du design (couleurs, espaces, rayons, polices) au thème du projet, sans valeur en dur.",
    "- Garde les textes, l'ordre des éléments et les liens entre écrans.",
    ...(states ? ["- Un état (chargement, vide, erreur) s'affiche dans son écran, à la place du contenu : ce n'est pas une route de plus."] : []),
    ...(notes ? [`- Traite aussi ${notes > 1 ? `les ${notes} notes laissées` : "la note laissée"} sur les éléments.`] : []),
    "- Montre-moi les fichiers modifiés avant de continuer sur autre chose.",
    "",
  ].join("\n");
}
