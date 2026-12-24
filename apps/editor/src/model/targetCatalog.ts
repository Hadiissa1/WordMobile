/**
 * Le catalogue des guides de techno (étape 21, docs/42). Un guide (« profil de
 * cible ») dit à Claude Code comment chaque élément du design s'écrit dans une
 * techno. Ceux de WordMobile sont les fichiers de `crates/profiles/targets`,
 * les mêmes que ceux du serveur ; une équipe peut ajouter les siens.
 *
 * Un guide est du texte à lire : rien n'y est exécuté ni interprété.
 */
import type { Org, TeamTarget } from "../api/client";
import type { Element } from "./types";

/** Les parties d'un guide que l'éditeur montre. */
export interface TargetProfile {
  id: string;
  name: string;
  version: string;
  language: string;
  min_version: string;
  elements: Record<string, { use: string; notes: string }>;
  motion: { library: string };
  navigation: { library: string };
  limits: { topic: string; workaround: string }[];
  accessibility: string[];
  docs: string[];
}

/** Un guide d'équipe, avec l'équipe qui l'a ajouté. */
export interface TeamGuide {
  org: Org;
  stored: TeamTarget;
}

/** Un guide enregistré par une version plus ancienne peut ne plus avoir cette forme : on l'ignore, comme le serveur. */
export function isReadable(p: Partial<TargetProfile> | undefined): p is TargetProfile {
  return !!p && [p.id, p.name, p.version, p.language, p.min_version, p.motion?.library, p.navigation?.library].every((s) => typeof s === "string") && !!p.elements && [p.limits, p.accessibility, p.docs].every(Array.isArray);
}

const FILES = import.meta.glob<string>("../../../../crates/profiles/targets/*.json", { query: "?raw", import: "default" });

/** Le fichier d'un guide de WordMobile, tel quel. Chargé seulement à la demande. */
export function guideFile(id: string): Promise<string> {
  const load = FILES[`../../../../crates/profiles/targets/${id}.json`];
  return load ? load() : Promise.reject(new Error(`guide absent : ${id}`));
}

export const guideIds = (): string[] => Object.keys(FILES).map((path) => path.replace(/^.*\/|\.json$/g, ""));

export const ELEMENT_NAMES: Record<Element["type"], string> = {
  column: "Colonne",
  row: "Ligne",
  card: "Carte",
  list: "Liste",
  text: "Texte",
  button: "Bouton",
  input: "Champ de saisie",
  image: "Image",
  icon: "Icône",
  header: "En-tête",
  tabbar: "Barre d'onglets",
  drawing: "Dessin 2D",
  scene: "Scène 3D",
  chart: "Graphique",
  table: "Tableau",
  diagram: "Diagramme",
};

/** À donner à Claude Code pour écrire le guide d'une techno absente. */
export function guidePrompt(techno: string): string {
  const name = techno.replace(/\s+/g, " ").trim() || "[nom de la techno]";
  return [
    `Écris un guide de techno WordMobile pour ${name}.`,
    "",
    "Pars du fichier react-native.json que je te donne avec ce message : c'est un guide complet, pour React Native.",
    `- Garde exactement les mêmes clés, sans en ajouter ni en retirer, et remplace chaque texte par son équivalent pour ${name}.`,
    "- id : un nouveau nom court, en minuscules, chiffres et tirets. version : 1.0.0. format : ne change pas.",
    "- detect : un fichier à la racine d'un projet de cette techno, et un texte qu'il contient toujours.",
    "- Vérifie chaque composant et chaque réglage dans la documentation officielle. Cite ses pages dans docs, en https://.",
    "- Ce que la techno ne sait pas faire directement va dans limits, avec quoi faire à la place. N'invente aucun composant.",
    "- Textes courts, en français, de 2000 caractères au plus. Rends un seul fichier JSON de 64 Ko au plus.",
    "",
  ].join("\n");
}
