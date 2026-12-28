/**
 * L'espace d'exemple (`/espace?exemple`) : un compte inventé, qui vit dans la
 * page et s'oublie en la rechargeant. Aucune demande ne part vers le serveur.
 */
import type { Activity, Me, Org, Project } from "../api/client";
import { Auth, type OAuthGrant } from "../auth/session";
import { TEMPLATES } from "../model/templates";
import type { Design } from "../model/types";
import type { AccountPageProps } from "./AccountPage";

class ExampleAuth extends Auth {
  private grants: OAuthGrant[];
  constructor(now: number) {
    super({ providers: [] });
    this.grants = [{ clientId: "claude", name: "Claude", scopes: [], grantedAt: new Date(now - 3 * 86_400_000).toISOString() }];
  }
  override get session() {
    return { kind: "supabase" as const, label: "camille@exemple.fr" };
  }
  override restore() {
    return Promise.resolve(this.session);
  }
  override accessToken() {
    return Promise.resolve(null);
  }
  override oauthGrants() {
    return Promise.resolve([...this.grants]);
  }
  override oauthRevoke(clientId: string) {
    this.grants = this.grants.filter((g) => g.clientId !== clientId);
    return Promise.resolve();
  }
  override signOut() {
    window.location.assign("/espace");
    return Promise.resolve();
  }
}

export function exampleAccount(now = Date.now()): AccountPageProps {
  const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
  let me: Me = { id: "moi", display_name: "Camille", email: "camille@exemple.fr", auth: "oidc" };
  const org: Org = { id: "equipe", name: "Mon équipe", role: "owner" };
  const designs = new Map<string, Design>();
  let projects: Project[] = [
    { model: "ecommerce", name: "Boutique Horizon", hours: 0.4 },
    { model: "food", name: "Livraison du quartier", hours: 5 },
    { model: "travel", name: "Carnet de voyage", hours: 30 },
    { model: "saas", name: "Suivi des ventes", hours: 200 },
  ].flatMap(({ model, name, hours }) => {
    const design = TEMPLATES.find((t) => t.id === model)?.make("iphone-15");
    if (!design) return [];
    designs.set(model, { ...design, project: name });
    return [{ id: model, org_id: org.id, name, updated_at: at(hours), design_revision: 1 }];
  });
  const line = (id: number, hours: number, action: string, target: string, details: Record<string, unknown> = {}): Activity => ({ id, at: at(hours), actor_id: me.id, org_id: org.id, action, target_type: "project", target_id: target, via: "oidc", details });
  const activity: Activity[] = [
    line(6, 0.4, "design.edited_by_app", "ecommerce"),
    line(5, 5, "project_photo.saved", "food"),
    line(4, 5.1, "project_photo.saved", "food"),
    line(3, 30, "phone_preview.opened", "travel"),
    line(2, 32, "project.created", "travel", { name: "Carnet de voyage" }),
    line(1, 200, "project.created", "saas", { name: "Suivi des ventes" }),
  ];
  const note = (action: string, target: string, name: string, more = {}) => activity.unshift({ ...line(activity.length + 1, 0, action, target, { name, ...more }), at: new Date().toISOString() });

  const answer = (method: string, path: string, body: Record<string, unknown>): unknown => {
    if (path === "/v1/me") return method === "PATCH" ? (me = { ...me, display_name: String(body.display_name) }) : me;
    if (path === "/v1/orgs") return [org];
    if (path === "/v1/me/audit") return [];
    if (path.endsWith("/audit")) return activity;
    if (path === `/v1/orgs/${org.id}/projects`) {
      if (method === "GET") return { items: projects, next: null };
      const made: Project = { id: `copie-${activity.length}`, org_id: org.id, name: String(body.name), updated_at: new Date().toISOString(), design_revision: null };
      projects = [made, ...projects];
      note("project.created", made.id, made.name);
      return made;
    }
    const [, id, rest] = /^\/v1\/projects\/([^/]+)(?:\/(.+))?$/.exec(path) ?? [];
    const project = projects.find((p) => p.id === id);
    if (!project) return undefined;
    const change = (patch: Partial<Project>) => {
      const next = { ...project, ...patch, updated_at: new Date().toISOString() };
      projects = projects.map((p) => (p.id === id ? next : p));
      return next;
    };
    if (rest === "design" && method === "GET") return designs.has(id) ? { project_id: id, revision: project.design_revision, updated_at: project.updated_at, document: designs.get(id) } : undefined;
    if (rest === "design") {
      designs.set(id, body as unknown as Design);
      return { project_id: id, revision: change({ design_revision: (project.design_revision ?? 0) + 1 }).design_revision };
    }
    if (rest === "code") return { code: {} };
    if (rest === "photos") return { items: [] };
    if (rest === "sample-data") return undefined;
    if (method === "PATCH") {
      note("project.renamed", id, "", { to: body.name });
      return change({ name: String(body.name) });
    }
    if (method === "DELETE") {
      note("project.deleted", id, project.name);
      projects = projects.filter((p) => p.id !== id);
      return null;
    }
    return project;
  };

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const { pathname } = new URL(String(input));
    const found = answer(init?.method ?? "GET", pathname, typeof init?.body === "string" ? JSON.parse(init.body) : {});
    if (found !== undefined) return new Response(JSON.stringify(found), { status: 200 });
    const code = pathname.endsWith("/sample-data") ? "no_sample_data" : pathname.endsWith("/design") ? "no_design" : "not_found";
    return new Response(JSON.stringify({ error: { code, message: "introuvable" } }), { status: 404 });
  };
  return { auth: new ExampleAuth(now), fetchImpl, example: true };
}
