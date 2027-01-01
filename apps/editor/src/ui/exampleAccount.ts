/**
 * L'espace d'exemple (`/espace?exemple`) : un compte inventé, qui vit dans la
 * page et s'oublie en la rechargeant. Aucune demande ne part vers le serveur.
 */
import type { Activity, Invitation, Me, Member, Org, Project, Role } from "../api/client";
import { Auth, type OAuthGrant } from "../auth/session";
import { TEMPLATES } from "../model/templates";
import type { Design } from "../model/types";
import type { AccountPageProps } from "./AccountPage";

class ExampleAuth extends Auth {
  private grants: OAuthGrant[];
  constructor(now: number) {
    super({ providers: [], emailCode: false });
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
  let orgs: Org[] = [org, { id: "voyage", name: "Carnet de voyage", role: "owner" }];
  const person = (id: string, name: string, role: Role): Member => ({ user_id: id, display_name: name, role, joined_at: at(24) });
  const members = new Map<string, Member[]>([
    [org.id, [person("moi", "Camille", "owner")]],
    ["voyage", [person("moi", "Camille", "owner"), person("nour", "Nour", "editor"), person("sacha", "Sacha", "viewer")]],
  ]);
  let invitations: Invitation[] = [];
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
    return [{ id: model, org_id: model === "travel" ? "voyage" : org.id, name, updated_at: at(hours), design_revision: 1 }];
  });
  const line = (id: number, hours: number, action: string, target: string, details: Record<string, unknown> = {}): Activity => ({ id, at: at(hours), actor_id: me.id, org_id: target === "travel" ? "voyage" : org.id, action, target_type: "project", target_id: target, via: "oidc", details });
  const activity: Activity[] = [
    line(6, 0.4, "design.edited_by_app", "ecommerce"),
    line(5, 5, "project_photo.saved", "food"),
    line(4, 5.1, "project_photo.saved", "food"),
    { ...line(3, 30, "project_photo.saved", "travel"), actor_id: "nour" },
    line(2, 32, "project.created", "travel", { name: "Carnet de voyage" }),
    line(1, 200, "project.created", "saas", { name: "Suivi des ventes" }),
  ];
  const note = (action: string, target: string, name: string, more = {}) => activity.unshift({ ...line(activity.length + 1, 0, action, target, { name, ...more }), at: new Date().toISOString() });

  const answer = (method: string, path: string, body: Record<string, unknown>): unknown => {
    if (path === "/v1/me") return method === "PATCH" ? (me = { ...me, display_name: String(body.display_name) }) : me;
    if (path === "/v1/orgs") return orgs.map((o) => ({ ...o, members: members.get(o.id)?.length }));
    if (path === "/v1/me/audit") return [];
    // L'invitation reçue : une autre équipe inventée, qui apparaît une fois acceptée.
    const guest = { id: "cafe", name: "Café du port", role: "editor" as const };
    if (path === "/v1/invitations/look") return { org_id: guest.id, team: guest.name, role: guest.role, invited_by: "Nour", projects: [guest.name], project_count: 1, already_member: orgs.some((o) => o.id === guest.id) };
    if (path === "/v1/invitations/accept") {
      const design = TEMPLATES.find((t) => t.id === "food")!.make("iphone-15");
      orgs = [...orgs, guest];
      members.set(guest.id, [person("nour", "Nour", "owner"), person("moi", me.display_name, "editor")]);
      designs.set(guest.id, { ...design, project: guest.name });
      projects = [{ id: guest.id, org_id: guest.id, name: guest.name, updated_at: new Date().toISOString(), design_revision: 1 }, ...projects];
      return { org_id: guest.id, role: guest.role };
    }
    const team = orgs.find((o) => path === `/v1/orgs/${o.id}` || path.startsWith(`/v1/orgs/${o.id}/`));
    if (team) {
      const [what, who] = path.split("/").slice(4);
      const people = members.get(team.id) ?? [];
      if (what === "audit") return activity.filter((a) => a.org_id === team.id);
      if (what === "members" && method === "GET") return people;
      if (what === "members") {
        const changed = people.map((m) => (m.user_id === who && body.role ? { ...m, role: body.role as Role } : m));
        members.set(team.id, method === "DELETE" ? people.filter((m) => m.user_id !== who) : changed);
        return method === "DELETE" ? null : changed.find((m) => m.user_id === who);
      }
      if (what === "invitations" && method === "GET") return invitations.filter((i) => i.org_id === team.id);
      if (what === "invitations" && method === "POST") {
        const made: Invitation = { id: `lien-${Date.now()}`, org_id: team.id, role: body.role as Role, email: (body.email as string) ?? null, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString() };
        invitations = [made, ...invitations];
        return { ...made, token: `wmi_${"exemple".repeat(7).slice(0, 43)}` };
      }
      if (what === "invitations") {
        invitations = invitations.filter((i) => i.id !== who);
        return null;
      }
      if (!what) {
        orgs = method === "DELETE" ? orgs.filter((o) => o !== team) : orgs.map((o) => (o === team ? { ...o, name: String(body.name) } : o));
        return method === "DELETE" ? null : team;
      }
    }
    if (team && path.endsWith("/projects")) {
      if (method === "GET") return { items: projects.filter((p) => p.org_id === team.id), next: null };
      const made: Project = { id: `copie-${activity.length}`, org_id: team.id, name: String(body.name), updated_at: new Date().toISOString(), design_revision: null };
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
    if (rest === "move") {
      let to = body.org_id as string | undefined;
      if (!to) {
        to = `equipe-${id}`;
        orgs = [...orgs, { id: to, name: project.name, role: "owner" }];
        members.set(to, [person("moi", me.display_name, "owner")]);
      }
      projects = projects.map((p) => (p.id === id ? { ...p, org_id: to } : p));
      return { ...project, org_id: to };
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
