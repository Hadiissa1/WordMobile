/**
 * Client de l'API WordMobile (serveur Rust, docs/15).
 *
 * Le jeton part dans `Authorization` ; aucun cookie n'est envoyé
 * (`credentials: "omit"`). Les erreurs du serveur gardent leur `code`
 * stable pour que l'éditeur réagisse au bon cas (conflit, design refusé...).
 */
import type { ContractZone } from "@wordmobile/contract";
import type { Decision } from "../model/taste";
import type { Design } from "../model/types";
import type { TargetProfile } from "../model/targetCatalog";
import type { StoredProjectProfile } from "../model/project";
import { editedCode, type EditedCode } from "../codegen/merge";
import type { Photo } from "../photos/folder";
import type { SampleData, StoredSampleData } from "../model/samples";
import type { Issue } from "../validator";

export interface Me {
  id: string;
  display_name: string;
  email?: string | null;
  auth: "oidc" | "api_token";
}
export interface Org {
  id: string;
  name: string;
  role: Role;
  /** Nombre de membres, soi compris. */
  members?: number;
}
export type Role = "owner" | "editor" | "viewer";
export interface Member {
  user_id: string;
  display_name: string;
  role: Role;
  joined_at: string;
}
/** Une invitation en attente ; le lien entier n'est donné qu'à sa création. */
export interface Invitation {
  id: string;
  org_id: string;
  role: Role;
  email: string | null;
  created_at: string;
  expires_at: string;
}
/** Ce qu'un lien d'invitation propose. */
export interface InvitationLook {
  org_id: string;
  team: string;
  role: Role;
  invited_by: string | null;
  /** Les cinq derniers projets de l'équipe, au plus. */
  projects: string[];
  project_count: number;
  already_member: boolean;
}
export interface Project {
  id: string;
  org_id: string;
  name: string;
  updated_at: string;
  design_revision: number | null;
  /** Le rôle de la personne connectée. */
  role?: Role;
}
/** Le lien permanent avec GitHub (docs/48). */
export interface GitHubLinkStatus {
  /** Faux : ce serveur n'a pas de GitHub App. */
  available: boolean;
  linked: { login: string; linked_at: string } | null;
  /** Où choisir ses dépôts, sur GitHub. */
  choose_url: string | null;
}
/** Une ligne du journal : qui a fait quoi, sur quoi. */
export interface Activity {
  id: number;
  at: string;
  actor_id: string | null;
  org_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  via: string;
  details: Record<string, unknown> | null;
}
export interface Page<T> {
  items: T[];
  next: string | null;
}
export interface StoredDesign {
  project_id: string;
  revision: number;
  updated_at: string;
  document: Design;
}
export interface Saved {
  project_id: string;
  revision: number;
  updated_at: string;
}

/** Étape 4 : demandes à l'IA. */
export type AiKind = "generate" | "restyle" | "edit" | "insert" | "recreate" | "import";
/** Où ajouter : dans un conteneur, après un de ses enfants (en premier si absent). */
export interface AiPlace {
  parent_id: string;
  after_id?: string;
  /** Taille de la zone entourée, en points. */
  width?: number;
  height?: number;
}
export interface AiJobRequest {
  kind: AiKind;
  prompt: string;
  /** Tokens + l'écran ouvert (un seul écran). */
  design: Design;
  element_id?: string;
  /** Seulement pour un ajout. */
  place?: AiPlace;
  /** Capture à recréer, seulement pour `recreate` : PNG en base64. */
  image?: string;
  /** Prompt trouvé ailleurs, seulement pour `import`. */
  imported?: string;
  other_screen_ids?: string[];
  /** `false` : sans la mémoire du style. */
  style_memory?: boolean;
}
export interface AiChange {
  id?: string;
  why: string;
}
export interface AiProposal {
  /** Tokens ajoutés (seulement les nouveaux). */
  tokens: Partial<Record<"color" | "radius" | "motion", Record<string, unknown>>> & { font?: { variants?: Record<string, unknown> }; dark?: { color?: Record<string, string> } };
  screen?: Design["screens"][number];
  screen_id?: string;
  element?: Design["screens"][number]["root"];
  /** Présent : `element` est nouveau et va à cette place. */
  place?: AiPlace;
  changes: AiChange[];
}
export interface AiJob {
  id: string;
  project_id: string;
  kind: AiKind;
  status: "queued" | "running" | "done" | "failed";
  result?: AiProposal;
  error?: { code: string; message: string; issues: Issue[] };
  usage?: { model: string; input_tokens: number; output_tokens: number };
}
export interface AiUsage {
  enabled: boolean;
  model?: string;
  used_today?: number;
  daily_limit?: number;
  available?: boolean;
}

/** Étape 15 : un goût retenu par la mémoire du style. */
export interface StylePreference {
  family: string;
  trait: string;
  /** Faux : à éviter. */
  likes: boolean;
  accepted: number;
  refused: number;
  text: string;
}
export interface StyleMemory {
  preferences: StylePreference[];
  /** Nombre de propositions relues. */
  reviews: number;
}

/** Étape 21 : le guide d'une techno, ajouté par une équipe. */
export interface TeamTarget {
  target: string;
  revision: number;
  updated_at: string;
  profile: TargetProfile;
}

/** Une photo du projet, sans son image. */
export interface PhotoInfo {
  name: string;
  width: number;
  height: number;
  size_bytes: number;
  sha256: string;
}

/** Étape 7 : capture de l'écran réel envoyée par Claude Code. */
export interface CaptureInfo {
  screen_id: string;
  theme: "light" | "dark";
  width: number;
  height: number;
  size_bytes: number;
  design_revision: number;
  uploaded_at: string;
}

/** Étape 20 : un écran validé, sans son image de référence. */
export interface ContractInfo {
  screen_id: string;
  theme: "light" | "dark";
  file: string;
  sha256: string;
  width: number;
  height: number;
  /** Zones à ne pas comparer, en pixels de la référence. */
  ignore: ContractZone[];
  /** `uploaded_at` de la capture devenue référence. */
  capture_at: string;
  validated_at: string;
  design_changed: boolean;
}

/** Étape 8 : une révision enregistrée du design. */
export interface VersionInfo {
  revision: number;
  /** Nom de l'auteur, s'il est encore visible. */
  author: string | null;
  created_at: string;
  /** Version nommée : gardée tant qu'elle a ce nom. */
  label: string | null;
}
/** Étape 8 : une variante d'un écran, rangée à côté du design. */
export interface VariantInfo {
  id: string;
  screen_id: string;
  name: string;
  author: string | null;
  created_at: string;
}

/** Étape 11 : ce que l'éditeur envoie au téléphone. */
export interface PreviewShown {
  document: Design;
  screen_id: string;
  theme: "light" | "dark";
}
export interface PreviewStatus {
  id: string;
  revision: number;
  expires_at: string;
  /** Un téléphone regarde en ce moment. */
  watching: boolean;
  /** Le téléphone peut envoyer des demandes à l'IA (étape 18). */
  accepts_requests: boolean;
  /** Demande du téléphone à prendre. */
  request: PhoneRequest | null;
}
/** `undo` : retirer ce que la demande d'avant a changé. */
export type PhoneRequestKind = "edit" | "generate" | "undo";
export interface PhoneRequest {
  id: string;
  kind: PhoneRequestKind;
  prompt: string;
  /** Écran affiché sur le téléphone. */
  screen_id: string;
}
/** Ce que lit le téléphone ; `document` absent : rien de nouveau. */
export interface PreviewWatched extends Omit<PreviewShown, "document"> {
  revision: number;
  document?: Design;
  expires_at: string;
  accepts_requests: boolean;
  /** Dernière demande envoyée par ce lien. */
  request_id: string | null;
  request_status: "sent" | "working" | "done" | "failed" | null;
  request_message: string | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues: Issue[] = [],
    readonly currentRevision?: number,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** Corps JSON d'une réponse ; `null` s'il est vide ou illisible. */
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export type TokenSource = () => Promise<string | null>;

export class ApiClient {
  constructor(
    readonly baseUrl: string,
    private token: TokenSource,
    private fetchImpl: typeof fetch = (...a) => fetch(...a),
  ) {}

  /** Envoie une requête ; toute réponse d'erreur devient une `ApiError`. */
  private async send(method: string, path: string, opts: { body?: unknown; ifMatch?: number; image?: { type: string; bytes: Uint8Array<ArrayBuffer> } }): Promise<Response> {
    const headers: Record<string, string> = { Accept: "application/json" };
    const token = await this.token();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.image) headers["Content-Type"] = opts.image.type;
    if (opts.ifMatch !== undefined) headers["If-Match"] = `"${opts.ifMatch}"`;
    let res: Response;
    try {
      res = await this.fetchImpl(new URL(path, this.baseUrl).toString(), {
        method,
        headers,
        body: opts.image ? opts.image.bytes : opts.body === undefined ? undefined : JSON.stringify(opts.body),
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
      });
    } catch {
      throw new ApiError(0, "network", "Serveur injoignable. Vérifiez l'adresse de l'API et votre connexion.");
    }
    if (!res.ok) {
      const err = (parse(await res.text()) as { error?: { code?: string; message?: string; issues?: Issue[]; current_revision?: number } } | null)?.error;
      const retry = Number(res.headers.get("Retry-After"));
      throw new ApiError(
        res.status,
        err?.code ?? `http_${res.status}`,
        err?.message ?? `Erreur ${res.status}`,
        err?.issues ?? [],
        err?.current_revision,
        Number.isFinite(retry) && retry > 0 ? retry : undefined,
      );
    }
    return res;
  }

  private async request<T>(method: string, path: string, opts: { body?: unknown; ifMatch?: number } = {}): Promise<{ data: T; etag: string | null }> {
    const res = await this.send(method, path, opts);
    return { data: parse(await res.text()) as T, etag: res.headers.get("ETag") };
  }

  me() {
    return this.request<Me>("GET", "/v1/me").then((r) => r.data);
  }
  rename(displayName: string) {
    return this.request<Me>("PATCH", "/v1/me", { body: { display_name: displayName } }).then((r) => r.data);
  }
  /** Déconnecte tous les appareils, celui-ci compris. */
  logoutAll() {
    return this.request<unknown>("POST", "/v1/me/logout-all").then(() => undefined);
  }
  githubStatus() {
    return this.request<GitHubLinkStatus>("GET", "/v1/me/github").then((r) => r.data);
  }
  /** L'adresse de GitHub où accepter le lien. */
  githubStart() {
    return this.request<{ url: string }>("POST", "/v1/me/github/start").then((r) => r.data.url);
  }
  githubFinish(code: string, state: string) {
    return this.request<GitHubLinkStatus>("POST", "/v1/me/github", { body: { code, state } }).then((r) => r.data);
  }
  /** Un jeton GitHub de quelques heures. `renew` : GitHub vient de refuser le précédent. */
  githubToken(renew = false) {
    return this.request<{ token: string }>("POST", "/v1/me/github/token", { body: { renew } }).then((r) => r.data.token);
  }
  /** `revoked: false` : GitHub n'a pas répondu, l'accès reste à retirer chez lui. */
  githubUnlink() {
    return this.request<{ revoked: boolean }>("DELETE", "/v1/me/github").then((r) => r.data);
  }
  /** Ses propres actions, hors des équipes (déconnexions, jetons). */
  myActivity(limit = 50) {
    return this.request<Activity[]>("GET", `/v1/me/audit?limit=${limit}`).then((r) => r.data);
  }
  /** Le journal d'une équipe : réservé à ses propriétaires. */
  orgActivity(orgId: string, limit = 50) {
    return this.request<Activity[]>("GET", `/v1/orgs/${encodeURIComponent(orgId)}/audit?limit=${limit}`).then((r) => r.data);
  }
  orgs() {
    return this.request<Org[]>("GET", "/v1/orgs").then((r) => r.data);
  }
  renameOrg(orgId: string, name: string) {
    return this.request<Org>("PATCH", orgPath(orgId), { body: { name } }).then((r) => r.data);
  }
  /** Supprime l'équipe et tout ce qu'elle contient. */
  deleteOrg(orgId: string) {
    return this.request<unknown>("DELETE", orgPath(orgId)).then(() => undefined);
  }
  members(orgId: string) {
    return this.request<Member[]>("GET", `${orgPath(orgId)}/members`).then((r) => r.data);
  }
  changeRole(orgId: string, userId: string, role: Role) {
    return this.request<Member>("PATCH", `${orgPath(orgId)}/members/${encodeURIComponent(userId)}`, { body: { role } }).then((r) => r.data);
  }
  /** Retire quelqu'un ; avec son propre id, on quitte l'équipe. */
  removeMember(orgId: string, userId: string) {
    return this.request<unknown>("DELETE", `${orgPath(orgId)}/members/${encodeURIComponent(userId)}`).then(() => undefined);
  }
  /** Invitations en attente : réservé aux propriétaires. */
  invitations(orgId: string) {
    return this.request<Invitation[]>("GET", `${orgPath(orgId)}/invitations`).then((r) => r.data);
  }
  invite(orgId: string, role: Role, email?: string) {
    return this.request<Invitation & { token: string }>("POST", `${orgPath(orgId)}/invitations`, { body: { role, ...(email ? { email } : {}) } }).then((r) => r.data);
  }
  revokeInvitation(orgId: string, id: string) {
    return this.request<unknown>("DELETE", `${orgPath(orgId)}/invitations/${encodeURIComponent(id)}`).then(() => undefined);
  }
  lookInvitation(token: string) {
    return this.request<InvitationLook>("POST", "/v1/invitations/look", { body: { token } }).then((r) => r.data);
  }
  acceptInvitation(token: string) {
    return this.request<{ org_id: string; role: Role }>("POST", "/v1/invitations/accept", { body: { token } }).then((r) => r.data);
  }
  /** Déplace le projet ; sans équipe, il en reçoit une nouvelle, à son nom. */
  moveProject(projectId: string, orgId?: string) {
    return this.request<Project>("POST", `${projectPath(projectId)}/move`, { body: orgId ? { org_id: orgId } : {} }).then((r) => r.data);
  }
  teamTargets(orgId: string) {
    return this.request<{ items: TeamTarget[] }>("GET", targetsPath(orgId)).then((r) => r.data.items);
  }
  /** Ajoute ou remplace un guide ; le serveur le vérifie en entier. */
  saveTeamTarget(orgId: string, id: string, profile: unknown) {
    return this.request<TeamTarget>("PUT", `${targetsPath(orgId)}/${encodeURIComponent(id)}`, { body: profile }).then((r) => r.data);
  }
  deleteTeamTarget(orgId: string, id: string) {
    return this.request<unknown>("DELETE", `${targetsPath(orgId)}/${encodeURIComponent(id)}`).then(() => undefined);
  }
  projects(orgId: string, after?: string) {
    const q = new URLSearchParams({ limit: "100" });
    if (after) q.set("after", after);
    return this.request<Page<Project>>("GET", `/v1/orgs/${encodeURIComponent(orgId)}/projects?${q}`).then((r) => r.data);
  }
  createProject(orgId: string, name: string) {
    return this.request<Project>("POST", `/v1/orgs/${encodeURIComponent(orgId)}/projects`, { body: { name } }).then((r) => r.data);
  }
  project(projectId: string) {
    return this.request<Project>("GET", projectPath(projectId)).then((r) => r.data);
  }
  renameProject(projectId: string, name: string) {
    return this.request<Project>("PATCH", projectPath(projectId), { body: { name } }).then((r) => r.data);
  }
  /** Supprime le projet et tout son historique : réservé au propriétaire, sans retour. */
  deleteProject(projectId: string) {
    return this.request<unknown>("DELETE", projectPath(projectId)).then(() => undefined);
  }
  /** Design courant d'un projet, ou `null` s'il n'en a pas encore. */
  async getDesign(projectId: string): Promise<StoredDesign | null> {
    try {
      return (await this.request<StoredDesign>("GET", `/v1/projects/${encodeURIComponent(projectId)}/design`)).data;
    } catch (e) {
      if (e instanceof ApiError && e.code === "no_design") return null;
      throw e;
    }
  }
  /** Le design s'il a changé depuis la révision `known`, sinon `null`. */
  async newerDesign(projectId: string, known: number): Promise<StoredDesign | null> {
    const { data } = await this.request<Omit<StoredDesign, "document"> & { document?: Design }>("GET", `/v1/projects/${encodeURIComponent(projectId)}/design?known=${known}`);
    return data?.document && data.revision !== known ? { ...data, document: data.document } : null;
  }
  /**
   * Enregistre le design. `revision` est celle qu'on remplace (`null` pour
   * le tout premier design du projet). Si quelqu'un a enregistré entre-temps,
   * le serveur répond 412 `revision_conflict` et rien n'est écrasé.
   */
  saveDesign(projectId: string, design: Design, revision: number | null) {
    return this.request<Saved>("PUT", `/v1/projects/${encodeURIComponent(projectId)}/design`, {
      body: design,
      ifMatch: revision ?? undefined,
    }).then((r) => r.data);
  }
  /** Le code écrit à la main dans ce projet (docs/43) ; vide s'il n'y en a pas. */
  getCode(projectId: string): Promise<EditedCode> {
    return this.request<{ code: unknown }>("GET", codePath(projectId)).then((r) => editedCode(r.data?.code));
  }
  /** `revision` : celle du design avec lequel ce code va. Un autre enregistrement entre-temps : 412, rien n'est écrasé. */
  saveCode(projectId: string, code: EditedCode, revision: number) {
    return this.request<unknown>("PUT", codePath(projectId), { body: code, ifMatch: revision }).then(() => undefined);
  }
  /** Les photos du projet (docs/56), sans les images. */
  photos(projectId: string) {
    return this.request<{ items: PhotoInfo[] }>("GET", photosPath(projectId)).then((r) => r.data.items);
  }
  async photo(projectId: string, name: string): Promise<Blob> {
    return (await this.send("GET", `${photosPath(projectId)}/${encodeURIComponent(name)}`, {})).blob();
  }
  async savePhoto(projectId: string, p: Photo) {
    await this.send("PUT", `${photosPath(projectId)}/${encodeURIComponent(p.name)}`, { image: p });
  }
  async deletePhoto(projectId: string, name: string) {
    await this.send("DELETE", `${photosPath(projectId)}/${encodeURIComponent(name)}`, {});
  }
  /** Côté téléphone : une photo du design montré. */
  async watchedPhoto(name: string): Promise<Blob> {
    return (await this.send("GET", `/v1/phone-preview/photos/${encodeURIComponent(name)}`, {})).blob();
  }
  /** Révisions enregistrées, de la plus récente à la plus ancienne, sans les documents. */
  versions(projectId: string, opts: { limit: number; before?: number; named?: boolean }) {
    const q = new URLSearchParams({ limit: String(opts.limit) });
    if (opts.before !== undefined) q.set("before", String(opts.before));
    if (opts.named) q.set("named", "true");
    return this.request<VersionInfo[]>("GET", `${versionsPath(projectId)}?${q}`).then((r) => r.data);
  }
  versionDocument(projectId: string, revision: number) {
    return this.request<{ document: Design }>("GET", `${versionsPath(projectId)}/${revision}`).then((r) => r.data.document);
  }
  /** Nomme une version, ou retire son nom (`null`). */
  labelVersion(projectId: string, revision: number, label: string | null) {
    return this.request<unknown>("PATCH", `${versionsPath(projectId)}/${revision}`, { body: { label } }).then(() => undefined);
  }
  variants(projectId: string) {
    return this.request<{ items: VariantInfo[] }>("GET", variantsPath(projectId)).then((r) => r.data.items);
  }
  variantDocument(projectId: string, id: string) {
    return this.request<{ document: Design }>("GET", `${variantsPath(projectId)}/${encodeURIComponent(id)}`).then((r) => r.data.document);
  }
  /** `document` : les tokens et un seul écran. */
  createVariant(projectId: string, name: string, document: Design) {
    return this.request<VariantInfo>("POST", variantsPath(projectId), { body: { name, document } }).then((r) => r.data);
  }
  deleteVariant(projectId: string, id: string) {
    return this.request<unknown>("DELETE", `${variantsPath(projectId)}/${encodeURIComponent(id)}`).then(() => undefined);
  }
  /** Profil du vrai projet envoyé par Claude Code (étape 6), ou `null`. */
  async getProjectProfile(projectId: string): Promise<StoredProjectProfile | null> {
    try {
      return (await this.request<StoredProjectProfile>("GET", `/v1/projects/${encodeURIComponent(projectId)}/project-profile`)).data;
    } catch (e) {
      if (e instanceof ApiError && e.code === "no_project_profile") return null;
      throw e;
    }
  }
  /** Exemples de données du projet (étape 19), ou `null`. */
  async getSampleData(projectId: string): Promise<StoredSampleData | null> {
    try {
      return (await this.request<StoredSampleData>("GET", samplePath(projectId))).data;
    } catch (e) {
      if (e instanceof ApiError && e.code === "no_sample_data") return null;
      throw e;
    }
  }
  saveSampleData(projectId: string, data: SampleData) {
    return this.request<StoredSampleData>("PUT", samplePath(projectId), { body: data }).then((r) => r.data);
  }
  deleteSampleData(projectId: string) {
    return this.request<unknown>("DELETE", samplePath(projectId)).then(() => undefined);
  }
  /** Captures de l'écran réel (étape 7), sans les images. */
  captures(projectId: string) {
    return this.request<{ items: CaptureInfo[] }>("GET", `/v1/projects/${encodeURIComponent(projectId)}/captures`).then((r) => r.data.items);
  }
  async captureImage(projectId: string, screenId: string, theme: string): Promise<Blob> {
    return (await this.send("GET", capturePath(projectId, screenId, theme), {})).blob();
  }
  deleteCapture(projectId: string, screenId: string, theme: string) {
    return this.request<unknown>("DELETE", capturePath(projectId, screenId, theme)).then(() => undefined);
  }
  /** Contrat de design (étape 20) : les écrans validés. */
  contract(projectId: string) {
    return this.request<{ items: ContractInfo[] }>("GET", `/v1/projects/${encodeURIComponent(projectId)}/contract`).then((r) => r.data.items);
  }
  async contractImage(projectId: string, screenId: string, theme: string): Promise<Blob> {
    return (await this.send("GET", contractPath(projectId, screenId, theme), {})).blob();
  }
  /** `captureAt` : la capture regardée ; une plus récente fait échouer la validation. */
  validateScreen(projectId: string, screenId: string, theme: string, captureAt: string) {
    return this.request<unknown>("PUT", contractPath(projectId, screenId, theme), { body: { capture_at: captureAt } }).then(() => undefined);
  }
  setIgnoredZones(projectId: string, screenId: string, theme: string, ignore: ContractZone[]) {
    return this.request<unknown>("PATCH", contractPath(projectId, screenId, theme), { body: { ignore } }).then(() => undefined);
  }
  deleteContract(projectId: string, screenId: string, theme: string) {
    return this.request<unknown>("DELETE", contractPath(projectId, screenId, theme)).then(() => undefined);
  }
  /** Ouvre un aperçu sur téléphone. `secret` n'est donné qu'ici. */
  openPreview(projectId: string, shown: PreviewShown) {
    return this.request<{ secret: string; preview: PreviewStatus }>("POST", previewPath(projectId), { body: shown }).then((r) => r.data);
  }
  updatePreview(projectId: string, id: string, shown: PreviewShown) {
    return this.request<PreviewStatus>("PUT", `${previewPath(projectId)}/${encodeURIComponent(id)}`, { body: shown }).then((r) => r.data);
  }
  previewStatus(projectId: string, id: string) {
    return this.request<PreviewStatus>("GET", `${previewPath(projectId)}/${encodeURIComponent(id)}`).then((r) => r.data);
  }
  stopPreview(projectId: string, id: string) {
    return this.request<unknown>("DELETE", `${previewPath(projectId)}/${encodeURIComponent(id)}`).then(() => undefined);
  }
  /** Le téléphone peut-il envoyer des demandes à l'IA ? */
  allowPhoneRequests(projectId: string, id: string, allowed: boolean) {
    return this.request<PreviewStatus>("PUT", `${previewPath(projectId)}/${encodeURIComponent(id)}/requests`, { body: { allowed } }).then((r) => r.data);
  }
  /** Prend une demande (`working`), puis dit comment elle a fini. */
  answerPhoneRequest(projectId: string, id: string, requestId: string, status: "working" | "done" | "failed", message?: string) {
    return this.request<unknown>("PUT", `${previewPath(projectId)}/${encodeURIComponent(id)}/requests/${encodeURIComponent(requestId)}`, { body: { status, message } }).then(() => undefined);
  }
  /** Côté téléphone aussi : dépose une demande pour l'éditeur. */
  sendPhoneRequest(body: Omit<PhoneRequest, "id">) {
    return this.request<{ id: string }>("POST", "/v1/phone-preview/requests", { body }).then((r) => r.data);
  }
  /** Côté téléphone : le jeton de ce client est le secret du QR code. */
  watchPreview(known?: number) {
    return this.request<PreviewWatched>("GET", `/v1/phone-preview${known === undefined ? "" : `?known=${known}`}`).then((r) => r.data);
  }
  aiUsage() {
    return this.request<AiUsage>("GET", "/v1/ai/usage").then((r) => r.data);
  }
  /** Ajoute une demande à la file de l'IA ; le résultat se lit avec `aiJob`. */
  aiCreate(projectId: string, body: AiJobRequest) {
    return this.request<{ id: string; status: string; used_today: number; daily_limit: number }>("POST", `/v1/projects/${encodeURIComponent(projectId)}/ai/jobs`, { body }).then((r) => r.data);
  }
  aiJob(jobId: string) {
    return this.request<AiJob>("GET", `/v1/ai/jobs/${encodeURIComponent(jobId)}`).then((r) => r.data);
  }
  /** Mémoire du style (étape 15) ; chaque appel renvoie la mémoire à jour. */
  styleMemory() {
    return this.request<StyleMemory>("GET", "/v1/me/style").then((r) => r.data);
  }
  styleDecide(d: Decision) {
    return this.request<StyleMemory>("PUT", `/v1/me/style/decisions/${encodeURIComponent(d.id)}`, { body: { review_id: d.reviewId, lessons: d.lessons } }).then((r) => r.data);
  }
  styleUndo(decisionId: string) {
    return this.request<StyleMemory>("DELETE", `/v1/me/style/decisions/${encodeURIComponent(decisionId)}`).then((r) => r.data);
  }
  styleForget(family: string, trait: string) {
    return this.request<StyleMemory>("DELETE", `/v1/me/style/preferences/${encodeURIComponent(family)}/${encodeURIComponent(trait)}`).then((r) => r.data);
  }
  styleForgetAll() {
    return this.request<StyleMemory>("DELETE", "/v1/me/style").then((r) => r.data);
  }
}

const orgPath = (orgId: string) => `/v1/orgs/${encodeURIComponent(orgId)}`;
const targetsPath = (orgId: string) => `/v1/orgs/${encodeURIComponent(orgId)}/targets`;
function versionsPath(projectId: string): string {
  return `/v1/projects/${encodeURIComponent(projectId)}/design/versions`;
}

const projectPath = (projectId: string) => `/v1/projects/${encodeURIComponent(projectId)}`;
const photosPath = (projectId: string) => `/v1/projects/${encodeURIComponent(projectId)}/photos`;
const codePath = (projectId: string) => `/v1/projects/${encodeURIComponent(projectId)}/code`;
const samplePath = (projectId: string) => `/v1/projects/${encodeURIComponent(projectId)}/sample-data`;
function variantsPath(projectId: string): string {
  return `/v1/projects/${encodeURIComponent(projectId)}/variants`;
}

function previewPath(projectId: string): string {
  return `/v1/projects/${encodeURIComponent(projectId)}/phone-preview`;
}

function capturePath(projectId: string, screenId: string, theme: string): string {
  return `/v1/projects/${encodeURIComponent(projectId)}/captures/${encodeURIComponent(screenId)}/${encodeURIComponent(theme)}`;
}

function contractPath(projectId: string, screenId: string, theme: string): string {
  return `/v1/projects/${encodeURIComponent(projectId)}/contract/${encodeURIComponent(screenId)}/${encodeURIComponent(theme)}`;
}

/** Message français lisible pour une erreur de l'API. */
export function explain(e: unknown): string {
  if (!(e instanceof ApiError)) return "Erreur inattendue.";
  switch (e.code) {
    case "unauthorized":
      return "Connexion expirée ou refusée. Reconnectez-vous.";
    case "forbidden":
      return "Vos droits dans cette équipe ne permettent pas cette action.";
    case "invalid_invitation":
      return "Ce lien d'invitation n'est plus valable : il a déjà servi, a expiré ou a été annulé.";
    case "github_refused":
      return "GitHub n'a pas confirmé la demande. Recommencez.";
    case "github_unlinked":
      return "GitHub n'est plus relié. Reliez-le à nouveau.";
    case "email_mismatch":
      return "Cette invitation est réservée à une autre adresse e-mail.";
    case "last_owner":
      return "Une équipe garde toujours au moins un propriétaire.";
    case "revision_conflict":
      return "Quelqu'un a enregistré ce design pendant que vous le modifiiez.";
    case "invalid_design":
      return "Le serveur a refusé le design : il contient des erreurs.";
    case "rate_limited":
      return `Trop de requêtes. Réessayez dans ${e.retryAfter ?? "quelques"} secondes.`;
    case "payload_too_large":
      return "Le design est trop gros (2 Mio au plus).";
    case "unavailable":
      return "Le serveur est momentanément indisponible. Réessayez.";
    case "preview_ended":
      return "L'aperçu sur téléphone est terminé.";
    case "requests_not_allowed":
      return "L'éditeur n'accepte plus les demandes de ce téléphone.";
    case "request_pending":
      return "Une demande est déjà en cours : attendez qu'elle se termine.";
    case "ai_disabled":
      return "L'IA n'est pas activée sur ce serveur.";
    case "ai_busy":
      return "Une demande à l'IA est déjà en cours : attendez qu'elle se termine.";
    case "ai_quota":
    case "ai_team_quota":
    case "variant_too_large":
    case "too_many_variants":
    case "too_many_named_versions":
      return e.message.charAt(0).toUpperCase() + e.message.slice(1) + ".";
    default:
      return e.message;
  }
}
