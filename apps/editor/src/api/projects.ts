/** Ce que l'espace client fait d'un projet entier : le renommer, le copier. */
import type { Design } from "../model/types";
import { readPhoto } from "../photos/online";
import type { ApiClient, Project } from "./client";

const MAX_NAME = 200;

/** Renomme le projet, et le titre de son design s'il portait le même nom. */
export async function renameProject(api: ApiClient, p: Project, name: string): Promise<Project> {
  const renamed = await api.renameProject(p.id, name);
  const stored = await api.getDesign(p.id).catch(() => null);
  if (stored?.document.project !== p.name) return renamed;
  // Le projet a déjà son nouveau nom : un design enregistré au même moment garde seulement l'ancien titre.
  return api.saveDesign(p.id, { ...stored.document, project: name }, stored.revision).then(
    (saved) => ({ ...renamed, design_revision: saved.revision }),
    () => renamed,
  );
}

/** Copie l'application entière : écrans, code écrit à la main, exemples de données, photos. L'historique reste à l'original. `orgId` : l'équipe qui reçoit la copie. */
export async function copyProject(api: ApiClient, p: Project, orgId = p.org_id): Promise<Project> {
  const [stored, code, samples, photos] = await Promise.all([api.getDesign(p.id), api.getCode(p.id), api.getSampleData(p.id), api.photos(p.id)]);
  const suffix = " (copie)";
  const name = p.name.slice(0, MAX_NAME - suffix.length) + suffix;
  const copy = await api.createProject(orgId, name);
  try {
    if (!stored) return copy;
    const document: Design = stored.document.project === p.name ? { ...stored.document, project: name } : stored.document;
    const saved = await api.saveDesign(copy.id, document, null);
    if (Object.keys(code).length) await api.saveCode(copy.id, code, saved.revision);
    if (samples) await api.saveSampleData(copy.id, samples.data);
    for (const about of photos) await api.savePhoto(copy.id, await readPhoto(await api.photo(p.id, about.name), about));
    return { ...copy, design_revision: saved.revision };
  } catch (e) {
    // Une copie à moitié faite tromperait : on la retire.
    await api.deleteProject(copy.id).catch(() => undefined);
    throw e;
  }
}
