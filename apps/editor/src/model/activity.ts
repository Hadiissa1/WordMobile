/** Le journal du serveur, en phrases simples. */
import type { Activity } from "../api/client";

/** `%` : le nom du projet. */
const PHRASES: Record<string, string> = {
  "project.created": "Projet % créé",
  "project.renamed": "Projet renommé en %",
  "project.deleted": "Projet % supprimé",
  "design.edited_by_app": "% modifié par une application reliée",
  "ai.requested": "Demande à l'IA dans %",
  "project_code.saved": "Code modifié dans %",
  "project_photo.saved": "Photo ajoutée dans %",
  "project_photo.deleted": "Photo retirée de %",
  "project_profile.pushed": "Thème du vrai projet reçu dans %",
  "sample_data.pushed": "Exemples de données reçus dans %",
  "screen_capture.pushed": "Capture d'écran reçue dans %",
  "screen_contract.validated": "Écran validé dans %",
  "phone_preview.opened": "Aperçu sur téléphone ouvert pour %",
  "session.revoked_all": "Tous les appareils ont été déconnectés",
  "token.created": "Jeton d'accès créé",
  "token.revoked": "Jeton d'accès retiré",
  "github.linked": "Compte GitHub relié",
  "github.unlinked": "Compte GitHub retiré",
  "project.moved": "Projet % retiré de l'équipe",
  "org.created": "Équipe créée",
  "org.renamed": "Équipe renommée",
  "invitation.created": "Lien d'invitation créé",
  "invitation.revoked": "Lien d'invitation annulé",
  "invitation.accepted": "Une personne a rejoint l'équipe",
  "member.role_changed": "Droits d'une personne changés",
  "member.removed": "Une personne a été retirée de l'équipe",
  "member.left": "Une personne a quitté l'équipe",
};

/** Le nom du projet d'une ligne : celui du moment pour une création, sinon celui d'aujourd'hui. */
function projectOf(a: Activity, names: ReadonlyMap<string, string>): string {
  const d = a.details ?? {};
  const own = a.action === "project.renamed" ? d.to : ["project.created", "project.deleted", "project.moved"].includes(a.action) ? d.name : undefined;
  const name = typeof own === "string" ? own : a.target_id && names.get(a.target_id);
  return name ? `« ${name} »` : "un projet";
}

/** `null` : une ligne technique, sans intérêt ici. */
export function activityText(a: Activity, names: ReadonlyMap<string, string>): string | null {
  const phrase = a.action === "project.moved" && a.details?.way === "in" ? "Projet % ajouté à l'équipe" : PHRASES[a.action];
  const text = phrase?.split("%").join(projectOf(a, names));
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
}

export interface ActivityLine {
  id: number;
  at: string;
  text: string;
  times: number;
  /** Qui l'a fait, si son nom est connu. */
  who?: string;
}
/**
 * Les plus récentes d'abord ; la même ligne répétée à la suite (vingt photos)
 * n'en fait qu'une. `people` : les noms à montrer, quand on est plusieurs.
 */
export function activityLines(entries: readonly Activity[], names: ReadonlyMap<string, string>, people: ReadonlyMap<string, string> = new Map()): ActivityLine[] {
  const lines: ActivityLine[] = [];
  for (const a of [...entries].sort((x, y) => Date.parse(y.at) - Date.parse(x.at))) {
    const text = activityText(a, names);
    if (!text) continue;
    const who = a.actor_id ? people.get(a.actor_id) : undefined;
    const last = lines.at(-1);
    if (last?.text === text && last.who === who && last.at.slice(0, 10) === a.at.slice(0, 10)) last.times++;
    else lines.push({ id: a.id, at: a.at, text, times: 1, ...(who ? { who } : {}) });
  }
  return lines;
}

const DAY = 86_400_000;
/** « à l'instant », « il y a 5 min », « hier », puis la date. */
export function ago(at: string, now = Date.now()): string {
  const then = Date.parse(at);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  if (then >= midnight) return `il y a ${Math.floor(minutes / 60)} h`;
  if (then >= midnight - DAY) return "hier";
  const year = new Date(then).getFullYear() === new Date(now).getFullYear() ? undefined : "numeric";
  return `le ${new Date(then).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year })}`;
}
