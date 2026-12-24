/**
 * Ce qui parle du client dans les écrans dessinés : le formulaire de connexion
 * ou d'inscription, « Se déconnecter », son nom et ses commandes. Lu dans le
 * dessin, sans rien de spécial dans le format. Voir docs/51-comptes.md.
 */
import { articlesIn, cleanText } from "./article";
import { actionOf } from "./links";
import { walk } from "./tree";
import type { Design, Element, Screen } from "./types";

export type AccountWord = "name" | "email" | "initials" | "count" | "exit";
export interface AccountForm {
  signUp: boolean;
  email: string;
  password: string;
  /** Le mot de passe répété. */
  again?: string;
  /** Nom, ou prénom puis nom. */
  names: string[];
  submit: string;
}
export interface ScreenAccount {
  form: AccountForm | null;
  /** « Mot de passe oublié » : l'e-mail à écrire et le bouton qui demande le lien. */
  forgot: { email: string; submit: string } | null;
  /** Boutons et lignes qui déconnectent, ou qui effacent le compte. */
  exits: Set<string>;
  removes: Set<string>;
  says: Map<string, AccountWord>;
  /** La pastille de ses initiales, où sa photo se met. */
  photo: string | null;
}

const SIGN_UP = /cr[ée]er|inscri|enregistrer|sign ?up|register|create/i;
const EXIT = /d[ée]connect|d[ée]connexion|log ?out|sign ?out/i;
const REMOVE = /(supprimer|effacer|fermer) (mon|le|votre) compte|delete (my )?account/i;
const SIGN_IN = /connect|connexion|sign ?in|log ?in|continuer|entrer|valider|continue/i;
const FORGOT = /(mot de passe|password|passcode).*(oubli|perdu|r[ée]initialis|r[ée]cup[ée]r|forgot|reset|lost)|(oubli|perdu|r[ée]initialis|r[ée]cup[ée]r|forgot|reset|lost).*(mot de passe|password|passcode)/i;
const PERSONAL = /compte|account|profil/i;

/** Les textes d'un bouton ou d'une ligne qu'on touche. */
const labelOf = (e: Element): string => {
  if (e.type === "button") return cleanText(e.label);
  let text = "";
  if ("children" in e) walk(e, (x) => void (x.type === "text" && !text && (text = cleanText(x.content))));
  return text;
};

function formOf(screen: Screen): AccountForm | null {
  const typed = { email: "", passwords: [] as string[], names: [] as string[] };
  let submit: Element | undefined;
  walk(screen.root, (e) => {
    if (e.type === "input") {
      const label = `${e.label ?? ""} ${e.placeholder ?? ""}`;
      if (e.kind === "password") typed.passwords.push(e.id);
      else if (e.kind === "email" || (!typed.email && /e-?mail/i.test(label))) typed.email ||= e.id;
      else if (/\bnom\b|pr[ée]nom|\bname\b/i.test(label)) typed.names.push(e.id);
    }
    if (e.type !== "button" || submit || !typed.passwords.length) return;
    const label = cleanText(e.label);
    if (!EXIT.test(label) && (SIGN_UP.test(label) || SIGN_IN.test(label)) && actionOf(e)) submit = e;
  });
  const [password, again] = typed.passwords;
  if (!typed.email || !password || !submit) return null;
  return { signUp: SIGN_UP.test(labelOf(submit)), email: typed.email, password, ...(again ? { again } : {}), names: typed.names.slice(0, 2), submit: submit.id };
}

/** Une page qui parle de mot de passe oublié, avec un seul champ e-mail et un bouton. */
function forgotOf(screen: Screen): ScreenAccount["forgot"] {
  const inputs: Element[] = [];
  const buttons: Element[] = [];
  const said = [screen.name];
  walk(screen.root, (e) => {
    if (e.type === "input") inputs.push(e);
    if (e.type === "button" && actionOf(e)) buttons.push(e);
    if (e.type === "header") said.push(e.title);
    if (e.type === "text") said.push(cleanText(e.content));
  });
  const [field] = inputs;
  if (inputs.length !== 1 || field.type !== "input" || !(field.kind === "email" || /e-?mail/i.test(`${field.label ?? ""} ${field.placeholder ?? ""}`)) || !said.some((t) => FORGOT.test(t))) return null;
  const submit = buttons.find((b) => b.type === "button" && (b.variant ?? "primary") === "primary") ?? buttons[0];
  return submit ? { email: field.id, submit: submit.id } : null;
}

function read(screen: Screen, sheet: boolean): ScreenAccount {
  const out: ScreenAccount = { form: formOf(screen), forgot: forgotOf(screen), exits: new Set(), removes: new Set(), says: new Map(), photo: null };
  walk(screen.root, (e) => {
    if ((e.type !== "button" && !("children" in e)) || !actionOf(e)) return;
    const label = labelOf(e);
    if (REMOVE.test(label)) out.removes.add(e.id);
    else if (EXIT.test(label)) {
      out.exits.add(e.id);
      if (e.type === "button") out.says.set(e.id, "exit");
      else walk(e, (x) => void (x.type === "text" && cleanText(x.content) === label && out.says.set(x.id, "exit")));
    }
  });
  if (sheet || !(out.exits.size || PERSONAL.test(`${screen.id} ${screen.name}`))) return out;
  let email = false;
  walk(screen.root, (e, parent) => {
    if (e.type !== "text") return;
    const text = cleanText(e.content);
    if (/^\d+ (commandes?|orders?)$/i.test(text)) out.says.set(e.id, "count");
    if (email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return;
    email = true;
    out.says.set(e.id, "email");
    const near = parent && "children" in parent ? (parent.children ?? []).filter((x) => x.type === "text" && x.id !== e.id) : [];
    if (near[0]) out.says.set(near[0].id, "name");
  });
  let initials = false;
  if (email)
    walk(screen.root, (e, parent) => {
      if (initials || e.type !== "text" || !/^\p{Lu}{1,3}$/u.test(cleanText(e.content))) return;
      initials = true;
      out.says.set(e.id, "initials");
      if (parent && "children" in parent && !parent.action && parent.style?.width !== undefined && parent.style.width === parent.style.height) out.photo = parent.id;
    });
  return out;
}

const known = new WeakMap<Design, Map<string, ScreenAccount> | null>();
/** Écran → ce qui y parle du client ; `null` si le design n'a pas de page de connexion. */
export function accountsIn(design: Design): Map<string, ScreenAccount> | null {
  let found = known.get(design);
  if (found === undefined) {
    const { sheets } = articlesIn(design);
    const all = new Map(design.screens.map((s) => [s.id, read(s, sheets.has(s.id))]));
    found = [...all.values()].some((a) => a.form) ? all : null;
    known.set(design, found);
  }
  return found;
}
