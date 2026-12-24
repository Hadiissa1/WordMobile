/**
 * De quoi écrire un modèle de départ en peu de lignes : des petits
 * assemblages (ligne de liste, carte, champ, graphique en barres...) qui
 * citent toujours les tokens du modèle, avec des ids lisibles et uniques dans
 * l'écran. Le résultat est un design ordinaire, vérifié par le validateur
 * dans test/templates.test.ts.
 */
import { DEFAULT_MOTION, SCHEMA_VERSION } from "../motion";
import type { Design, DeviceId, Element, Screen, Style, Tokens } from "../types";

/* ---------- Thème ---------- */

export interface ThemeSpec {
  primary: string;
  onPrimary: string;
  /** Fond doux de la couleur principale : images, pastilles, encadrés. */
  tint: string;
  background: string;
  font: string;
  /** Arrondi des cartes et boutons ; les autres en découlent. */
  radius: number;
  dark: { primary: string; onPrimary: string; tint: string };
}

export function theme(t: ThemeSpec): Tokens {
  return {
    color: {
      primary: t.primary,
      onPrimary: t.onPrimary,
      tint: t.tint,
      surface: "#FFFFFF",
      background: t.background,
      text: "#14161C",
      muted: "#5B6170",
      border: "#E1E4EA",
      success: "#137A43",
    },
    space: [0, 4, 8, 12, 16, 24, 32, 48],
    radius: { sm: Math.round(t.radius * 0.6), md: t.radius, lg: Math.round(t.radius * 1.5), full: 999 },
    font: {
      family: t.font,
      variants: {
        title: { size: 26, weight: 700, lineHeight: 32 },
        subtitle: { size: 17, weight: 600, lineHeight: 23 },
        body: { size: 15, weight: 400, lineHeight: 21 },
        caption: { size: 12, weight: 500, lineHeight: 16 },
      },
    },
    dark: {
      color: { ...t.dark, surface: "#1C1E26", background: "#111318", text: "#F3F4F7", muted: "#A3A9B8", border: "#30333E", success: "#5CD694" },
    },
    motion: structuredClone(DEFAULT_MOTION),
  };
}

/* ---------- Éléments ---------- */

type Color = "text" | "muted" | "primary" | "onPrimary" | "success";
type Variant = "title" | "subtitle" | "body" | "caption";

interface Link {
  /** Id de l'écran ouvert au toucher. */
  to?: string;
  modal?: boolean;
  /** Retour à l'écran précédent. */
  back?: boolean;
}
interface Box extends Link {
  role?: string;
  gap?: number;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between" | "around";
  scroll?: boolean;
  style?: Style;
}

export function slug(s: string): string {
  const words = s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .split("-");
  let out = "";
  for (const w of words) {
    if (out && out.length + w.length > 23) break;
    out += out ? `-${w}` : w;
  }
  return out || "element";
}

/** Espaces insécables du français : jamais de « ? » ou de « € » seul à la ligne. */
export function nbsp(s: string): string {
  return s.replace(/ (?=[?!:;»€%])/g, "\u00a0").replace(/« /g, "«\u00a0");
}

function link({ to, modal, back }: Link) {
  if (!to && !back) return {};
  return {
    action: !to ? { back: true as const } : modal ? { navigate: to, transition: "modal" as const } : { navigate: to },
    motion: { press: { effect: "pressScale" as const, timing: "motion.fast" } },
  };
}

export class Kit {
  private taken = new Set(["page", "content", "header", "footer", "tabbar"]);

  id(base: string): string {
    const b = slug(base);
    let id = b;
    for (let i = 2; this.taken.has(id); i++) id = `${b}-${i}`;
    this.taken.add(id);
    return id;
  }

  text(content: string, variant: Variant = "body", color: Color = "text", style: Style = {}): Element {
    return { id: this.id(content), type: "text", content: nbsp(content), variant: `font.${variant}`, style: { color: `color.${color}`, ...style } };
  }
  title = (s: string, c?: Color) => this.text(s, "title", c);
  sub = (s: string, c?: Color) => this.text(s, "subtitle", c);
  body = (s: string, c?: Color) => this.text(s, "body", c);
  cap = (s: string, c: Color = "muted") => this.text(s, "caption", c);

  button(label: string, o: Link & { kind?: "primary" | "secondary" | "ghost"; icon?: string; style?: Style } = {}): Element {
    return {
      id: this.id(label),
      type: "button",
      label: nbsp(label),
      variant: o.kind ?? "primary",
      ...(o.icon ? { icon: o.icon } : {}),
      ...(o.kind === "ghost" ? {} : { style: { radius: "radius.md", ...o.style } }),
      ...link(o),
    };
  }

  image(alt: string, height: number, o: Link & { width?: number; round?: boolean; role?: string } = {}): Element {
    return {
      id: this.id(alt),
      type: "image",
      alt,
      fit: "cover",
      ...(o.role ? { role: o.role } : {}),
      style: { height, ...(o.width ? { width: o.width } : {}), radius: o.round ? "radius.full" : "radius.md", bg: "color.tint", color: "color.primary" },
      ...link(o),
    };
  }

  /** Reliée, l'icône s'entoure de vide : au moins 44 points pour le doigt. */
  icon(name: string, o: Link & { color?: Color; size?: number } = {}): Element {
    const size = o.size ?? 24;
    const room = Math.max(0, Math.ceil((44 - size) / 2));
    return { id: this.id(`icon-${name}`), type: "icon", name, size, style: { color: `color.${o.color ?? "text"}`, ...((o.to || o.back) && room ? { padding: room } : {}) }, ...link(o) };
  }

  /** Pastille : une icône, ou des initiales, sur un fond doux. */
  badge(content: string, o: { initials?: boolean; size?: number } = {}): Element {
    const size = o.size ?? 44;
    return {
      id: this.id(o.initials ? `avatar-${content}` : `pastille-${content}`),
      type: "row",
      role: o.initials ? "avatar avec initiales" : "pastille d'icône",
      align: "center",
      justify: "center",
      style: { width: size, height: size, radius: o.initials ? "radius.full" : "radius.sm", bg: "color.tint" },
      children: [o.initials ? this.cap(content, "primary") : this.icon(content, { color: "primary", size: Math.round(size / 2) })],
    };
  }

  private box(type: "row" | "column" | "card", base: string, children: Element[], o: Box, style: Style): Element {
    return {
      id: this.id(base),
      type,
      ...(o.role ? { role: o.role } : {}),
      gap: `space.${o.gap ?? 2}`,
      ...(o.align ? { align: o.align } : {}),
      ...(o.justify ? { justify: o.justify } : {}),
      ...(o.scroll ? { scroll: true } : {}),
      ...(Object.keys(style).length ? { style } : {}),
      ...link(o),
      children,
    };
  }
  row = (children: Element[], o: Box = {}) => this.box("row", o.role ?? "ligne", children, { align: "center", ...o }, o.style ?? {});
  col = (children: Element[], o: Omit<Box, "to" | "modal"> = {}) => this.box("column", o.role ?? "colonne", children, { gap: 1, ...o }, o.style ?? {});
  card = (role: string, children: Element[], o: Box = {}) =>
    this.box("card", role, children, { ...o, role }, { bg: "color.surface", radius: "radius.md", padding: "space.4", borderWidth: 1, borderColor: "color.border", ...o.style });
  /** Grande carte colorée, en haut d'un écran. */
  hero = (role: string, children: Element[], o: Box = {}) => this.box("card", role, children, { gap: 3, ...o, role }, { bg: "color.primary", color: "color.onPrimary", radius: "radius.lg", padding: "space.5", ...o.style });
  /** Rangée qui défile sur le côté ; chaque enfant doit avoir une largeur. */
  carousel = (role: string, children: Element[]) => this.row(children, { role, scroll: true, gap: 3, align: "stretch" });
  /** Colonnes de même largeur. */
  split = (children: Element[], role = "deux colonnes") => this.row(children.map((c) => ({ ...c, style: { ...c.style, flex: 1 } }) as Element), { role, gap: 3, align: "stretch" });

  /** Titre de section, avec un lien facultatif à droite. */
  section(label: string, more?: string, to?: string): Element {
    const t = this.sub(label);
    if (!more) return t;
    return this.row([t, this.button(more, { kind: "ghost", to })], { role: `section ${label}`, justify: "between" });
  }

  /** Ligne de liste : repère à gauche, titre et détail, valeur ou chevron à droite. `info` : elle se lit et ne se touche pas. */
  item(title: string, detail: string, o: Link & { icon?: string; initials?: string; right?: string; rightColor?: Color; remove?: boolean; add?: boolean; info?: boolean } = {}): Element {
    const kids: Element[] = [];
    if (o.icon) kids.push(this.badge(o.icon));
    if (o.initials) kids.push(this.badge(o.initials, { initials: true }));
    kids.push(this.col([this.body(title), this.cap(detail)], { role: "textes", style: { flex: 1 } }));
    if (o.right) kids.push(this.text(o.right, "body", o.rightColor ?? "text"));
    else if (o.to) kids.push(this.icon("chevron-right", { color: "muted", size: 20 }));
    if (o.remove) kids.push(this.icon("trash", { color: "muted", size: 20 }));
    if (o.add) kids.push({ ...this.icon("plus", { color: "primary" }), role: "ajouter" });
    return this.box("row", title, kids, { role: o.info ? "information" : "ligne de liste", gap: 3, align: "center", ...o }, { padding: { y: "space.2" } });
  }
  list(role: string, children: Element[]): Element {
    return { id: this.id(role), type: "list", role, gap: "space.2", style: { bg: "color.surface", radius: "radius.md", padding: { x: "space.4", y: "space.2" }, borderWidth: 1, borderColor: "color.border" }, children };
  }

  /** Chiffre clé. */
  stat(label: string, value: string, note?: string, color: Color = "success"): Element {
    return this.card(`chiffre clé ${label}`, [this.cap(label), this.sub(value), ...(note ? [this.cap(note, color)] : [])], { gap: 1 });
  }

  /** Filtres : le premier est choisi. Mots courts, la rangée défile. */
  chips(...labels: string[]): Element {
    return this.row(
      labels.map((l, i) => this.button(l, { kind: i ? "secondary" : "primary", style: { radius: "radius.full", padding: { x: "space.4", y: "space.1" } } })),
      { role: "filtres", scroll: true },
    );
  }

  /** Un réglage : son nom et les choix possibles, le premier au départ. */
  choice(label: string, options: string[]): Element {
    return this.col([this.sub(label), this.row(options.map((l, i) => this.button(l, { kind: i ? "secondary" : "primary", style: { radius: "radius.full", padding: { x: "space.4", y: "space.1" } } })), { role: "choix", scroll: true })], { role: `réglage ${label}`, gap: 2 });
  }

  field(label: string, placeholder: string, kind: "text" | "email" | "password" | "number" = "text"): Element {
    return { id: this.id(`champ-${label}`), type: "input", kind, label, placeholder, style: { bg: "color.background" } };
  }
  search(placeholder: string): Element {
    return { id: this.id("recherche"), type: "input", kind: "search", placeholder, style: { radius: "radius.full", bg: "color.surface" } };
  }

  /** Graphique en barres : les hauteurs sont proportionnelles aux valeurs. */
  bars(role: string, data: [label: string, value: number][], height = 110): Element {
    const max = Math.max(...data.map((d) => d[1]));
    return this.row(
      data.map(([label, value]) =>
        this.col(
          [
            { id: this.id(`barre-${label}`), type: "text", role: `barre du graphique : ${label}, ${value}`, content: "", style: { bg: value === max ? "color.primary" : "color.tint", radius: "radius.sm", height: Math.round((value / max) * height) } },
            this.row([this.cap(label)], { role: "repère", justify: "center" }),
          ],
          { role: "colonne du graphique", style: { flex: 1 } },
        ),
      ),
      { role, align: "end" },
    );
  }

  /** Barre de progression, en pour cent (1 à 99). */
  progress(role: string, percent: number): Element {
    const part = (base: string, flex: number, style: Style): Element => ({ id: this.id(base), type: "text", content: "", style: { flex, ...style } });
    return this.row([part("fait", percent, { bg: "color.primary", radius: "radius.full" }), part("reste", 100 - percent, {})], { role: `${role} : ${percent} %`, gap: 0, align: "stretch", style: { height: 8, radius: "radius.full", bg: "color.tint" } });
  }

  /** Bulle de conversation, à droite pour la personne qui utilise l'app. */
  bubble(content: string, mine = false): Element {
    const color = mine ? "color.onPrimary" : "color.text";
    return this.row(
      [
        {
          id: this.id(mine ? "bulle-envoyee" : "bulle-recue"),
          type: "card",
          role: mine ? "message envoyé" : "message reçu",
          style: { bg: mine ? "color.primary" : "color.surface", radius: "radius.lg", padding: { x: "space.4", y: "space.3" } },
          children: [{ id: this.id(content), type: "text", content: nbsp(content), variant: "font.body", style: { color } }],
        },
      ],
      { role: "message", justify: mine ? "end" : "start", style: { padding: mine ? { left: "space.7" } : { right: "space.7" } } },
    );
  }
}

/* ---------- Écrans et modèles ---------- */

/** Icône de la barre de titre et l'écran qu'elle ouvre ; seule, elle met en favori (fiche). */
export type HeaderIcon = string | [icon: string, to: string, modal?: "modal"];

export interface Parts {
  header?: { title: string; back?: boolean; actions?: HeaderIcon[] };
  body: Element[];
  /** Zone fixe en bas, au-dessus des onglets. */
  footer?: Element[];
  /** Onglet actif ; absent : pas de barre d'onglets. */
  tab?: number;
}

export interface TemplateSpec {
  id: string;
  name: string;
  description: string;
  /** Nom du projet proposé. */
  project: string;
  theme: ThemeSpec;
  /** Libellé, icône et écran de chaque onglet. */
  tabs: [label: string, icon: string, screen: string][];
  screens: [id: string, name: string, build: (k: Kit) => Parts][];
}

export interface Template {
  id: string;
  name: string;
  description: string;
  project: string;
  make: (device?: DeviceId) => Design;
}

function buildScreen(spec: TemplateSpec, [id, name, build]: TemplateSpec["screens"][number], device: DeviceId): Screen {
  const p = build(new Kit());
  const children: Element[] = [];
  if (p.header) {
    const { actions, ...header } = p.header;
    const icon = (a: HeaderIcon) => (typeof a === "string" ? a : { icon: a[0], action: { navigate: a[1], ...(a[2] ? { transition: a[2] } : {}) } });
    children.push({ id: "header", type: "header", ...header, ...(actions ? { actions: actions.map(icon) } : {}) });
  }
  children.push({ id: "content", type: "column", scroll: true, gap: "space.4", style: { padding: "space.4", flex: 1 }, children: p.body });
  if (p.footer) children.push({ id: "footer", type: "column", role: "actions fixes en bas", gap: "space.2", style: { padding: "space.4", bg: "color.surface" }, children: p.footer });
  if (p.tab !== undefined) children.push({ id: "tabbar", type: "tabbar", active: p.tab, tabs: spec.tabs.map(([label, icon, navigate]) => ({ label, icon, action: { navigate } })) });
  return { id, name, device, root: { id: "page", type: "column", style: { bg: "color.background", height: "fill" }, children } };
}

export function template(spec: TemplateSpec): Template {
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    project: spec.project,
    make: (device = "iphone-15") => ({
      version: SCHEMA_VERSION as Design["version"],
      project: spec.project,
      tokens: theme(spec.theme),
      screens: spec.screens.map((s) => buildScreen(spec, s, device)),
    }),
  };
}
