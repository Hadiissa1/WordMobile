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
  "invitation.created": "Invitation envoyée dans l'équipe",
  "invitation.accepted": "Une personne a rejoint l'équipe",
  "member.removed": "Une personne a été retirée de l'équipe",
};

/** Le nom du projet d'une ligne : celui du moment pour une création, sinon celui d'aujourd'hui. */
function projectOf(a: Activity, names: ReadonlyMap<string, string>): string {
  const d = a.details ?? {};
  const own = a.action === "project.renamed" ? d.to : a.action === "project.created" || a.action === "project.deleted" ? d.name : undefined;
  const name = typeof own === "string" ? own : a.target_id && names.get(a.target_id);
  return name ? `« ${name} »` : "un projet";
}

/** `null` : une ligne technique, sans intérêt ici. */
export function activityText(a: Activity, names: ReadonlyMap<string, string>): string | null {
  const text = PHRASES[a.action]?.replace("%", () => projectOf(a, names));
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
}

/** Les plus récentes d'abord ; la même ligne répétée à la suite (vingt photos) n'en fait qu'une. */
export function activityLines(entries: readonly Activity[], names: ReadonlyMap<string, string>): { id: number; at: string; text: string; times: number }[] {
  const lines: { id: number; at: string; text: string; times: number }[] = [];
  for (const a of [...entries].sort((x, y) => Date.parse(y.at) - Date.parse(x.at))) {
    const text = activityText(a, names);
    if (!text) continue;
    const last = lines.at(-1);
    if (last?.text === text && last.at.slice(0, 10) === a.at.slice(0, 10)) last.times++;
    else lines.push({ id: a.id, at: a.at, text, times: 1 });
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
