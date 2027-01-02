/** L'éditeur WordMobile : canevas mobile, palette, calques, propriétés, tokens. */
import { Explain } from "./Explain";
import { LibraryPanel } from "./LibraryPanel";
import { PhotosPanel } from "./PhotosPanel";
import { usePhotoPlacing } from "./usePhotoPlacing";
import { DRAFT_KEY } from "../model/draft";
import { placedPhotos } from "../model/photoFiles";
import { photos, usePhotos, type Photo } from "../photos/folder";
import { loadPhotos, sendPhotos } from "../photos/online";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ApiClient, ApiError, explain, type AiProposal, type Project, type StoredDesign } from "../api/client";
import { Auth, readAuthConfig, type SessionInfo } from "../auth/session";
import { applyProposal } from "../model/ai";
import { blankDesign, blankScreen } from "../model/blank";
import { upgradeDesign, withDefaultMotion } from "../model/motion";
import { mergeDesigns, whatChanged } from "../model/together";
import { adoptIntoDesign, type StoredProjectProfile } from "../model/project";
import { CATALOG, makeElement, type CatalogEntry } from "../model/catalog";
import { useDragDrop } from "./dnd";
import { initialState, reducer } from "../model/store";
import type { Theme } from "../model/tokens";
import {
  duplicateElement,
  findById,
  indentElement,
  insertElement,
  insertionPoint,
  locateIssue,
  moveElement,
  moveElementTo,
  outdentElement,
  removeElement,
  updateElement,
  updateStyle,
} from "../model/tree";
import type { ScreenState } from "@wordmobile/schema";
import { DEVICES, type DeviceId, type Design, type Element, type Screen, type Tokens } from "../model/types";
import { canOpen, loadValidator, validateDesign, validateText, type Issue, type Report } from "../validator";
import { Canvas } from "./Canvas";
import { shownName, ZoneBar } from "./zone";
import { fitTo, placeIndex, placeNear, type Place, type Zone } from "../model/zone";
import { AiPanel, type AiAsk, type AiMode } from "./AiPanel";
import { ComparePanel, CompareView } from "./ComparePanel";
import { useComparison } from "./useComparison";
import { ContractPanel, ContractView } from "./ContractPanel";
import { useContract } from "./useContract";
import { useGitHubLink } from "./useGitHubLink";
import { HistoryPanel, HistoryView } from "./HistoryPanel";
import { useHistory } from "./useHistory";
import { useOnline } from "./useOnline";
import { restoreScreen, same, variantDocument, type Snapshot } from "../model/history";
import { FlowPanel, FlowView } from "./FlowPanel";
import { useFlow } from "./useFlow";
import { linksTo, pruneLinks, renameTarget } from "../model/links";
import { createPages, needsPage } from "../model/pages";
import { applyFix } from "../check/fix";
import type { Finding, Fix } from "../check/rules";
import { CheckPanel, CheckView, lookFor, type CheckLook } from "./CheckPanel";
import { useCheck } from "./useCheck";
import { countUnits, decide, reviewItems, startReview, type Review, type Unit } from "../model/review";
import { createStates, isListed, statePrompt, statesOf, withoutScreen, type StateKind } from "../model/states";
import { lessonsOf, type Decision } from "../model/taste";
import { uuid } from "../model/uuid";
import { useStyleMemory } from "./StyleMemory";
import { StatesPanel } from "./StatesPanel";
import { ReviewPanel, ReviewView, useReview } from "./ReviewPanel";
import { useScenario } from "./useScenario";
import { PhoneDialog } from "./PhoneDialog";
import { usePhonePreview } from "./usePhonePreview";
import { NotesPanel } from "./NotesPanel";
import { countOpen } from "../model/notes";
import { ProjectPanel } from "./ProjectPanel";
import { DataPanel, DataView } from "./DataPanel";
import { useSampleCheck, useSamples } from "./useSamples";
import { fillDesign, SAMPLE_FORMAT, type SampleData } from "../model/samples";
import { CloudPanel, type CloudLink } from "./CloudPanel";
import { Inspector, MotionPanel } from "./Inspector";
import { IssuesPanel } from "./IssuesPanel";
import { Layers } from "./Layers";
import { PagesPanel } from "./PagesPanel";
import { Palette } from "./Palette";
import { useWide } from "./useWide";
import { HomeLink, UiIcon, type UiIconName } from "./Brand";
import { PromptBar } from "./PromptBar";
import { PreviewPage } from "./PreviewPage";
import { ExportPage } from "./ExportPage";
import { LaunchPage } from "./LaunchPage";
import { editedCode, type EditedCode } from "../codegen/merge";
import { CodePane } from "./CodePane";
import { useCode, VIEWS } from "./useCode";
import { Coach, GuidePage } from "./Guide";
import { GUIDE_SCREEN, guideDesign, guideStep, styleForGuide } from "../model/guide";
import { fileName } from "../model/brief";
import type { Video } from "../model/videos";
import type { Services } from "../model/services";
import { findTarget } from "../model/targets";
import { StartPage, type StartStep } from "./StartPage";
import { placeAt, usePlace, type Place as PagePlace } from "./usePlace";
import { ServicesField } from "./ServicesField";
import type { SelectionActions } from "./SelectionBar";
import { TargetField } from "./TargetField";
import { CatalogPage } from "./CatalogPage";
import { useTeamGuides } from "./useTeamGuides";
import { TokensPanel } from "./TokensPanel";

const TOOLS_KEY = "wordmobile.tools";
const readTools = () => {
  try {
    return localStorage.getItem(TOOLS_KEY) === "all";
  } catch {
    return false;
  }
};

interface Draft {
  design: Design;
  /** Code écrit à la main : à côté du design, comme en ligne. */
  code?: EditedCode;
  link: CloudLink | null;
  /** Changements de l'IA à relire : hors du design, donc jamais envoyés en ligne. */
  reviews?: Review[];
  /** Exemples de données ouverts ici : hors du design, comme en ligne. */
  samples?: SampleData;
}

/** Relectures du brouillon ; une relecture illisible est oubliée, le design reste. */
function draftReviews(d: Draft | null): Review[] {
  if (!d || !Array.isArray(d.reviews)) return [];
  const readable = d.reviews.filter((r) => {
    try {
      const screen = d.design.screens.find((s) => s.id === r.screenId);
      return !!screen && Array.isArray(r.why) && !!r.tokens && reviewItems(r, screen.root).length > 0;
    } catch {
      return false;
    }
  });
  // Un brouillon d'avant l'étape 15 n'a pas d'identifiant de relecture.
  return readable.map((r) => (r.id ? r : { ...r, id: uuid() }));
}

function draftSamples(d: Draft | null): SampleData | null {
  const s = d?.samples;
  return s?.format === SAMPLE_FORMAT && Array.isArray(s.collections) && s.collections.every((c) => c && Array.isArray(c.fields) && Array.isArray(c.items)) ? s : null;
}

/** Avant l'enregistrement en ligne, ce code restait dans ce navigateur : il est repris une dernière fois. */
const oldCodeKey = (projectId: string) => `wordmobile.code.${projectId}`;
function codeLeftHere(projectId: string): EditedCode | null {
  try {
    const code = editedCode(JSON.parse(localStorage.getItem(oldCodeKey(projectId)) ?? "null"));
    return Object.keys(code).length ? code : null;
  } catch {
    return null;
  }
}

function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    return d && typeof d === "object" && d.design ? d : null;
  } catch {
    return null;
  }
}

type RightTab = "props" | "tokens" | "motion" | "ai" | "flow" | "states" | "notes" | "check" | "review" | "project" | "data" | "compare" | "contract" | "history";

/** Les outils, dans la barre d'icônes, sous Pages, Ajouter et Contenu. Style, Thème et Animation sont au-dessus du panneau. */
/** `more` : rangé derrière « Plus » tant que la personne ne l'a pas ouvert. */
const TOOLS: { id: RightTab; label: string; icon: UiIconName; more?: true }[] = [
  { id: "ai", label: "IA", icon: "spark" },
  { id: "flow", label: "Parcours", icon: "flow" },
  { id: "states", label: "États", icon: "states", more: true },
  { id: "notes", label: "Notes", icon: "note", more: true },
  { id: "check", label: "Vérifier", icon: "check" },
  { id: "review", label: "Relire", icon: "review", more: true },
  { id: "project", label: "Projet", icon: "project" },
  { id: "data", label: "Données", icon: "data", more: true },
  { id: "compare", label: "Comparer", icon: "compare", more: true },
  { id: "contract", label: "Contrat", icon: "contract", more: true },
  { id: "history", label: "Historique", icon: "history", more: true },
];

/** Ce que montre le panneau de gauche. */
type LeftTab = "pages" | "add" | "photos" | "library" | "layers";
const LEFT: { id: LeftTab; label: string; icon: UiIconName }[] = [
  { id: "pages", label: "Pages", icon: "pages" },
  { id: "add", label: "Ajouter", icon: "plus" },
  { id: "photos", label: "Photos", icon: "image" },
  { id: "library", label: "Idées", icon: "spark" },
  { id: "layers", label: "Contenu", icon: "layers" },
];

/** Les parties de gauche qui ont leur vidéo ; « Contenu » est simple, il n'en a pas. */
const EXPLAINED: Partial<Record<LeftTab, Video["id"]>> = { pages: "modifier", add: "ajouter", photos: "photos", library: "idees" };

/** Sur un téléphone : une partie du studio à la fois. */
type Pane = "stage" | "parts" | "tools";
const PANES: { id: Pane; label: string; icon: UiIconName }[] = [
  { id: "stage", label: "Écran", icon: "phone" },
  { id: "parts", label: "Éléments", icon: "states" },
  { id: "tools", label: "Réglages", icon: "project" },
];

type Confirm = { message: string; confirmLabel: string; run: () => void } | null;
type Toast = { kind: "ok" | "error"; text: string } | null;

export function App({ apiUrl = import.meta.env.VITE_API_URL || "http://127.0.0.1:8080", auth: authProp, fetchImpl }: { apiUrl?: string; auth?: Auth; fetchImpl?: typeof fetch } = {}) {
  const draft = useMemo(loadDraft, []);
  const [state, dispatch] = useReducer(reducer, draft, (d) => initialState(d?.design ?? blankDesign(), draftReviews(d), editedCode(d?.code)));
  const { design, reviews, code: edits, screen: screenIndex, selected } = state;
  const screen = design.screens[screenIndex];

  const [validatorReady, setValidatorReady] = useState(false);
  const [validatorError, setValidatorError] = useState<string | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);
  const [link, setLink] = useState<CloudLink | null>(draft?.link ?? null);
  // Dernier design enregistré en ligne (pour savoir s'il y a des changements).
  const savedDesign = useRef<Design | null>(null);
  const savedCode = useRef<EditedCode | null>(null);
  /** Les photos telles qu'elles sont en ligne. */
  const savedPhotos = useRef<readonly Photo[] | null>(null);
  const pictures = usePhotos();
  const [serverIssues, setServerIssues] = useState<Issue[] | null>(null);
  const [theme, setTheme] = useState<Theme>(screen?.theme ?? "light");
  const wide = useWide();
  const [leftTab, setLeftTab] = useState<LeftTab>(wide ? "pages" : "add");
  // Les pages en images remplacent les onglets d'écrans, sauf sur un téléphone.
  const inPictures = wide && leftTab === "pages";
  const [rightTab, setTab] = useState<RightTab>("props");
  // Sur un téléphone, le studio montre une partie à la fois (barre du bas).
  const [pane, setPane] = useState<Pane>("stage");
  const setRightTab = useCallback((tab: RightTab) => {
    setTab(tab);
    setPane("tools");
  }, []);
  // Pages posées par-dessus le studio, et l'écran que montre l'aperçu.
  const [page, setPage] = useState<"preview" | "export" | "launch" | "guide" | "catalog" | null>(() => {
    const at = placeAt();
    return at === "guide" || at === "catalog" ? at : null;
  });
  const [previewed, setPreviewed] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const [run, setRun] = useState(0);
  // Une longue liste d'écrans défile : l'écran ouvert reste visible.
  const activeScreen = useCallback((el: HTMLButtonElement | null) => {
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, []);
  const [aiBusy, setAiBusy] = useState(false);
  const [guide, setGuide] = useState<{ step: number; start: Design } | null>(null);
  // « Mes projets » sur la page d'accueil, ou retour de connexion avant d'avoir rien commencé.
  const [cloudOpen, setCloudOpen] = useState(() => location.hash === "#projets" || (!draft && new URLSearchParams(location.search).has("code")));
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [toast, setToast] = useState<Toast>(null);
  // Page de démarrage : sans brouillon à l'ouverture, ou avec « Nouveau ».
  // `into` : projet en ligne encore vide où ranger le design choisi.
  // `target` : `undefined` tant que rien n'est choisi, `null` pour « pas encore décidé ».
  const [starting, setStarting] = useState<{ first: boolean; step: StartStep; target?: string | null; into?: CloudLink } | null>(() => {
    if (!draft) return { first: true, step: "language" };
    const at = placeAt();
    return at === "language" || at === "model" ? { first: false, step: at, target: draft.design.target } : null;
  });
  const [conflict, setConflict] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const auth = useMemo(() => authProp ?? new Auth(readAuthConfig()), [authProp]);
  const [session, setSession] = useState<SessionInfo | null>(auth.session);
  useEffect(() => {
    const off = auth.subscribe(setSession);
    auth.restore().catch(() => undefined);
    return off;
  }, [auth]);
  const api = useMemo(() => new ApiClient(apiUrl, () => auth.accessToken(), fetchImpl), [apiUrl, auth, fetchImpl]);

  const github = useGitHubLink(api, session?.kind === "supabase" && (page === "export" || page === "launch"));

  // Étape 21 : les technos ajoutées par les équipes.
  const teamGuides = useTeamGuides(api, session ? `${session.kind} ${session.label}` : undefined, page === "catalog" || rightTab === "project" || starting?.step === "language");

  // Étape 7 : l'écran ouvert face à la capture de l'écran réel.
  const comparison = useComparison({ api, active: rightTab === "compare", signedIn: !!session, link, screen, tokens: design.tokens, theme });
  const [picked, setPicked] = useState<string | null>(null);
  const pick = useCallback((key: string) => {
    setPicked(key);
    // `top#3` : partie de l'élément `top`.
    dispatch({ type: "select", id: key.split("#")[0] });
  }, []);

  // Étape 20 : l'écran ouvert face à sa référence validée.
  const contract = useContract({ api, active: rightTab === "contract", signedIn: !!session, link, screenId: screen?.id ?? "", theme });
  const [change, setChange] = useState<number | null>(null);
  useEffect(() => setChange(null), [contract.result]);

  // Étape 8 : anciennes versions et variantes de l'écran ouvert.
  const history = useHistory({ api, active: rightTab === "history", signedIn: !!session, link, design, screen });
  const pickInHistory = useCallback((id: string | null) => dispatch({ type: "select", id }), []);

  // Étape 10 : la navigation simulée, depuis l'écran ouvert.
  const flow = useFlow(design, screen, rightTab === "flow");
  const scenario = useScenario(design, flow, rightTab === "flow");

  // Étape 12 : contrastes, tailles d'écran, zones à toucher.
  const check = useCheck(design, screenIndex, rightTab === "check");
  const [look, setLook] = useState<CheckLook>({ by: "sizes", large: false });

  // Étape 19 : l'écran avec les données du projet.
  const [realPreview, setRealPreview] = useState(false);
  const samples = useSamples({ api, projectId: session ? link?.projectId : undefined, active: rightTab === "data", start: useMemo(() => draftSamples(draft), [draft]) });
  const sampleCheck = useSampleCheck(screen, design.tokens, samples.data, rightTab === "data");
  const previewDesign = useMemo(() => (realPreview && samples.data ? fillDesign(design, samples.data) : design), [realPreview, samples.data, design]);

  // Étape 13 : les changements de l'IA à relire.
  const review = useReview(design, reviews, screen?.id);

  // Étape 15 : ce que ces choix disent du goût de la personne.
  const taste = useStyleMemory(api, session ? `${session.kind} ${session.label}` : undefined, rightTab === "ai" || rightTab === "review");
  const undo = () => {
    if (state.decision) taste.unteach(state.decision);
    dispatch({ type: "undo" });
  };
  const redo = () => {
    const decision = state.future[0]?.decision;
    if (decision) taste.teach(decision);
    dispatch({ type: "redo" });
  };

  // Le validateur WebAssembly (mêmes règles que le serveur).
  useEffect(() => {
    loadValidator()
      .then(() => setValidatorReady(true))
      .catch(() => setValidatorError("Le validateur n'a pas pu être chargé : la vérification est désactivée."));
  }, []);

  const report: Report | null = useMemo(() => (validatorReady ? validateDesign(design) : null), [validatorReady, design]);

  // Étape 11 : le téléphone suit le design en cours, même pas enregistré.
  const phone = usePhonePreview({ api, projectId: session ? link?.projectId : undefined, design, screenId: screen?.id, theme, valid: !!report?.ok });
  // Le code de l'application, écrit en même temps que l'écran.
  const code = useCode({ design, valid: !!report?.ok, exporting: page === "export" || page === "launch", edits, onEdit: (next, edited, mergeKey) => dispatch({ type: "edit", design: next, code: edited, mergeKey }) });

  // Brouillon restauré illisible : on repart d'un design vierge.
  useEffect(() => {
    if (!validatorReady || draftChecked) return;
    setDraftChecked(true);
    if (draft && !canOpen(validateDesign(draft.design))) {
      dispatch({ type: "load", design: blankDesign() });
      setLink(null);
      setToast({ kind: "error", text: "Le brouillon enregistré dans ce navigateur était illisible : un design vierge a été ouvert." });
    }
  }, [validatorReady, draftChecked, draft]);

  // Sauvegarde locale automatique (dans ce navigateur), dès qu'un design est choisi.
  const nothingYet = starting?.first ?? false;
  useEffect(() => {
    if (nothingYet) return;
    const save = () => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ design, link, ...(Object.keys(edits).length ? { code: edits } : {}), ...(reviews.length ? { reviews } : {}), ...(samples.local ? { samples: samples.local } : {}) } satisfies Draft));
      } catch {
        /* stockage plein ou interdit : l'export de fichier reste possible */
      }
    };
    const t = setTimeout(() => {
      window.removeEventListener("pagehide", save);
      save();
    }, 300);
    // Page rechargée ou fermée avant ce délai : le dernier changement est gardé quand même.
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pagehide", save);
    };
  }, [design, link, reviews, edits, samples.local, nothingYet]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const dirty = link ? savedDesign.current !== design || savedCode.current !== edits || savedPhotos.current !== pictures : false;

  // Problèmes à afficher : ceux du serveur s'il vient de refuser, sinon ceux du validateur local.
  const issues = serverIssues ?? report?.issues ?? [];
  const flagged = useMemo(() => {
    const ids = new Set<string>();
    for (const i of issues) {
      const loc = locateIssue(design, i.path);
      if (loc && loc.screen === screenIndex && loc.elementId) ids.add(loc.elementId);
    }
    return ids;
  }, [issues, design, screenIndex]);

  /* ---------- Modifications du design ---------- */

  // Design actuel, lu par le panneau IA quand sa réponse arrive (plus tard).
  const designRef = useRef(design);
  designRef.current = design;
  const aiApplied = useRef<Design | null>(null);

  const applyAi = useCallback((p: AiProposal, as?: ScreenState) => {
    const r = applyProposal(designRef.current, p, as);
    if (r.ok) {
      setServerIssues(null);
      aiApplied.current = r.design;
      dispatch({ type: "edit", design: r.design, screen: r.screen, select: r.select });
    }
    return r;
  }, []);

  const reviewsRef = useRef(reviews);
  reviewsRef.current = reviews;
  const rightTabRef = useRef(rightTab);
  rightTabRef.current = rightTab;
  /** Met une proposition de côté pour la relire ; le design ne bouge pas. */
  const proposeAi = useCallback((p: AiProposal) => {
    const r = startReview(designRef.current, p);
    if (!r.ok) return r;
    if (!r.review) return { ok: true as const, count: 0 };
    const next = r.review;
    const count = countUnits(reviewItems(next, designRef.current.screens[r.screen].root));
    // Qui attend devant le panneau IA passe à la relecture ; qui travaille ailleurs n'est pas dérangé.
    const waiting = rightTabRef.current === "ai";
    dispatch({ type: "edit", design: designRef.current, reviews: [...reviewsRef.current.filter((x) => x.screenId !== next.screenId), next], ...(waiting ? { screen: r.screen, select: null } : {}) });
    if (waiting) setRightTab("review");
    else setToast({ kind: "ok", text: `L'IA propose ${count} changement${count > 1 ? "s" : ""} : ouvrez l'onglet Relire.` });
    return { ok: true as const, count };
  }, []);

  const decideReview = (units: Unit[] | "all", accept: boolean) => {
    if (!review.review) return;
    const r = decide(design, reviews, review.review, units, accept);
    const check = validatorReady && report?.ok && r.design !== design ? validateDesign(r.design) : null;
    if (check && !check.ok) return setToast({ kind: "error", text: `Ce changement ne tient pas tout seul (${check.issues[0].message}). Acceptez aussi ceux qui vont avec, ou refusez-le.` });
    setServerIssues(null);
    const decided = units === "all" ? review.items.flatMap((i) => i.units.map((u) => u.unit)) : units;
    const decision: Decision = { id: uuid(), reviewId: review.review.id, lessons: lessonsOf(review.review, screen.root, design.tokens, decided, accept) };
    taste.teach(decision);
    dispatch({ type: "edit", design: r.design, reviews: r.reviews, decision, select: null });
    const before = countUnits(review.items);
    const left = r.reviews.find((x) => x.screenId === review.review!.screenId);
    const after = left ? countUnits(reviewItems(left, r.design.screens[screenIndex].root)) : 0;
    const linked = units === "all" ? 0 : before - after - units.length;
    const done = units === "all" || !after ? "Relecture terminée. " : "";
    const also = linked > 0 ? `${linked} changement${linked > 1 ? "s liés ont suivi" : " lié a suivi"}. ` : "";
    if (done || also) setToast({ kind: "ok", text: `${done}${also}Annuler avec Ctrl+Z.` });
  };

  // Thème du vrai projet repris (étape 6) : annulable comme une proposition de l'IA.
  const adopted = useRef<Design | null>(null);
  const adoptProject = useCallback((stored: StoredProjectProfile) => {
    const r = adoptIntoDesign(designRef.current, stored.profile.theme.tokens);
    if (r.changes.length) {
      setServerIssues(null);
      adopted.current = r.design;
      dispatch({ type: "edit", design: r.design });
    }
    return r.changes;
  }, []);
  const undoAdopt = useCallback(() => {
    if (adopted.current && adopted.current === designRef.current) {
      dispatch({ type: "undo" });
      adopted.current = null;
      return true;
    }
    setToast({ kind: "error", text: "Le design a changé depuis : utilisez Annuler (Ctrl+Z) pour revenir en arrière pas à pas." });
    return false;
  }, []);

  const undoAi = useCallback(() => {
    if (aiApplied.current && aiApplied.current === designRef.current) {
      dispatch({ type: "undo" });
      aiApplied.current = null;
      return true;
    }
    setToast({ kind: "error", text: "Le design a changé depuis la proposition : utilisez Annuler (Ctrl+Z) pour revenir en arrière pas à pas." });
    return false;
  }, []);

  /** Remplace l'écran ouvert par un ancien écran ou une variante ; annulable. */
  const takeScreen = (from: Snapshot, label: string) => {
    const r = restoreScreen(design, screenIndex, from);
    setServerIssues(null);
    // Des changements proposés pour l'écran remplacé n'ont plus de sens.
    dispatch({ type: "edit", design: r.design, reviews: reviews.filter((x) => x.screenId !== screen.id), select: null });
    if (from.screen.theme) setTheme(from.screen.theme);
    const back = r.added.length ? ` Tokens remis dans le design : ${r.added.join(", ")}.` : "";
    const cut = r.cut ? ` ${r.cut} lien${r.cut > 1 ? "s retirés" : " retiré"} : l'écran visé n'existe plus.` : "";
    setToast({ kind: "ok", text: `Écran repris : ${label}.${back}${cut} Annuler avec Ctrl+Z.` });
  };
  const takeDesign = (d: Design, label: string) => {
    setServerIssues(null);
    dispatch({ type: "edit", design: d, reviews: [], select: null });
    setToast({ kind: "ok", text: `Design entier repris : ${label}. Annuler avec Ctrl+Z.` });
  };

  const setRoot = useCallback(
    (root: Element, mergeKey?: string, select?: string | null) => {
      const screens = design.screens.map((s, i) => (i === screenIndex ? { ...s, root } : s));
      setServerIssues(null);
      dispatch({ type: "edit", design: { ...design, screens }, mergeKey, select });
    },
    [design, screenIndex],
  );

  const setScreen = useCallback(
    (patch: Partial<Screen>, mergeKey?: string) => {
      const screens = design.screens.map((s, i) => {
        if (i !== screenIndex) return s;
        const next = { ...s, ...patch } as Screen;
        if (next.theme === undefined) delete next.theme;
        return next;
      });
      const next = { ...design, screens };
      const [was, id] = [design.screens[screenIndex].id, patch.id];
      if (id === undefined) return dispatch({ type: "edit", design: next, mergeKey });
      // Les liens et la relecture suivent l'écran qui change d'identifiant.
      dispatch({ type: "edit", design: renameTarget(next, was, id), reviews: reviews.map((r) => (r.screenId === was ? { ...r, screenId: id } : r)), mergeKey });
    },
    [design, reviews, screenIndex],
  );

  const setTarget = (target: string | undefined) => {
    const { target: _, ...rest } = design;
    setServerIssues(null);
    dispatch({ type: "edit", design: target ? { ...rest, target } : rest });
  };

  const setServices = (services: Services | undefined) => {
    const { services: _, ...rest } = design;
    setServerIssues(null);
    dispatch({ type: "edit", design: services ? { ...rest, services } : rest });
  };

  const setTokens = useCallback((tokens: Tokens, mergeKey?: string) => dispatch({ type: "edit", design: { ...design, tokens }, mergeKey }), [design]);

  // Place vide choisie sur le téléphone. Elle ne vaut que pour l'écran et la
  // sélection du moment : tout changement l'oublie.
  const [chosen, setChosen] = useState<{ place: Place; root: Element; selected: string | null } | null>(null);
  const [circling, setCircling] = useState(false);
  const [ask, setAsk] = useState<AiAsk | null>(null);
  const [allTools, setAllTools] = useState(readTools);
  const showTools = () => {
    setAllTools(!allTools);
    try {
      localStorage.setItem(TOOLS_KEY, allTools ? "base" : "all");
    } catch {
      // Stockage refusé : le choix ne dure que cette visite.
    }
  };
  const place = chosen && screen && chosen.root === screen.root && chosen.selected === selected ? chosen.place : null;

  const choose = useCallback(
    (id: string | null, at?: Place) => {
      dispatch({ type: "select", id });
      setChosen(at && screen ? { place: at, root: screen.root, selected: id } : null);
    },
    [screen],
  );
  const chooseZone = (zone: Zone | null) => {
    setCircling(false);
    if (zone?.kind === "element") choose(zone.id);
    else if (zone) choose(zone.place.parentId, zone.place);
  };
  const askAi = (mode: AiMode, prompt?: string) => {
    setRightTab("ai");
    setAsk({ mode, prompt });
  };
  // Étape 18 : une demande dictée sur le téléphone suit le même chemin qu'une demande tapée ici.
  const phoneRequest = phone.live?.request ?? null;
  const taken = useRef<string | null>(null);
  const canTake = validatorReady && !starting && page !== "guide";
  useEffect(() => {
    if (!phoneRequest || !canTake || taken.current === phoneRequest.id) return;
    taken.current = phoneRequest.id;
    void phone.take(phoneRequest).then((end) => {
      if (!end) return;
      const { kind, prompt, screen_id } = phoneRequest;
      if (kind === "undo") return end(undoAi() ? undefined : "Le design a changé depuis : annulez dans l'éditeur.");
      const index = designRef.current.screens.findIndex((s) => s.id === screen_id);
      if (index < 0) return end("Cet écran n'existe plus dans l'éditeur.");
      dispatch({ type: "select", id: designRef.current.screens[index].root.id, screen: index });
      setRightTab("ai");
      setAsk({ mode: kind, prompt, phone: (error) => void end(error) });
      setToast({ kind: "ok", text: `Demande du téléphone : « ${prompt.length > 80 ? `${prompt.slice(0, 80)}…` : prompt} »` });
    });
  }, [phoneRequest, canTake, phone.take, undoAi]);

  /** Demande écrite sous le téléphone : la place choisie, sinon la sélection, sinon tout l'écran. */
  const promptAi = (prompt: string) => {
    if (!place && !selected) dispatch({ type: "select", id: screen.root.id });
    askAi(place ? "insert" : "edit", prompt);
  };

  const add = useCallback(
    (entry: CatalogEntry) => {
      if (!screen) return;
      const el = makeElement(entry, screen.root, design.tokens);
      const index = place ? placeIndex(screen.root, place) : null;
      if (place && index !== null) return setRoot(insertElement(screen.root, place.parentId, fitTo(el, place), index), undefined, el.id);
      const at = insertionPoint(screen.root, selected, el.type);
      setRoot(insertElement(screen.root, at.parentId, el, at.index), undefined, el.id);
    },
    [screen, design.tokens, selected, place, setRoot],
  );

  const dnd = useDragDrop(screen?.root ?? design.screens[0].root, (d, place) => {
    if (!screen) return;
    if (d.kind === "new") {
      const entry = CATALOG.find((e) => e.key === d.key);
      if (!entry) return;
      const el = makeElement(entry, screen.root, design.tokens);
      setRoot(insertElement(screen.root, place.parentId, el, place.index), undefined, el.id);
    } else {
      const next = moveElementTo(screen.root, d.id, place.parentId, place.index);
      if (next !== screen.root) setRoot(next, undefined, d.id);
    }
  });

  const layerActions = useMemo(
    () => ({
      select: (id: string) => dispatch({ type: "select", id }),
      move: (id: string, d: -1 | 1) => setRoot(moveElement(screen.root, id, d)),
      indent: (id: string) => setRoot(indentElement(screen.root, id)),
      outdent: (id: string) => setRoot(outdentElement(screen.root, id)),
      duplicate: (id: string) => {
        const r = duplicateElement(screen.root, id);
        if (r) setRoot(r.root, undefined, r.newId);
      },
      remove: (id: string) => {
        if (id === screen.root.id) return;
        setRoot(removeElement(screen.root, id), undefined, null);
      },
    }),
    [screen, setRoot],
  );

  const say = useCallback((text: string, failed?: boolean) => setToast(text ? { kind: failed ? "error" : "ok", text } : null), []);
  const openPhotos = () => {
    setLeftTab("photos");
    setPane("parts");
  };
  const placing = usePhotoPlacing({
    design,
    screen,
    selected,
    place,
    commit: (next) => {
      setServerIssues(null);
      dispatch({ type: "edit", design: next });
    },
    setRoot: (root, mergeKey, select) => {
      setRoot(root, mergeKey, select);
      setPane("stage");
    },
    say,
    onHold: () => {
      // Le téléphone doit être là pour y choisir l'endroit.
      setTab("props");
      if (code.view === "code") code.setView("both");
      setCircling(false);
      setPane("stage");
    },
  });
  const choosePhoto = (id: string) => {
    dispatch({ type: "select", id });
    placing.chooseFor(id);
    openPhotos();
  };

  const selectionActions: SelectionActions = {
    onAi: () => askAi("edit"),
    onPhoto: choosePhoto,
    onColor: (id, field, ref) => setRoot(updateStyle(screen.root, id, { [field]: ref }), `${id}:style.${field}`),
    onCopy: layerActions.duplicate,
    onRemove: layerActions.remove,
  };

  /** Une page derrière chaque bouton, ou derrière un seul élément ; annulable d'un coup. */
  const addPages = (only?: { screenId: string; elementId: string }) => {
    const r = createPages(design, only);
    if (!r.linked) return;
    const check = validatorReady && report?.ok ? validateDesign(r.design) : null;
    if (check && !check.ok) return setToast({ kind: "error", text: `Les pages n'ont pas été créées : ${check.issues[0].message}.` });
    setServerIssues(null);
    dispatch({ type: "edit", design: r.design });
    const n = r.added.length;
    const pages = n ? `${n} page${n > 1 ? "s créées" : " créée"}, ` : "";
    setToast({ kind: "ok", text: `${pages}${r.linked} lien${r.linked > 1 ? "s posés" : " posé"}. Annuler avec Ctrl+Z.` });
  };

  /** Dessine des états (chargement, vide, erreur) à partir de leurs écrans ; annulable d'un coup. */
  const addStates = (wanted: { screenId: string; kind: StateKind }[]) => {
    const r = createStates(design, wanted);
    if (!r.added.length) return;
    const check = validatorReady && report?.ok ? validateDesign(r.design) : null;
    if (check && !check.ok) return setToast({ kind: "error", text: `Les états n'ont pas été créés : ${check.issues[0].message}.` });
    setServerIssues(null);
    // Un seul état demandé : on le montre. Plusieurs : on reste où l'on est.
    const show = r.added.length === 1 ? r.added[0].id : screen.id;
    dispatch({ type: "edit", design: r.design, screen: r.design.screens.findIndex((s) => s.id === show), select: null });
    const n = r.added.length;
    setToast({ kind: "ok", text: `${n} état${n > 1 ? "s créés" : " créé"}. Annuler avec Ctrl+Z.` });
  };
  const askState = (base: Screen, kind: StateKind) => {
    // L'IA prend modèle sur l'écran ouvert.
    dispatch({ type: "screen", index: design.screens.indexOf(base) });
    setRightTab("ai");
    setAsk({ mode: "generate", prompt: statePrompt(base, kind), state: { of: base.id, kind } });
  };

  const fixFinding = (fix: Fix) => {
    setServerIssues(null);
    dispatch({ type: "edit", design: applyFix(design, screenIndex, fix) });
    if (fix.do === "dark") setLook({ by: "themes", large: false });
    setToast({ kind: "ok", text: "Correction faite. Annuler avec Ctrl+Z." });
  };
  const pickFinding = (f: Finding) => {
    setLook(lookFor(f, look));
    dispatch({ type: "select", id: f.ids[0] });
  };

  const addScreen = () => {
    const ids = new Set(design.screens.map((s) => s.id));
    let n = design.screens.length + 1;
    while (ids.has(`screen-${n}`)) n++;
    const s = blankScreen(`screen-${n}`, `Écran ${n}`, screen?.device ?? "iphone-15");
    dispatch({ type: "edit", design: { ...design, screens: [...design.screens, s] }, screen: design.screens.length, select: null });
  };

  const removeScreen = () => {
    const rest = withoutScreen(design, screen.id);
    if (!rest.screens.length) return;
    const states = Object.keys(statesOf(design, screen.id)).length;
    const also = states ? ` ${states > 1 ? `Ses ${states} états seront supprimés` : "Son état sera supprimé"} aussi.` : "";
    const n = linksTo(design, screen.id);
    const links = n ? ` ${n} lien${n > 1 ? "s" : ""} vers cet écran ${n > 1 ? "seront retirés" : "sera retiré"}.` : "";
    setConfirm({
      message: `Supprimer l'écran « ${screen.name} » ?${also}${links} (Annuler avec Ctrl+Z reste possible.)`,
      confirmLabel: "Supprimer l'écran",
      run: () => dispatch({ type: "edit", design: pruneLinks(rest).design, select: null }),
    });
  };

  /* ---------- Fichiers ---------- */

  /** Le projet dont les photos arrivent : un autre ouvert entre-temps les arrête. */
  const bringing = useRef<string | null>(null);
  const bringPhotos = async (projectId: string) => {
    bringing.current = projectId;
    const before = photos.list();
    savedPhotos.current = before;
    try {
      const missed = await loadPhotos(api, projectId, photos, () => bringing.current === projectId);
      if (bringing.current !== projectId) return;
      if (missed) say(`${missed} photo${missed > 1 ? "s n'ont" : " n'a"} pas pu être lue${missed > 1 ? "s" : ""}. Rouvrez le projet pour réessayer.`, true);
      savedPhotos.current = photos.list();
    } catch (e) {
      // Un projet vide n'a rien à lire ; sinon on dit ce qui manque.
      if (bringing.current === projectId && designRef.current && placedPhotos(designRef.current).size) say(`Les photos du projet n'ont pas pu être lues. ${explain(e)}`, true);
    }
  };

  /** `online` : le code écrit à la main, enregistré avec ce projet. */
  const replaceDesign = (d: Design, newLink: CloudLink | null, online: EditedCode = {}) => {
    const code = (newLink && !Object.keys(online).length && codeLeftHere(newLink.projectId)) || online;
    dispatch({ type: "load", design: d, code });
    savedCode.current = newLink ? online : null;
    // Un fichier rouvert dans ce navigateur y retrouve ses photos ; un autre projet a les siennes.
    if (!newLink || newLink.projectId !== link?.projectId) {
      const placed = placedPhotos(d);
      photos.open(newLink ? [] : photos.list().filter((p) => placed.has(p.name)));
    }
    if (newLink) void bringPhotos(newLink.projectId);
    // Les exemples ouverts ici allaient avec l'ancien design.
    if (!newLink || newLink.projectId !== link?.projectId) samples.open(null);
    setLink(newLink);
    savedDesign.current = newLink ? d : null;
    setServerIssues(null);
    setConflict(null);
    setTheme(d.screens[0]?.theme ?? "light");
    setStarting(null);
    setPage(null);
    setGuide(null);
    setZoom(null);
  };

  /** Démarre avec le modèle choisi, rangé dans le projet en ligne vide s'il y en a un. */
  const startWith = (d: Design) => {
    replaceDesign(d, starting?.into ?? null);
    savedDesign.current = null;
    setRightTab("props");
    setPane("stage");
    // Un écran vide se remplit ; un modèle se découvre par ses pages.
    setLeftTab(d.screens.length > 1 ? (wide ? "pages" : "layers") : "add");
  };

  /** Scénario guidé : la boutique d'exemple, ouverte sur la fiche produit. */
  const startGuide = () => {
    const d = guideDesign();
    replaceDesign(d, null);
    dispatch({ type: "screen", index: d.screens.findIndex((s) => s.id === GUIDE_SCREEN) });
    setRightTab("props");
    setPane("stage");
    setLeftTab("layers");
    setGuide({ step: 0, start: d });
  };

  const step = guide ? guideStep(guide.step, guide.start, { design, selected, previewed: page === "preview" ? previewed : null, exporting: page === "export" }) : 0;
  useEffect(() => {
    setGuide((g) => (g && g.step !== step ? { ...g, step } : g));
  }, [step]);

  const visit = (to: PagePlace) => {
    if (to === "guide" || to === "catalog") return setPage(to);
    setPage(null);
    // Rien n'est encore choisi : il n'y a pas de studio à montrer.
    if (to === "studio") return setStarting((s) => (s?.first ? { ...s, step: "language" } : null));
    setStarting((s) => ({ ...(s ?? { first: false, target: design.target }), step: to }));
  };
  usePlace(page === "guide" || page === "catalog" ? page : starting ? starting.step : "studio", visit);

  const guarded = (message: string, run: () => void) => {
    if (dirty || review.total > 0 || (!link && state.past.length > 0)) setConfirm({ message, confirmLabel: "Continuer", run });
    else run();
  };

  const fileInput = useRef<HTMLInputElement>(null);
  const importFile = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) return setToast({ kind: "error", text: "Fichier trop gros (2 Mio au plus)." });
    const text = await file.text();
    const r = validateText(text);
    if (!canOpen(r)) return setToast({ kind: "error", text: `Fichier illisible : ${r.issues[0]?.message ?? "format inconnu"}.` });
    replaceDesign(JSON.parse(text) as Design, null);
    setToast({ kind: r.ok ? "ok" : "error", text: r.ok ? `« ${file.name} » ouvert.` : `« ${file.name} » ouvert avec ${r.issues.length} problème(s) à corriger.` });
  };

  const exportFile = () => {
    const blob = new Blob([JSON.stringify(design, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(design);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /* ---------- En ligne ---------- */

  /** `safe` : déjà vérifié (vrai : rien à perdre ici) ; sinon, l'éditeur juge d'après ce qu'il a vu changer. */
  const openProject = async (p: Project, safe?: boolean) => {
    try {
      const [stored, online] = await Promise.all([api.getDesign(p.id), api.getCode(p.id)]);
      const run = () => {
        if (stored) {
          const r = validateDesign(stored.document);
          if (!canOpen(r)) return setToast({ kind: "error", text: "Le design en ligne est illisible par cet éditeur." });
          replaceDesign(stored.document, { orgId: p.org_id, projectId: p.id, projectName: p.name, revision: stored.revision }, online);
        } else if (starting) {
          setStarting({ ...starting, into: { orgId: p.org_id, projectId: p.id, projectName: p.name, revision: null } });
        } else {
          // Projet sans design : on y attache le design en cours.
          setLink({ orgId: p.org_id, projectId: p.id, projectName: p.name, revision: null });
          savedDesign.current = null;
        }
        setCloudOpen(false);
        setToast({ kind: "ok", text: stored && p.role === "viewer" ? `« ${p.name} » ouvert. Vous pouvez le regarder et l'essayer, pas l'enregistrer.` : stored ? `« ${p.name} » ouvert (révision ${stored.revision}).` : `« ${p.name} » n'a pas encore de design : ${starting ? "le modèle choisi" : "le design en cours"} y sera enregistré.` });
      };
      const message = "Ouvrir ce projet remplace le design en cours. Continuer ?";
      if (stored && safe === undefined) guarded(message, run);
      else if (safe === false) setConfirm({ message: stored ? message : `« ${p.name} » n'a pas encore de design. Y ranger celui en cours ?`, confirmLabel: "Continuer", run });
      else run();
    } catch (e) {
      setToast({ kind: "error", text: explain(e) });
    }
  };

  /** Rien n'a changé ici depuis le dernier enregistrement en ligne, même après une page rechargée. */
  const savedOnline = async (): Promise<boolean> => {
    if (!link?.revision || review.total) return false;
    try {
      await photos.ready;
      const [base, online, sent] = await Promise.all([api.versionDocument(link.projectId, link.revision), api.getCode(link.projectId), api.photos(link.projectId)]);
      return same(upgradeDesign(base), upgradeDesign(design)) && same(online, edits) && photos.list().every((x) => sent.some((y) => y.sha256 === x.sha256));
    } catch {
      return false;
    }
  };

  // « Ouvrir » dans l'espace client : `/?projet=…`.
  const wantedProject = useRef(new URLSearchParams(location.search).get("projet"));
  useEffect(() => {
    const id = wantedProject.current;
    if (!id || !validatorReady) return;
    if (!session) {
      // La connexion gardée est relue avant de demander de se connecter.
      let alive = true;
      auth.restore().then((s) => alive && !s && setCloudOpen(true), () => alive && setCloudOpen(true));
      return () => {
        alive = false;
      };
    }
    wantedProject.current = null;
    window.history.replaceState(null, "", window.location.pathname);
    setCloudOpen(false);
    if (link?.projectId === id) return;
    void (async () => {
      try {
        const [p, safe] = await Promise.all([api.project(id), draft ? savedOnline() : true]);
        await openProject(p, safe);
      } catch (e) {
        setToast({ kind: "error", text: explain(e) });
      }
    })();
  }, [session, validatorReady]);

  /** Le code écrit à la main va avec la révision du design qui vient d'être enregistrée. */
  const saveCode = async (projectId: string, revision: number, overwrite = false) => {
    // Première révision et rien d'écrit à la main : il n'y a rien à ranger.
    const nothing = revision === 1 && Object.keys(edits).length === 0;
    if (overwrite || (savedCode.current !== edits && !nothing)) await api.saveCode(projectId, edits, revision);
    savedCode.current = edits;
    try {
      localStorage.removeItem(oldCodeKey(projectId));
    } catch {
      // Stockage refusé : il n'y avait rien à reprendre.
    }
  };

  /** Les photos partent après le design : lui est déjà en sûreté si l'une d'elles est refusée. */
  const savePhotos = async (projectId: string) => {
    await photos.ready;
    const sent = photos.list();
    await sendPhotos(api, projectId, photos, true);
    savedPhotos.current = sent;
  };

  // Le téléphone montre aussi les photos pas encore enregistrées.
  const phoneProject = phone.live?.projectId;
  useEffect(() => {
    if (phoneProject) void sendPhotos(api, phoneProject, photos, false).catch(() => undefined);
  }, [api, phoneProject, pictures]);

  const save = async (overwriteRevision?: number) => {
    if (!link || saving) return;
    if (report && !report.ok) return setToast({ kind: "error", text: "Corrigez d'abord les problèmes listés : le serveur refuserait ce design." });
    setSaving(true);
    try {
      const saved = await api.saveDesign(link.projectId, design, overwriteRevision ?? link.revision);
      setLink({ ...link, revision: saved.revision });
      savedDesign.current = design;
      await saveCode(link.projectId, saved.revision, overwriteRevision !== undefined);
      await savePhotos(link.projectId);
      setConflict(null);
      setServerIssues(null);
      const waiting = review.total ? ` ${review.total} changement${review.total > 1 ? "s" : ""} à relire : pas encore dans le design.` : "";
      setToast({ kind: "ok", text: `Enregistré en ligne (révision ${saved.revision}).${waiting}` });
    } catch (e) {
      if (e instanceof ApiError && e.code === "revision_conflict") setConflict(e.currentRevision ?? null);
      else if (e instanceof ApiError && e.code === "invalid_design") setServerIssues(e.issues);
      if (e instanceof ApiError && e.code === "unauthorized" && session?.kind === "supabase") auth.restore().catch(() => undefined);
      setToast({ kind: "error", text: explain(e) });
    } finally {
      setSaving(false);
    }
  };

  const reloadFromServer = async () => {
    if (!link) return;
    try {
      const [stored, online] = await Promise.all([api.getDesign(link.projectId), api.getCode(link.projectId)]);
      if (stored) replaceDesign(stored.document, { ...link, revision: stored.revision }, online);
      setToast({ kind: "ok", text: "Version du serveur chargée." });
    } catch (e) {
      setToast({ kind: "error", text: explain(e) });
    }
  };

  /** Une version plus récente vient d'arriver en ligne : elle se montre ici, sans rien perdre de ce qui n'est pas enregistré. */
  const takeOnline = async (stored: StoredDesign) => {
    if (!link?.revision) return;
    const wanted = link;
    // Après une page rechargée, la version de départ se relit en ligne.
    const [online, base] = await Promise.all([api.getCode(wanted.projectId), savedDesign.current ?? api.versionDocument(wanted.projectId, link.revision)]);
    const latest = latestRef.current;
    // Pendant un enregistrement ou un texte en cours d'écriture, on attend le tour suivant.
    if (latest.saving || latest.link !== wanted || document.querySelector(".text-edit")) return;
    const theirs = upgradeDesign(stored.document);
    if (!canOpen(validateDesign(theirs))) return;
    const mine = latest.design;
    const start = upgradeDesign(base);
    const clean = same(start, mine);
    const together = clean ? theirs : mergeDesigns(start, mine, theirs);
    const codeKept = savedCode.current !== latest.edits && !same(online, latest.edits) && Object.keys(latest.edits).length > 0;
    if (!together || !validateDesign(together).ok || (codeKept && !same(online, savedCode.current ?? {}))) return setConflict(stored.revision);
    // La page ouverte et l'élément choisi le restent, s'ils existent encore.
    const at = latest.design.screens[latest.screenIndex]?.id;
    const index = together.screens.findIndex((s) => s.id === at);
    const select = index >= 0 && latest.selected && findById(together.screens[index].root, latest.selected) ? latest.selected : null;
    dispatch({ type: "edit", design: together, code: codeKept ? latest.edits : online, screen: Math.max(0, index), select });
    savedDesign.current = theirs;
    savedCode.current = online;
    setLink({ ...wanted, revision: stored.revision });
    setServerIssues(null);
    say(`Mis à jour depuis le projet en ligne : ${whatChanged(start, theirs)}.${clean ? "" : " Vos changements sont gardés : pensez à les enregistrer."}`);
    const allSent = savedPhotos.current === photos.list();
    await loadPhotos(api, wanted.projectId, photos, () => latestRef.current.link?.projectId === wanted.projectId);
    if (allSent) savedPhotos.current = photos.list();
  };
  // Lu après une attente : l'état du moment, pas celui du départ.
  const latestRef = useRef({ design, edits, selected, screenIndex, link, saving });
  latestRef.current = { design, edits, selected, screenIndex, link, saving };
  useOnline({ api, link, active: !!session && !starting && !saving && conflict === null && review.total === 0, take: takeOnline });

  const createProject = async (orgId: string, name: string) => {
    const p = await api.createProject(orgId, name);
    const saved = await api.saveDesign(p.id, design, null).catch((e) => {
      setLink({ orgId, projectId: p.id, projectName: p.name, revision: null });
      throw e;
    });
    setLink({ orgId, projectId: p.id, projectName: p.name, revision: saved.revision });
    savedDesign.current = design;
    await saveCode(p.id, saved.revision);
    await savePhotos(p.id);
    setCloudOpen(false);
    setToast({ kind: "ok", text: `Projet « ${p.name} » créé et enregistré (révision ${saved.revision}).` });
  };

  /* ---------- Clavier ---------- */

  // L'écran rempli se regarde ; il se modifie dans les autres outils.
  const showsData = rightTab === "data" && sampleCheck.views.length > 0;
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyHandler.current = (e: KeyboardEvent) => {
    if (starting) return;
    if (page) {
      if (e.key === "Escape" && !phoneOpen && !cloudOpen) setPage(null);
      return;
    }
    const target = e.target as HTMLElement | null;
    const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (link) void save();
      return;
    }
    if (circling && e.key === "Escape") return setCircling(false);
    if (placing.held && e.key === "Escape") return placing.cancel();
    if (typing) return;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
    } else if (!selected || rightTab === "compare" || rightTab === "contract" || rightTab === "history" || rightTab === "flow" || rightTab === "check" || rightTab === "review" || showsData) {
      return;
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      layerActions.remove(selected);
    } else if (mod && e.key.toLowerCase() === "d") {
      e.preventDefault();
      layerActions.duplicate(selected);
    } else if (e.altKey && e.key === "ArrowUp") {
      e.preventDefault();
      layerActions.move(selected, -1);
    } else if (e.altKey && e.key === "ArrowDown") {
      e.preventDefault();
      layerActions.move(selected, 1);
    } else if (e.key === "Escape") {
      dispatch({ type: "select", id: null });
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  if (!screen) return null;
  const openCount = countOpen(screen.root);
  const showNotes = (id: string) => {
    dispatch({ type: "select", id: id === screen.root.id ? null : id });
    setRightTab("notes");
  };
  const selectedEl = selected ? findById(screen.root, selected) : null;

  const confirmBanner = confirm ? (
        <div className="banner" role="alertdialog" aria-label="Confirmation">
          <span>{confirm.message}</span>
          <button
            type="button"
            className="danger"
            onClick={() => {
              confirm.run();
              setConfirm(null);
            }}
          >
            {confirm.confirmLabel}
          </button>
          <button type="button" onClick={() => setConfirm(null)}>
            Annuler
          </button>
        </div>
      ) : null;
  const toastBox = toast ? (
        <div className={`toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      ) : null;
  const cloudPanel = cloudOpen ? <CloudPanel auth={auth} api={api} session={session} link={link} onOpen={(p) => void openProject(p)} onCreate={starting ? undefined : createProject} onClose={() => setCloudOpen(false)} /> : null;

  if (page === "guide") {
    return (
      <div className="app">
        <GuidePage warning={!starting?.first && (!link || dirty) ? design.project : undefined} onStart={startGuide} onClose={() => setPage(null)} onNew={() => visit("language")} onModels={() => {
          // Le langage se change en haut de la page des modèles.
          setStarting((s) => ({ ...(s ?? { first: false }), step: "model", target: s?.target ?? design.target ?? null }));
          setPage(null);
        }} />
      </div>
    );
  }

  if (page === "catalog") {
    return (
      <div className="app">
        {confirmBanner}
        {toastBox}
        <CatalogPage
          api={api}
          teams={teamGuides}
          signedIn={!!session}
          current={starting ? (starting.target ?? undefined) : design.target}
          onUse={(id) => {
            setPage(null);
            if (starting) return setStarting({ ...starting, step: "model", target: id });
            setTarget(id);
            setRightTab("project");
          }}
          onDone={(text, failed) => setToast({ kind: failed ? "error" : "ok", text })}
          onConfirm={(message, confirmLabel, run) => setConfirm({ message, confirmLabel, run })}
          onOpenCloud={() => setCloudOpen(true)}
          onClose={() => setPage(null)}
        />
        {cloudPanel}
      </div>
    );
  }

  if (starting) {
    return (
      <div className="app">
        {confirmBanner}
        {toastBox}
        <StartPage
          step={starting.step}
          target={starting.target}
          onStep={(step, target) => setStarting({ ...starting, step, target })}
          current={starting.first ? undefined : design}
          unsaved={!link || dirty}
          into={starting.into?.projectName}
          signedIn={!!session}
          canOpenFile={validatorReady}
          onStart={startWith}
          onBack={() => setStarting(null)}
          onFile={(f) => guarded("Ouvrir ce fichier remplace le design en cours. Continuer ?", () => void importFile(f))}
          onExport={exportFile}
          onOpenCloud={() => setCloudOpen(true)}
          onGuide={() => setPage("guide")}
          teamGuides={teamGuides.items}
          onCatalog={() => setPage("catalog")}
        />
        {cloudPanel}
      </div>
    );
  }

  const phoneDialog = phoneOpen ? (
    <PhoneDialog
      state={phone}
      apiUrl={apiUrl}
      signedIn={!!session}
      link={link}
      valid={!!report?.ok}
      onOpenCloud={() => {
        setPhoneOpen(false);
        setCloudOpen(true);
      }}
      onClose={() => setPhoneOpen(false)}
    />
  ) : null;
  const target = findTarget(design.target);
  const size = DEVICES[screen.device] ?? DEVICES["iphone-15"];
  const onCanvas = rightTab !== "review" && rightTab !== "compare" && rightTab !== "flow" && rightTab !== "check" && rightTab !== "history" && !showsData;
  const openPalette = () => {
    setLeftTab("add");
    setPane("parts");
    // La recherche décrit ce qu'on veut avec ses mots.
    setTimeout(() => document.querySelector<HTMLInputElement>(".palette-search")?.focus());
  };
  // Le scénario guidé se joue sur le téléphone.
  const view = guide ? "phone" : code.view;
  const promptBar = <PromptBar target={place ? "un ajout à la place choisie" : selectedEl && selectedEl.id !== screen.root.id ? `« ${shownName(selectedEl)} »` : `l'écran « ${screen.name} »`} busy={aiBusy} onAsk={promptAi} />;
  const zoomBy = (d: number) => setZoom((z) => Math.min(2, Math.max(0.3, Math.round(((z ?? fit) + d) * 10) / 10)));

  return (
    <div className="app studio">
      <header className="topbar">
        <HomeLink />
        <div className="project">
          <input className="project-name" aria-label="Nom du design" value={design.project} onChange={(e) => e.target.value.trim() && dispatch({ type: "edit", design: { ...design, project: e.target.value }, mergeKey: "project" })} />
          <button type="button" className="target-chip" onClick={() => setRightTab("project")} title="Le langage du projet : il se change dans l'onglet Projet">
            {target?.name ?? teamGuides.items.find((g) => g.stored.target === design.target)?.stored.profile.name ?? design.target ?? "Choisir le langage"}
          </button>
        </div>
        <div className="toolbar" role="toolbar" aria-label="Actions">
          <button type="button" className="quiet square" onClick={undo} disabled={!state.past.length} aria-label="Annuler (Ctrl+Z)" title="Annuler (Ctrl+Z)">
            <UiIcon name="undo" />
          </button>
          <button type="button" className="quiet square" onClick={redo} disabled={!state.future.length} aria-label="Rétablir (Ctrl+Maj+Z)" title="Rétablir (Ctrl+Maj+Z)">
            <UiIcon name="redo" />
          </button>
          <button type="button" onClick={() => setStarting({ first: false, step: "language", target: design.target })} title="Nouveau : choisir un langage et un modèle">
            <UiIcon name="file" size={18} /> <span className="word">Nouveau</span>
          </button>
          <button type="button" onClick={() => fileInput.current?.click()} disabled={!validatorReady} title="Ouvrir un fichier .wordmobile.json">
            <UiIcon name="project" size={18} /> <span className="word">Ouvrir…</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) guarded("Ouvrir ce fichier remplace le design en cours. Continuer ?", () => void importFile(f));
            }}
          />
        </div>
        <div className="stage-bar" role="toolbar" aria-label="Affichage">
          {onCanvas && rightTab !== "contract" && !guide ? (
            <div className="view-choice" role="group" aria-label="Vue">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" aria-pressed={view === v.id} title={v.title} onClick={() => code.setView(v.id)}>
                  {v.label}
                </button>
              ))}
            </div>
          ) : null}
          <button type="button" className="square" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title={`Aperçu clair ou sombre (en ce moment : ${theme === "dark" ? "sombre" : "clair"})`}>
            <UiIcon name={theme === "dark" ? "moon" : "sun"} size={18} />
            <span className="sr-only">{theme === "dark" ? "☾ Sombre" : "☀ Clair"}</span>
          </button>
          {onCanvas ? (
            <button type="button" className="square replay" aria-label="Rejouer les animations" title="Rejouer les animations d'apparition de l'écran (coupées si votre système demande de réduire les animations)" onClick={() => setRun((n) => n + 1)}>
              <UiIcon name="replay" size={18} />
            </button>
          ) : null}
        </div>
        <div className="cloud">
          <ValidationBadge report={report} error={validatorError} />
          {link ? (
            <>
              <span className="link-info" title={`Projet en ligne : ${link.projectName}`}>
                {/* Le nom est déjà à gauche ; il ne revient ici que s'il diffère. */}
                {[link.projectName === design.project ? "En ligne" : link.projectName, link.revision ? `r${link.revision}` : null, dirty ? "modifié" : null].filter(Boolean).join(" · ")}
              </span>
              <button type="button" onClick={() => void save()} disabled={saving || !session} title={session ? "Enregistrer en ligne (Ctrl+S)" : "Connectez-vous pour enregistrer"}>
                {saving ? "Enregistrement…" : "Enregistrer"}
              </button>
            </>
          ) : null}
          <button type="button" onClick={() => setPhoneOpen(true)} title="Voir le design en direct sur un vrai téléphone">
            <UiIcon name="phone" size={18} /> <span className="word">{phone.live ? (phone.live.watching ? "● Téléphone connecté" : "○ Téléphone attendu") : "Sur téléphone"}</span>
          </button>
          <button type="button" onClick={() => setPage("preview")} title="Tester l'application en plein écran">
            <UiIcon name="play" size={16} /> <span className="name">Aperçu</span>
          </button>
          <button type="button" className="primary" onClick={() => setPage("export")} title="Le brief pour Claude Code et le fichier du design">
            Exporter
          </button>
          <button type="button" onClick={() => setCloudOpen(true)}>
            <UiIcon name={session ? "project" : "user"} size={18} /> <span className="name">{session ? "Projets en ligne" : "Se connecter"}</span>
          </button>
          {session ? (
            <a className="space-button" href="/espace" title="Mon espace : projets, connecteurs, compte">
              <UiIcon name="user" size={18} /> <span className="sr-only">Mon espace</span>
            </a>
          ) : null}
        </div>
      </header>

      {confirmBanner}
      {conflict !== null ? (
        <div className="banner" role="alert">
          <span>Quelqu'un a enregistré ce design pendant que vous le modifiiez{conflict ? ` (révision ${conflict})` : ""}. Rien n'a été écrasé.</span>
          <button type="button" onClick={() => void reloadFromServer()}>
            Charger la version en ligne (perdre mes changements)
          </button>
          <button type="button" className="danger" onClick={() => conflict && void save(conflict)}>
            Garder la mienne (remplacer la version en ligne)
          </button>
        </div>
      ) : null}
      {toastBox}

      <main className={`workspace pane-${pane}`}>
        <aside className="left">
          <div className="tabs" role="tablist" aria-label="À gauche">
            {LEFT.map((t) => (
              <button key={t.id} role="tab" aria-selected={leftTab === t.id} onClick={() => setLeftTab(t.id)}>
                <UiIcon name={t.icon} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
          <div className="left-panel">
          {EXPLAINED[leftTab] ? <Explain key={leftTab} id={EXPLAINED[leftTab]} /> : null}
          {leftTab === "pages" ? (
            <PagesPanel
              label={inPictures ? "Écrans" : "Pages en images"}
              screens={design.screens.map((s, index) => ({ screen: s, index })).filter((x) => isListed(screen, x.screen))}
              tokens={design.tokens}
              theme={theme}
              current={screenIndex}
              onOpen={(index) => {
                dispatch({ type: "screen", index });
                setPane("stage");
              }}
              onAdd={addScreen}
            />
          ) : null}
          {leftTab === "add" ? (
            <Palette
              onAdd={(entry) => {
                add(entry);
                setPane("stage");
              }}
              dnd={dnd}
            />
          ) : leftTab === "library" ? (
            <LibraryPanel
              design={design}
              screen={screenIndex}
              selected={selectedEl}
              project={link?.projectName ?? design.project}
              onApply={(next, text) => {
                setServerIssues(null);
                dispatch({ type: "edit", design: next });
                setRun((n) => n + 1);
                setToast({ kind: "ok", text });
                setPane("stage");
              }}
            />
          ) : leftTab === "photos" ? (
            <PhotosPanel
              design={design}
              held={placing.held}
              waiting={placing.waiting}
              busy={placing.busy}
              onImport={(files) => void placing.add(files)}
              onPick={placing.pick}
              onCancel={placing.cancel}
              onRename={placing.rename}
              onRemove={placing.remove}
            />
          ) : leftTab === "layers" ? (
            <>
              <h3 className="layers-title">Éléments de l'écran</h3>
              <Layers root={screen.root} selected={selected} flagged={flagged} actions={layerActions} dnd={dnd} />
              <button type="button" className="add-element" onClick={openPalette}>
                + Ajouter un élément
              </button>
            </>
          ) : null}
          <button type="button" className="link guide-link" onClick={() => setPage("guide")}>
            Guide du studio
          </button>
          </div>
        </aside>

        <section className="center">
          {inPictures ? null : <div className="screen-bar">
            <nav className="screens" aria-label="Écrans">
              {design.screens.map((s, i) => isListed(screen, s) && (
                <button key={`${s.id}-${i}`} ref={i === screenIndex ? activeScreen : undefined} type="button" className={i === screenIndex ? "active" : undefined} aria-current={i === screenIndex ? "true" : undefined} onClick={() => dispatch({ type: "screen", index: i })}>
                  {s.name}
                </button>
              ))}
            </nav>
            <button type="button" className="quiet add-screen" onClick={addScreen} title="Ajouter un écran">
              + Écran
            </button>
          </div>}
          {rightTab === "compare" ? (
            <CompareView state={comparison} screen={screen} tokens={design.tokens} theme={theme} picked={picked} onPick={pick} />
          ) : rightTab === "contract" ? (
            <ContractView state={contract} screen={screen} picked={change} onPick={setChange} />
          ) : rightTab === "flow" ? (
            <FlowView state={flow} scenario={scenario} design={design} theme={theme} />
          ) : rightTab === "check" ? (
            <CheckView state={check} screen={screen} tokens={design.tokens} theme={theme} look={look} onLook={setLook} selected={selected} onSelect={(id) => dispatch({ type: "select", id })} />
          ) : showsData && samples.data ? (
            <DataView check={sampleCheck} data={samples.data} screen={screen} tokens={design.tokens} theme={theme} selected={selected} onSelect={(id) => dispatch({ type: "select", id })} />
          ) : rightTab === "review" ? (
            <ReviewView state={review} design={design} screenIndex={screenIndex} theme={theme} />
          ) : rightTab === "history" ? (
            <HistoryView state={history} theme={theme} picked={selected} onPick={pickInHistory} />
          ) : (
            <div className={`stage-split view-${view}`}>
              {view === "code" ? null : (
                <div className="stage-main">
                  <Canvas screen={screen} dnd={dnd} tokens={design.tokens} theme={theme} selected={selected} flagged={flagged} onSelect={choose} onNotes={showNotes} onWrite={(id, { field, value }) => setRoot(updateElement(screen.root, id, { [field]: value }), undefined, id)} place={place} circling={circling} onZone={chooseZone} zoom={zoom} onFit={setFit} actions={selectionActions} photo={{ held: !!placing.held, put: placing.put }} run={run} />
                  <div className="dock">
                    <div className="stage-zoom" role="toolbar" aria-label="Zoom">
                      <button type="button" className="quiet square" aria-label="Réduire" title="Réduire" onClick={() => zoomBy(-0.1)}>
                        −
                      </button>
                      <button type="button" className="quiet" onClick={() => setZoom(null)} title={`${size.label}, ${size.width} × ${size.height} points. Cliquer pour remplir la place`}>
                        {Math.round((zoom ?? fit) * 100)} %
                      </button>
                      <button type="button" className="quiet square" aria-label="Agrandir" title="Agrandir" onClick={() => zoomBy(0.1)}>
                        +
                      </button>
                    </div>
                  {placing.held ? (
                    <div className="zone-bar photo-held" role="status">
                      <span className="zone-bar-text">
                        <strong>Touchez l'endroit exact</strong> <span className="muted">sur le téléphone : une image pour y mettre « {placing.held} », ou l'espace entre deux éléments.</span>
                      </span>
                      <button type="button" onClick={placing.cancel}>
                        Annuler
                      </button>
                    </div>
                  ) : null}
                  {placing.held ? null : <ZoneBar
                    root={screen.root}
                    selected={selectedEl}
                    place={place}
                    circling={circling}
                    onCircle={() => setCircling((on) => !on)}
                    onAdd={(key) => {
                      add(CATALOG.find((e) => e.key === key)!);
                      setRightTab("props");
                      setPane("stage");
                    }}
                    onPhoto={openPhotos}
                    onMore={openPalette}
                    onAskInsert={() => askAi("insert")}
                    onAskEdit={() => askAi("edit")}
                    onProps={() => setRightTab("props")}
                    onPlace={() => {
                      const at = selected && placeNear(screen.root, selected);
                      if (at) choose(selected, at);
                    }}
                    onClear={() => choose(null)}
                  />}
                  {promptBar}
                  </div>
                </div>
              )}
              {view === "phone" ? null : (
                <CodePane
                  code={code}
                  design={design}
                  onUndo={undo}
                  onRedo={redo}
                  screenId={screen.id}
                  rootId={screen.root.id}
                  selected={selected}
                  onSelect={(screenId, id) => dispatch({ type: "select", id, screen: design.screens.findIndex((s) => s.id === screenId) })}
                />
              )}
              {view === "code" ? <div className="dock">{promptBar}</div> : null}
            </div>
          )}
          <IssuesPanel
            issues={issues}
            source={serverIssues ? "server" : "local"}
            onPick={(i) => {
              const loc = locateIssue(design, i.path);
              if (loc) dispatch({ type: "select", id: loc.elementId, screen: loc.screen });
              if (i.path.startsWith("tokens")) setRightTab("tokens");
            }}
          />
        </section>

        <aside className="right">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={rightTab === "props"} onClick={() => setRightTab("props")}>
              Style
            </button>
            <button role="tab" aria-selected={rightTab === "tokens"} onClick={() => setRightTab("tokens")}>
              Thème
            </button>
            <button role="tab" aria-selected={rightTab === "motion"} onClick={() => setRightTab("motion")}>
              Animation
            </button>
          </div>
          {/* Toujours monté (caché sinon) : une demande en cours continue d'être suivie. */}
          <div hidden={rightTab !== "ai"}>
            <AiPanel api={api} active={rightTab === "ai"} signedIn={!!session} link={link} design={design} screenIndex={screenIndex} selected={selected} place={place} ask={ask} onBusy={setAiBusy} pending={screen ? (review.counts.get(screen.id) ?? 0) : 0} taste={taste} onApply={applyAi} onPropose={proposeAi} onReview={() => setRightTab("review")} onUndo={undoAi} onOpenCloud={() => setCloudOpen(true)} />
          </div>
          {rightTab === "flow" ? (
            <FlowPanel
              state={flow}
              scenario={scenario}
              design={design}
              onCreatePages={() => addPages()}
              onEdit={(screenId, id) => {
                dispatch({ type: "select", id, screen: design.screens.findIndex((s) => s.id === screenId) });
                setRightTab("props");
              }}
              onScreen={(id) => {
                dispatch({ type: "screen", index: design.screens.findIndex((s) => s.id === id) });
                setRightTab("props");
              }}
            />
          ) : null}
          {rightTab === "states" ? <StatesPanel design={design} screen={screen} onCreate={addStates} onAskAi={askState} onScreen={(id) => dispatch({ type: "screen", index: design.screens.findIndex((s) => s.id === id) })} /> : null}
          {rightTab === "notes" ? (
            <NotesPanel
              design={design}
              screenIndex={screenIndex}
              selected={selected}
              link={link}
              dirty={dirty}
              onChange={(root) => setRoot(root)}
              onSelect={(id) => dispatch({ type: "select", id })}
              onScreen={(index) => dispatch({ type: "screen", index })}
              onOpenCloud={() => setCloudOpen(true)}
            />
          ) : null}
          {rightTab === "project" ? (
            <>
              <TargetField
                target={design.target}
                teams={link ? teamGuides.items.filter((g) => g.org.id === link.orgId) : teamGuides.items}
                onChange={setTarget}
                onCatalog={() => setPage("catalog")}
              />
              <ServicesField services={design.services} onChange={setServices} />
              <ProjectPanel api={api} active signedIn={!!session} link={link} design={design} onAdopt={adoptProject} onUndo={undoAdopt} onOpenCloud={() => setCloudOpen(true)} />
            </>
          ) : null}
          {rightTab === "data" ? (
            <DataPanel
              key={screen.id}
              state={samples}
              check={sampleCheck}
              design={design}
              screen={screen}
              selected={selected}
              online={!!session && !!link}
              projectName={link?.projectName}
              inPreview={realPreview}
              onPreview={setRealPreview}
              onDesign={(d) => {
                setServerIssues(null);
                dispatch({ type: "edit", design: d });
              }}
              onRoot={(root) => setRoot(root)}
              onPick={(f) => dispatch({ type: "select", id: f.ids[0] })}
              onFix={(fix) => {
                setServerIssues(null);
                dispatch({ type: "edit", design: applyFix(design, screenIndex, fix) });
              }}
              onEdit={(f) => {
                dispatch({ type: "select", id: f.ids[0] });
                setRightTab("props");
              }}
            />
          ) : null}
          {rightTab === "check" ? (
            <CheckPanel
              state={check}
              design={design}
              screenIndex={screenIndex}
              selected={selected}
              onPick={pickFinding}
              onFix={fixFinding}
              onEdit={(f) => {
                dispatch({ type: "select", id: f.ids[0] });
                setRightTab("props");
              }}
              onScreen={(index) => dispatch({ type: "screen", index })}
            />
          ) : null}
          {rightTab === "review" ? (
            <ReviewPanel state={review} design={design} screenIndex={screenIndex} taste={taste} onDecide={decideReview} onScreen={(index) => dispatch({ type: "screen", index })} onAskAi={() => setRightTab("ai")} />
          ) : null}
          {rightTab === "compare" ? (
            <ComparePanel state={comparison} signedIn={!!session} link={link} screen={screen} tokens={design.tokens} theme={theme} picked={picked} onPick={pick} />
          ) : null}
          {rightTab === "contract" ? (
            <ContractPanel
              state={contract}
              signedIn={!!session}
              link={link}
              screens={design.screens}
              screen={screen}
              theme={theme}
              picked={change}
              onPick={setChange}
              onOpen={(id, t) => {
                dispatch({ type: "screen", index: design.screens.findIndex((s) => s.id === id) });
                setTheme(t);
              }}
              onOpenCloud={() => setCloudOpen(true)}
              onConfirm={(message, confirmLabel, run) => setConfirm({ message, confirmLabel, run })}
              onDone={(text) => setToast({ kind: "ok", text })}
            />
          ) : null}
          {rightTab === "history" ? (
            <HistoryPanel
              state={history}
              signedIn={!!session}
              link={link}
              screen={screen}
              picked={selected}
              onPick={pickInHistory}
              onKeep={(name) => history.keepVariant(name, variantDocument(design, screenIndex))}
              onTakeScreen={takeScreen}
              onTakeDesign={takeDesign}
              onConfirm={(message, confirmLabel, run) => setConfirm({ message, confirmLabel, run })}
              onOpenCloud={() => setCloudOpen(true)}
            />
          ) : null}
          {rightTab === "tokens" ? <TokensPanel design={design} onChange={setTokens} /> : null}
          {rightTab === "motion" ? (
            selectedEl ? (
              <MotionPanel root={screen.root} el={selectedEl} tokens={design.tokens} commit={setRoot} onAddMotion={() => setTokens(withDefaultMotion(design.tokens))} />
            ) : (
              <p className="notice">Choisissez un élément sur le téléphone ou dans les calques pour l'animer. Les rythmes se règlent dans l'onglet Thème.</p>
            )
          ) : null}
          {rightTab === "props" ? (
            selectedEl ? (
              <Inspector key={`${screenIndex}`} screens={design.screens} thumbs={wide} root={screen.root} el={selectedEl} tokens={design.tokens} theme={theme} commit={setRoot} onPhoto={choosePhoto} onCreatePage={needsPage(screen, selectedEl.id) ? () => addPages({ screenId: screen.id, elementId: selectedEl.id }) : undefined} />
            ) : (
              <ScreenSettings screen={screen} taken={design.screens.filter((s) => s !== screen).map((s) => s.id)} canRemove={withoutScreen(design, screen.id).screens.length > 0} onChange={setScreen} onRemove={removeScreen} onPreviewTheme={setTheme} />
            )
          ) : null}
        </aside>

        <div className="rail" role="tablist" aria-label="Outils" aria-orientation="vertical">
          {TOOLS.filter((t) => !t.more || allTools || rightTab === t.id || (t.id === "notes" && openCount) || (t.id === "review" && review.total)).map((t) => (
            <button key={t.id} role="tab" aria-selected={rightTab === t.id} onClick={() => setRightTab(t.id)}>
              <UiIcon name={t.icon} />
              <span>
                {t.label}
                {t.id === "notes" && openCount ? ` (${openCount})` : ""}
                {t.id === "review" && review.total ? ` (${review.total})` : ""}
              </span>
            </button>
          ))}
          <button type="button" aria-expanded={allTools} title={allTools ? "Garder les outils de base" : "États, notes, relecture, données, comparaison, contrat, historique"} onClick={showTools}>
            <UiIcon name="more" />
            <span>{allTools ? "Moins" : "Plus"}</span>
          </button>
        </div>
      </main>
      <nav className="pane-nav" aria-label="Parties du studio">
        {PANES.map((x) => (
          <button key={x.id} type="button" aria-pressed={pane === x.id} onClick={() => setPane(x.id)}>
            <UiIcon name={x.icon} />
            {x.label}
          </button>
        ))}
      </nav>

      {page === "preview" ? (
        <PreviewPage design={previewDesign} screen={previewDesign.screens[screenIndex]} theme={theme} onTheme={setTheme} onVisit={setPreviewed} onCreatePages={() => addPages()} onPhone={() => setPhoneOpen(true)} onExport={() => setPage("export")} onClose={() => setPage(null)} />
      ) : null}
      {page === "export" ? (
        <ExportPage
          design={design}
          screen={screen}
          link={link}
          dirty={dirty}
          problems={issues.length}
          apiUrl={apiUrl}
          code={code}
          github={github}
          onDownload={exportFile}
          onLaunch={() => setPage("launch")}
          onCheck={() => {
            setPage(null);
            setRightTab("check");
          }}
          onOpenCloud={() => setCloudOpen(true)}
          onClose={() => setPage(null)}
        />
      ) : null}
      {page === "launch" ? <LaunchPage design={design} code={code} github={github} onServices={setServices} onClose={() => setPage("export")} /> : null}
      {guide ? <Coach step={step} low={page !== null} onStyle={() => dispatch({ type: "edit", design: styleForGuide(design) })} onClose={() => setGuide(null)} /> : null}
      {phoneDialog}
      {cloudPanel}
    </div>
  );
}

function ValidationBadge({ report, error }: { report: Report | null; error: string | null }) {
  if (error) return <span className="badge warn" title={error}>Vérification indisponible</span>;
  if (!report) return <span className="badge">Vérification…</span>;
  return report.ok ? (
    <span className="badge ok" title="Le design respecte le format (validateur Rust en WebAssembly)">
      ✓ <span className="word">Design valide</span>
    </span>
  ) : (
    <span className="badge bad">
      {report.issues.length} problème{report.issues.length > 1 ? "s" : ""}
    </span>
  );
}

function ScreenSettings({ screen, taken, canRemove, onChange, onRemove, onPreviewTheme }: { screen: Screen; taken: string[]; canRemove: boolean; onChange: (p: Partial<Screen>, mergeKey?: string) => void; onRemove: () => void; onPreviewTheme: (t: Theme) => void }) {
  return (
    <div className="inspector">
      <header className="inspector-head">
        <strong>Écran</strong>
        <span className="term">rien de sélectionné</span>
      </header>
      <section>
        <label className="field">
          <span className="field-label">Nom</span>
          <input type="text" value={screen.name} onChange={(e) => e.target.value.trim() && onChange({ name: e.target.value }, `screen.name`)} />
        </label>
        <label className="field">
          <span className="field-label">Identifiant</span>
          <input
            type="text"
            defaultValue={screen.id}
            key={screen.id}
            onBlur={(e) => {
              if (e.target.value === screen.id) return;
              // Un id déjà pris mélangerait les liens des deux écrans.
              if (/^[A-Za-z0-9_-]+$/.test(e.target.value) && !taken.includes(e.target.value)) onChange({ id: e.target.value });
              else e.target.value = screen.id;
            }}
          />
        </label>
        <label className="field">
          <span className="field-label">Appareil</span>
          <select value={screen.device} onChange={(e) => onChange({ device: e.target.value as DeviceId })}>
            {(Object.keys(DEVICES) as DeviceId[]).map((d) => (
              <option key={d} value={d}>
                {DEVICES[d].label} ({DEVICES[d].width} × {DEVICES[d].height})
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Thème de l'écran</span>
          <select
            value={screen.theme ?? ""}
            onChange={(e) => {
              const v = (e.target.value || undefined) as Theme | undefined;
              onChange({ theme: v });
              if (v) onPreviewTheme(v);
            }}
          >
            <option value="">— (suit l'application)</option>
            <option value="light">clair</option>
            <option value="dark">sombre</option>
          </select>
        </label>
        {canRemove ? (
          <button type="button" className="danger" onClick={onRemove}>
            Supprimer cet écran
          </button>
        ) : null}
      </section>
      <p className="muted small">Choisissez un élément dans la palette à gauche pour l'ajouter, puis cliquez dessus pour le modifier.</p>
    </div>
  );
}
