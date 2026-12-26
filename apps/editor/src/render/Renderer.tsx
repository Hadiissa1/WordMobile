/**
 * Aperçu d'un écran : traduit l'arbre du design en éléments HTML, avec les
 * tokens résolus (clair ou sombre). Ce n'est pas le code final : c'est
 * Claude Code qui traduira le design dans la techno du projet. L'aperçu doit
 * seulement être fidèle aux règles du format (Flexbox, tokens).
 *
 * Les images ne sont jamais chargées depuis une adresse externe : un design
 * partagé ne peut pas pister la personne qui l'ouvre.
 */
import type { CSSProperties, DragEvent, KeyboardEvent, MouseEvent, ReactNode } from "react";
import { isContainer, type Element, type ElementOf, type Style, type Tokens } from "../model/types";
import { resolveColor, resolveFont, resolveSize, type Theme } from "../model/tokens";
import { cssEasing, resolveMotion } from "../model/motion";
import { openNotes } from "../model/notes";
import { drawingFor } from "../model/photos";
import { PhotoDrawing, PhotoOr } from "./photos";
import type { ChangeKind } from "../model/history";
import { headerToggle, type ToggleKind } from "../model/behavior";
import { actionOf, iconOf, type Transition } from "../model/links";
import { Icon } from "./icons";
import { CountUp } from "./CountUp";
import { AddedLines, CartLines, SearchResults, Sent, type Live } from "./live";
import { Chart, Diagram, Drawing, Scene, Table, type Paint } from "./visuals";
import type { DragHandlers } from "../ui/dnd";

type Dir = "column" | "row";

export interface RenderOptions {
  tokens: Tokens;
  theme: Theme;
  selected?: string | null;
  flagged?: ReadonlySet<string>;
  /** Éléments à signaler dans l'historique : ajouté, retiré, modifié, déplacé. */
  marks?: ReadonlyMap<string, ChangeKind>;
  onSelect?: (id: string) => void;
  /** Pastille sur les éléments qui ont des notes à faire (éditeur seulement) ; clic : les lire. */
  onNotes?: (id: string) => void;
  /** Racine de l'écran : sa pastille va au milieu, loin des coins arrondis et de celle du premier élément. */
  rootId?: string;
  /** Glisser-déposer (absent : aperçu seul). */
  dnd?: DragHandlers;
  /** Parcours : les liens marchent. `to` : id de l'écran à ouvrir, `null` pour revenir. */
  onLink?: (to: string | null, how: { transition?: Transition; tab?: boolean; article?: string }) => void;
  /** Essai de l'application : on tape, on filtre, un cœur s'allume (`LiveScreen`). */
  live?: Live;
  /** Scénario : ce qui va être touché, éclairé (`spotOf` d'un lien). */
  spot?: string | null;
  /** Jouer les animations du design (sinon l'écran s'affiche directement). */
  animate?: boolean;
}

/**
 * Animation d'apparition et effet au toucher, en CSS. `start` est le départ
 * dû à la cascade du parent (position × stagger), ajouté au délai propre.
 * Le CSS coupe tout si le système demande de réduire les animations.
 */
function motionProps(el: Element, o: RenderOptions, start: number): { classes: string[]; css: Record<string, string> } {
  const classes: string[] = [];
  const css: Record<string, string> = {};
  const m = el.motion;
  if (!o.animate || !m) return { classes, css };
  if (m.enter && m.enter.effect !== "countUp") {
    const t = resolveMotion(o.tokens, m.enter.timing);
    if (t) {
      classes.push("wm-enter", `wm-enter-${m.enter.effect}`);
      css["--wm-enter-dur"] = `${t.duration}ms`;
      css["--wm-enter-delay"] = `${start + (m.enter.delay ?? 0)}ms`;
      css["--wm-enter-ease"] = cssEasing(t.easing);
    }
  }
  if ("loop" in m && m.loop) {
    const t = resolveMotion(o.tokens, m.loop.timing);
    if (t) {
      classes.push(`wm-loop-${m.loop.effect}`);
      css["--wm-loop-dur"] = `${t.duration}ms`;
      css["--wm-loop-ease"] = cssEasing(t.easing);
    }
  }
  if ("press" in m && m.press) {
    const t = resolveMotion(o.tokens, m.press.timing);
    if (t) {
      classes.push("wm-press");
      css["--wm-press-dur"] = `${t.duration}ms`;
      css["--wm-press-ease"] = cssEasing(t.easing);
    }
  }
  return { classes, css };
}

const ALIGN: Record<string, CSSProperties["alignItems"]> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };
const JUSTIFY: Record<string, CSSProperties["justifyContent"]> = { start: "flex-start", center: "center", end: "flex-end", between: "space-between", around: "space-around" };
const SHADOW: Record<string, string> = {
  none: "none",
  sm: "0 1px 2px rgba(0,0,0,.08), 0 1px 3px rgba(0,0,0,.06)",
  md: "0 4px 10px rgba(0,0,0,.10)",
  lg: "0 12px 28px rgba(0,0,0,.16)",
};

type Spacing = Style["padding"];

function spacing(tokens: Tokens, s: Spacing, prefix: "padding" | "margin"): CSSProperties {
  if (s === undefined) return {};
  if (typeof s !== "object") {
    const v = resolveSize(tokens, s);
    return v === undefined ? {} : { [prefix]: v };
  }
  const out: Record<string, number> = {};
  const set = (side: string, v: string | number | undefined) => {
    const n = resolveSize(tokens, v);
    if (n !== undefined) out[`${prefix}${side}`] = n;
  };
  set("Left", s.x);
  set("Right", s.x);
  set("Top", s.y);
  set("Bottom", s.y);
  set("Top", s.top);
  set("Right", s.right);
  set("Bottom", s.bottom);
  set("Left", s.left);
  return out;
}

function dimension(tokens: Tokens, v: Style["width"], axis: "width" | "height", parentDir: Dir | null): CSSProperties {
  if (v === undefined) return {};
  if (v === "hug") return axis === "width" ? { width: "fit-content", alignSelf: parentDir === "column" ? "flex-start" : undefined } : { height: "auto" };
  if (v === "fill") {
    if (parentDir === null) return { [axis]: "100%" };
    const main = (parentDir === "row") === (axis === "width");
    return main ? { flex: "1 1 0", [axis === "width" ? "minWidth" : "minHeight"]: 0 } : { alignSelf: "stretch" };
  }
  const n = resolveSize(tokens, v);
  return n === undefined ? {} : { [axis]: n, flexShrink: 0 };
}

function boxStyle(el: Element, o: RenderOptions, parentDir: Dir | null): CSSProperties {
  const t = o.tokens;
  const s = el.style ?? {};
  const css: CSSProperties = {
    ...spacing(t, s.padding, "padding"),
    ...spacing(t, s.margin, "margin"),
    ...dimension(t, s.width, "width", parentDir),
    ...dimension(t, s.height, "height", parentDir),
  };
  const bg = resolveColor(t, s.bg, o.theme);
  if (bg) css.background = bg;
  const color = resolveColor(t, s.color, o.theme);
  if (color) css.color = color;
  const radius = resolveSize(t, s.radius);
  if (radius !== undefined) css.borderRadius = radius;
  if (s.borderWidth !== undefined) {
    css.borderWidth = s.borderWidth;
    css.borderStyle = "solid";
    css.borderColor = resolveColor(t, s.borderColor, o.theme) ?? resolveColor(t, "color.border", o.theme) ?? "#E5E7EB";
  }
  if (s.flex !== undefined) css.flex = `${s.flex} ${s.flex} 0`;
  if (s.opacity !== undefined) css.opacity = s.opacity;
  if (s.shadow) css.boxShadow = SHADOW[s.shadow];
  return css;
}

function c(o: RenderOptions, ref: string, fallback: string): string {
  return resolveColor(o.tokens, ref, o.theme) ?? fallback;
}

function fontCss(o: RenderOptions, ref: string | undefined, fallback?: string): CSSProperties {
  const f = resolveFont(o.tokens, ref) ?? (fallback ? resolveFont(o.tokens, fallback) : undefined);
  if (!f) return {};
  return { fontSize: f.size, fontWeight: f.weight, lineHeight: f.lineHeight ? `${f.lineHeight}px` : 1.3 };
}

/** Le nombre d'un texte qui défile (`countUp`), pendant l'aperçu animé. */
function count(el: ElementOf<"text">, o: RenderOptions, start: number): ReactNode {
  const enter = o.animate ? el.motion?.enter : undefined;
  const t = enter?.effect === "countUp" ? resolveMotion(o.tokens, enter.timing) : undefined;
  return t ? <CountUp text={el.content} duration={t.duration} delay={start + (enter!.delay ?? 0)} /> : null;
}

const VISUAL: CSSProperties = { display: "flex", flexDirection: "column", minWidth: 0 };

const painter =
  (o: RenderOptions): Paint =>
  (ref, fallback) =>
    resolveColor(o.tokens, ref, o.theme) ?? fallback;

/** Zone à toucher de l'onglet Parcours, au doigt comme au clavier. */
function linkProps(run: () => void) {
  return {
    role: "link",
    tabIndex: 0,
    onClick: (e: MouseEvent) => {
      e.stopPropagation();
      run();
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.target !== e.currentTarget) return;
      e.stopPropagation();
      run();
    },
  };
}

/** Bouton qui agit dans l'écran, au doigt comme au clavier. */
const tapProps = (run: () => void) => ({ ...linkProps(run), role: "button" });

/** Icône qui bascule : pleine et dans la couleur principale quand elle est allumée ; lecture et pause s'échangent. */
function toggled(o: RenderOptions, key: string, kind: ToggleKind, name: string, size?: number): ReactNode {
  const on = o.live!.on.has(key);
  if (kind === "play" || kind === "pause") return <Icon name={on ? (kind === "play" ? "pause" : "play") : name} size={size} />;
  return <Icon name={name} size={size} filled={on} color={on ? c(o, "color.primary", "#2563EB") : undefined} />;
}

/** Icône d'une barre : repérée à part par la comparaison avec l'écran réel. */
function part(name: string, icon: ReactNode, key?: number): ReactNode {
  return (
    <span key={key} data-wm-part={name} data-wm-icon="" style={{ display: "inline-flex" }}>
      {icon}
    </span>
  );
}

/** Un texte tel que l'essai le dit : le panier, puis les réponses données. */
function said(o: RenderOptions, id: string, text: string): string {
  return o.live ? o.live.say(id, o.live.cart?.text(id, text) ?? text) : text;
}

function content(el: Element, o: RenderOptions, dir: Dir | null, start = 0): { css: CSSProperties; body: ReactNode } {
  const t = o.tokens;
  switch (el.type) {
    case "column":
    case "row":
    case "card":
    case "list": {
      const d: Dir = el.type === "row" ? "row" : "column";
      const css: CSSProperties = { display: "flex", flexDirection: d, minWidth: 0 };
      const gap = resolveSize(t, el.gap);
      if (gap !== undefined) css.gap = gap;
      if (el.align) css.alignItems = ALIGN[el.align];
      if (el.justify) css.justifyContent = JUSTIFY[el.justify];
      if (el.scroll) css.overflow = d === "row" ? "auto hidden" : "hidden auto";
      if (el.type === "card" && !el.style?.bg) css.background = c(o, "color.surface", "#FFFFFF");
      const sep: CSSProperties = { borderTop: `1px solid ${c(o, "color.border", "#E5E7EB")}`, paddingTop: gap ?? 8 };
      const stagger = el.motion && "stagger" in el.motion ? (el.motion.stagger ?? 0) : 0;
      // Dans une zone qui défile, un enfant garde sa taille au lieu de s'écraser (comme dans une ScrollView).
      const keep = (child: Element): CSSProperties => (el.scroll && child.style?.flex === undefined ? { flexShrink: 0 } : {});
      const live = o.live;
      const finder = live?.behavior.finder;
      const results = finder ? <SearchResults key="wm-results" live={live!} color={(ref, fallback) => c(o, ref, fallback)} font={(ref) => fontCss(o, ref)} onOpen={(to, article) => o.onLink?.(to, { article })} /> : null;
      const kids = el.children.flatMap((child, i) => {
        const drawn = live?.hidden.has(child.id) ? null : renderElement(child, o, d, { ...(el.type === "list" && i > 0 ? sep : {}), ...keep(child) }, stagger * i);
        const more = live?.cart?.on.after === child.id ? [<CartLines key="wm-cart" cart={live.cart} color={(ref, fallback) => c(o, ref, fallback)} font={(ref) => fontCss(o, ref)} />] : [];
        const own = live?.receiver(child.id);
        if (own?.into === el.id) more.push(<AddedLines key="wm-added" lines={own.lines} onOpen={own.opens && ((text) => o.onLink?.(own.opens!.navigate!, { transition: own.opens!.transition, article: `+${text}` }))} onRemove={(n) => live!.removeLine(own.form, n)} color={(ref, fallback) => c(o, ref, fallback)} font={(ref) => fontCss(o, ref)} />);
        if (finder?.before === child.id) return [results, drawn, ...more];
        return finder?.after === child.id ? [drawn, ...more, results] : [drawn, ...more];
      });
      if (live?.behavior.composer?.into === el.id) kids.push(<Sent key="wm-sent" messages={live.sent} color={(ref, fallback) => c(o, ref, fallback)} font={fontCss(o, "font.body")} />);
      return { css, // Un conteneur vide qui a une hauteur est un bloc de couleur (écran de chargement), pas un oubli.
        body: el.children.length ? kids : resolveSize(t, el.style?.height) !== undefined ? null : <span className="wm-empty-container">Conteneur vide</span> };
    }
    case "text":
      return { css: { ...fontCss(o, el.variant, "font.body"), whiteSpace: "pre-wrap", overflowWrap: "anywhere" }, body: count(el, o, start) ?? said(o, el.id, el.content) };
    case "button": {
      const choice = o.live?.behavior.choices.find((x) => x.buttons.includes(el.id));
      const v = choice ? (o.live!.picked(choice) === choice.buttons.indexOf(el.id) ? "primary" : choice.off) : (el.variant ?? "primary");
      const css: CSSProperties = {
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        minHeight: 44,
        padding: "0 16px",
        borderRadius: resolveSize(t, "radius.md") ?? 12,
        fontWeight: 600,
        ...fontCss(o, "font.body"),
      };
      if (v === "primary") Object.assign(css, { background: c(o, "color.primary", "#2563EB"), color: c(o, "color.onPrimary", "#FFFFFF") });
      if (v === "secondary") Object.assign(css, { background: c(o, "color.surface", "#FFFFFF"), color: c(o, "color.text", "#111827"), border: `1px solid ${c(o, "color.border", "#E5E7EB")}` });
      if (v === "ghost") Object.assign(css, { background: "transparent", color: c(o, "color.primary", "#2563EB") });
      css.fontWeight = 600;
      return {
        css,
        body: (
          <>
            {el.icon ? <Icon name={el.icon} size={18} /> : null}
            <span>{said(o, el.id, el.label)}</span>
          </>
        ),
      };
    }
    case "input": {
      const box: CSSProperties = {
        display: "flex",
        alignItems: "center",
        gap: 8,
        minHeight: 44,
        padding: "0 14px",
        borderRadius: "inherit",
        border: `1px solid ${c(o, "color.border", "#E5E7EB")}`,
        color: c(o, "color.muted", "#6B7280"),
        background: "inherit",
        ...fontCss(o, "font.body"),
      };
      return {
        css: { display: "flex", flexDirection: "column", gap: 6, borderRadius: resolveSize(t, "radius.md") ?? 12, background: c(o, "color.surface", "#FFFFFF") },
        body: (
          <>
            {el.label ? <span style={{ ...fontCss(o, "font.caption"), color: c(o, "color.text", "#111827"), background: "transparent" }}>{el.label}</span> : null}
            <span style={box}>
              {el.kind === "search" ? <Icon name="search" size={18} /> : null}
              {o.live ? (
                <input
                  className="wm-input"
                  type={el.kind === "password" ? "password" : "text"}
                  inputMode={el.kind === "email" ? "email" : el.kind === "number" ? "decimal" : el.kind === "search" ? "search" : undefined}
                  autoComplete="off"
                  aria-label={el.label ?? el.placeholder ?? el.id}
                  placeholder={el.placeholder}
                  style={{ color: c(o, "color.text", "#111827") }}
                  value={o.live.typed(el.id)}
                  onChange={(e) => o.live!.type(el.id, e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    if (o.live!.behavior.composer?.input === el.id) o.live!.send();
                    // Le clavier du téléphone se ferme.
                    else e.currentTarget.blur();
                  }}
                />
              ) : (
                <span>{el.placeholder ?? ""}</span>
              )}
            </span>
          </>
        ),
      };
    }
    case "image": {
      const drawing = drawingFor(el.alt);
      return {
        css: {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: 48,
          overflow: "hidden",
          background: "rgba(128, 128, 128, 0.16)",
          color: c(o, "color.muted", "#6B7280"),
          ...(dir === "column" && !el.style?.width ? { alignSelf: "stretch" } : {}),
        },
        body: (
          <PhotoOr src={el.src} alt={el.alt} fit={el.fit}>
            {drawing ? (
              <PhotoDrawing drawing={drawing} alt={el.alt} />
            ) : (
              <span className="wm-image-ph" title={el.src ?? ""}>
                <Icon name="image" size={28} />
                {/* Une vignette n'a pas la place de sa description (elle reste dans le design). */}
                {(resolveSize(t, el.style?.width) ?? 100) < 100 ? null : <span>{el.alt}</span>}
              </span>
            )}
          </PhotoOr>
        ),
      };
    }
    case "icon": {
      const size = resolveSize(t, el.size) ?? 24;
      const kind = o.live?.behavior.toggles.get(el.id);
      return { css: { display: "inline-flex", lineHeight: 0 }, body: kind ? toggled(o, el.id, kind, el.name, size) : <Icon name={el.name} size={size} /> };
    }
    case "header":
      return {
        css: { display: "flex", alignItems: "center", gap: 8, minHeight: 56, padding: "0 12px", background: c(o, "color.surface", "#FFFFFF"), borderBottom: `1px solid ${c(o, "color.border", "#E5E7EB")}` },
        body: (
          <>
            {el.back ? (
              o.onLink ? (
                <span className={`wm-link${o.spot === `${el.id}#back` ? " wm-spot" : ""}`} aria-label="Retour" style={{ display: "inline-flex" }} {...linkProps(() => o.onLink!(null, {}))}>
                  {part("retour", <Icon name="back" />)}
                </span>
              ) : (
                part("retour", <Icon name="back" />)
              )
            ) : null}
            <span style={{ flex: 1, ...fontCss(o, "font.subtitle") }}>
              <span data-wm-part="titre">{said(o, el.id, el.title)}</span>
            </span>
            {(el.actions ?? []).map((a, i) => {
              const kind = o.live ? headerToggle(el, i) : undefined;
              if (kind) {
                const key = `${el.id}#${i}`;
                return (
                  <span key={i} className="wm-tap" aria-label={iconOf(a)} aria-pressed={o.live!.on.has(key)} style={{ display: "inline-flex" }} {...tapProps(() => o.live!.toggle(key))}>
                    {toggled(o, key, kind, iconOf(a))}
                  </span>
                );
              }
              const icon = part(iconOf(a), <Icon name={iconOf(a)} />, i);
              if (!o.onLink || typeof a === "string") return icon;
              const { navigate, transition } = a.action;
              return (
                <span key={i} className={`wm-link${o.spot === `${el.id}#icon${i}` ? " wm-spot" : ""}`} aria-label={a.icon} style={{ display: "inline-flex" }} {...linkProps(() => o.onLink!(navigate ?? null, { transition }))}>
                  {icon}
                </span>
              );
            })}
          </>
        ),
      };
    case "tabbar":
      return {
        css: { display: "flex", minHeight: 64, background: c(o, "color.surface", "#FFFFFF"), borderTop: `1px solid ${c(o, "color.border", "#E5E7EB")}` },
        body: el.tabs.map((tab, i) => (
          <span key={i} className={`wm-tab${o.onLink && tab.action ? " wm-link" : ""}${o.spot === `${el.id}#tab${i}` ? " wm-spot" : ""}`} data-wm-part={tab.label} {...(o.onLink && tab.action ? linkProps(() => o.onLink!(tab.action!.navigate, { tab: true })) : {})} style={{ color: i === (el.active ?? 0) ? c(o, "color.primary", "#2563EB") : c(o, "color.muted", "#6B7280"), ...fontCss(o, "font.caption") }}>
            <Icon name={tab.icon} size={22} />
            <span>{tab.label}</span>
          </span>
        )),
      };
    // Éléments visuels : une hauteur par défaut, remplacée par celle du style.
    case "drawing":
      return { css: VISUAL, body: <Drawing el={el} paint={painter(o)} /> };
    case "scene":
      return { css: { ...VISUAL, ...(el.style?.height === undefined ? { height: 220 } : {}) }, body: <Scene el={el} paint={painter(o)} theme={o.theme} animate={!!o.animate} /> };
    case "chart":
      return { css: { ...VISUAL, ...(el.style?.height === undefined ? { height: 190 } : {}) }, body: <Chart el={el} paint={painter(o)} theme={o.theme} small={fontCss(o, "font.caption")} /> };
    case "table":
      return { css: { ...VISUAL, ...fontCss(o, "font.body"), color: c(o, "color.text", "#111827") }, body: <Table el={el} paint={painter(o)} small={fontCss(o, "font.caption")} /> };
    case "diagram":
      return { css: VISUAL, body: <Diagram el={el} paint={painter(o)} /> };
    default:
      // Type inconnu (fichier invalide) : on l'affiche sans planter.
      return { css: { padding: 8, border: "1px dashed #DC2626", color: "#DC2626" }, body: `type inconnu : ${String((el as { type?: unknown }).type)}` };
  }
}

/** Ce que fait un élément sans lien, pendant l'essai. */
function actOf(el: Element, live: Live) {
  if (el.type === "icon" && live.behavior.toggles.has(el.id)) return { ...tapProps(() => live.toggle(el.id)), "aria-pressed": live.on.has(el.id), "aria-label": el.role ?? el.name };
  const edit = live.cart?.on.edits.get(el.id);
  if (edit) return { ...tapProps(() => live.cart!.change(edit.line, edit.by)), ...(edit.by === 0 ? { "aria-label": "Retirer" } : {}) };
  if (live.cart?.on.adds.has(el.id)) return tapProps(() => live.cart!.add(el.id));
  if (live.behavior.composer?.send === el.id) return { ...tapProps(live.send), "aria-label": "Envoyer" };
  const choice = live.behavior.choices.find((x) => x.buttons.includes(el.id));
  if (!choice) return el.type !== "button" ? undefined : tapProps(() => live.inert(el.label));
  const i = choice.buttons.indexOf(el.id);
  return { ...tapProps(() => live.pick(choice, i)), "aria-pressed": live.picked(choice) === i };
}

export function renderElement(el: Element, o: RenderOptions, parentDir: Dir | null = null, extra?: CSSProperties, start = 0): ReactNode {
  const { css, body } = content(el, o, parentDir, start);
  const motion = motionProps(el, o, start);
  const style = { ...css, ...extra, ...boxStyle(el, o, parentDir), ...motion.css } as CSSProperties;
  // Le texte prend la couleur du style ; sinon celle du thème.
  if (el.type === "text" && !style.color) style.color = c(o, "color.text", "#111827");
  const classes = ["wm-el"];
  if (o.selected === el.id) classes.push("wm-selected");
  if (o.flagged?.has(el.id)) classes.push("wm-flagged");
  const mark = o.marks?.get(el.id);
  if (mark) classes.push(`wm-mark-${mark}`);
  if (isContainer(el)) classes.push("wm-container");
  classes.push(...motion.classes);
  const d = o.dnd;
  if (d?.indicator?.id === el.id) classes.push(`wm-drop-${d.indicator.zone}`);
  if (d?.dragging === el.id) classes.push("wm-dragging");
  const dragProps = d
    ? {
        draggable: el.id !== d.rootId,
        onDragStart: (e: DragEvent) => {
          e.stopPropagation();
          d.startMove(el.id, e);
        },
        onDragOver: (e: DragEvent) => {
          e.stopPropagation();
          d.over(el.id, isContainer(el), parentDir, e);
        },
        onDrop: (e: DragEvent) => {
          e.stopPropagation();
          d.drop(e);
        },
        onDragEnd: () => d.end(),
      }
    : {};
  const onClick = o.onSelect
    ? (e: MouseEvent) => {
        e.stopPropagation();
        o.onSelect!(el.id);
      }
    : undefined;
  const action = o.onLink ? actionOf(el) : undefined;
  const follow = () => {
    if (o.live?.cart?.on.adds.has(el.id)) o.live.cart.add(el.id);
    o.live?.submit(el.id);
    o.onLink!(action!.navigate ?? null, { transition: action!.transition, article: o.live?.opens.get(el.id) });
    if (o.live?.cart?.on.pays.has(el.id)) o.live.cart.clear();
  };
  const link = action ? linkProps(follow) : {};
  const act = action || !o.live ? undefined : actOf(el, o.live);
  if (action) classes.push("wm-link");
  if (act) classes.push("wm-tap");
  if (action && o.spot === el.id) classes.push("wm-spot");
  const notes = o.onNotes ? openNotes(el) : [];
  return (
    <div key={el.id} data-wm-id={el.id} data-wm-type={el.type} className={classes.join(" ")} style={style} onClick={onClick} {...dragProps} {...link} {...act} title={o.onLink ? undefined : el.role ? `${el.id} · ${el.role}` : el.id}>
      {body}
      {notes.length ? (
        <button
          type="button"
          className={`wm-notes${o.rootId === el.id ? " wm-notes-root" : ""}`}
          title={notes.map((n) => n.text).join("\n")}
          aria-label={`${notes.length} note${notes.length > 1 ? "s" : ""} à faire`}
          onClick={(e) => {
            e.stopPropagation();
            o.onNotes!(el.id);
          }}
        >
          {notes.length}
        </button>
      ) : null}
    </div>
  );
}

/** Un écran complet (sans le cadre du téléphone). */
export function ScreenView({ root, ...o }: RenderOptions & { root: Element }) {
  const css: CSSProperties = {
    height: "100%",
    display: "flex",
    flexDirection: "column",
    fontFamily: `"${o.tokens.font.family}", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
    color: c(o, "color.text", "#111827"),
    background: c(o, "color.background", "#FFFFFF"),
    overflow: "hidden",
  };
  return <div className="wm-screen" style={css}>{renderElement(root, { ...o, rootId: root.id }, "column")}</div>;
}
