/**
 * Design → projet Android en Kotlin et Jetpack Compose. Voir docs/41-code-en-direct.md.
 *
 * Chaque élément devient un composable et une seule chaîne de `Modifier` : sa
 * place chez son parent, son animation, son aspect, puis son espace intérieur.
 */
import type { Action } from "@wordmobile/schema";
import { headerToggle, type Choice, withMarks } from "../model/behavior";
import { layoutDiagram } from "../model/diagram";
import { articlesIn, type Article } from "../model/article";
import { cartIn, savedName, type CartLine } from "../model/cart";
import type { Source } from "../model/form";
import { iconOf } from "../model/links";
import { loopOf, resolveMotion } from "../model/motion";
import { resolveColor, resolveFont, resolveSize } from "../model/tokens";
import { isContainer, type Container, type Design, type Element, type Screen, type Tokens } from "../model/types";
import { iconPath } from "../render/icons";
import { block, KOTLIN, printer, type Arg, type Block, type Doc } from "./blocks";
import {
  appTitle, camel, comment, fromLines, fullTheme, googleFont, indent, kotlinString as str, formUse, liveOf, Names, pascal, photoFiles, projectSlug, remarks, setsTop, sides, splitScreens, STATE_WORD, imageSrc,
  type CodeFile, type FullTheme, type GeneratedProject, type Line, type Live,
} from "./common";
import type { Catalog, More } from "./catalog";
import { accountFields, laterOf, onlineOf, saidBy, type Online } from "./online";
import { inside, place, ROOT, scrolls, shares, type Ctx } from "./flex";
import { composeKit as KIT } from "./kits";
import { kotlinPhotos } from "./photos";
import { diagramMarks, marks, type Mark } from "./shapes";

const print = printer(KOTLIN);
const WORDS = new Set("fun object val typealias typeof when data companion internal open inner lateinit suspend tailrec vararg where native goto int long short byte char double float synchronized transient volatile throws strictfp".split(" "));
const num = (n: number): string => String(Math.round(n * 100) / 100);
const float = (n: number): string => `${num(n)}f`;
const double = (n: number): string => (Number.isInteger(n) ? `${n}.0` : String(n));
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Couleur hex du design (#RVB ou #RRVVBBAA) → `Color(0xAARRVVBB)`. */
function hexColor(hex: string): string {
  const h = hex.slice(1);
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  return `Color(0x${(full.slice(6) || "FF").toUpperCase()}${full.slice(0, 6).toUpperCase()})`;
}

/** Identifiants Kotlin des tokens, les mêmes dans le thème et dans les écrans. */
class ThemeNames {
  readonly color = new Names(camel, "color", ["light", "dark", "current"], WORDS);
  readonly radius = new Names(camel, "radius", [], WORDS);
  readonly font = new Names(camel, "text", ["button", "family"], WORDS);
  readonly motion = new Names(camel, "motion", [], WORDS);
  constructor(t: FullTheme) {
    t.light.forEach(([k]) => this.color.of(k));
    t.radius.forEach(([k]) => this.radius.of(k));
    t.fonts.forEach(([k]) => this.font.of(k));
    t.motion.forEach(([k]) => this.motion.of(k));
  }
}

/** Icônes qui se remplissent une fois allumées. */
const FILLED = ["heart", "bookmark"];

/** Icônes du design, avec leur nom dans `AppIcons`. Un nom inconnu devient une pastille. */
class Icons {
  private names = new Names(pascal, "Icon", [], WORDS);
  private paths = new Map<string, string>();
  constructor() {
    // Ceux que les composants dessinent eux-mêmes.
    ["back", "search", "image", "chevron-right", ...FILLED, "play", "pause"].forEach((n) => this.of(n));
  }
  of(name: string): string {
    const known = iconPath(name);
    const id = this.names.of(known ? name : "unknown");
    this.paths.set(id, known ?? iconPath("grid") ?? "M3 3h18v18h-18Z");
    return `AppIcons.${id}`;
  }
  file(): string {
    const list = [...this.paths].sort(([a], [b]) => (a < b ? -1 : 1));
    return ["package com.example.app.components", "", "/** Les icônes que l'application utilise, dessinées comme dans WordMobile. */", "object AppIcons {", ...list.map(([id, path]) => `    val ${id} = lineIcon(${str(id)}, ${str(path)})`), ...FILLED.map((n) => `    val ${this.names.of(n)}Filled = lineIcon("${this.names.of(n)}Filled", ${str(iconPath(n)!)}, filled = true)`), "}", ""].join("\n");
  }
}

/** Où chaque nom s'importe ; ce qui n'y est pas n'a pas besoin d'import. */
const IMPORTS: Record<string, string[]> = {
  "androidx.compose.foundation": ["BorderStroke", "background", "border", "horizontalScroll", "rememberScrollState", "verticalScroll"],
  "androidx.compose.foundation.layout": ["Arrangement", "Box", "Column", "IntrinsicSize", "PaddingValues", "Row", "Spacer", "fillMaxHeight", "fillMaxSize", "fillMaxWidth", "height", "padding", "width"],
  "androidx.compose.foundation.shape": ["RoundedCornerShape"],
  "androidx.compose.material3": ["Text"],
  "androidx.compose.runtime": ["Composable", "getValue", "mutableIntStateOf", "mutableStateOf", "remember", "setValue"],
  "androidx.compose.runtime.saveable": ["rememberSaveable"],
  "androidx.compose.ui": ["Alignment", "Modifier"],
  "androidx.compose.ui.draw": ["alpha"],
  "androidx.compose.ui.graphics": ["Color"],
  "androidx.compose.ui.layout": ["ContentScale"],
  "androidx.compose.ui.platform": ["testTag"],
  "androidx.compose.ui.tooling.preview": ["Preview"],
  "androidx.compose.ui.unit": ["dp"],
  "com.example.app.components": [
    "AddedLines", "Anchor", "AppButton", "AppHeader", "AppIcon", "AppIcons", "AppInput", "AppPicture", "AppScreen", "AppShadow", "AppTab", "AppTabBar", "AppTable", "AppToggle", "BoxStyle", "ButtonVariant", "CartLines", "Chart", "ChartKind", "ChartPoint", "CountUp", "Drawing",
    "EnterEffect", "HeaderAction", "InputKind", "NoOrders", "OtherPage", "Scene", "SceneObject", "ScreenStatus", "SearchResults", "Sent", "Shape", "Solid", "ToggleKind", "Vec3", "appShadow", "enter", "floating", "profilePhoto", "pulse", "search", "spaceAround", "spaceBetween", "tap", "topLine",
  ],
  "com.example.app.data": ["Account", "Added", "Answers", "ArticleSheet", "Cart", "Catalog", "Orders", "Saved"],
  "com.example.app.navigation": ["LocalNavigator", "Route", "Transition"],
  "com.example.app.theme": ["AppMotion", "AppRadius", "AppSpace", "AppText", "AppTheme"],
};
const HOME = new Map(Object.entries(IMPORTS).flatMap(([from, names]) => names.map((n): [string, string] => [n, `import ${from}.${n}`])));
function importsOf(lines: Line[]): string[] {
  const out = new Set<string>();
  for (const { text } of lines) {
    // Les mots d'un texte ou d'un commentaire ne sont pas du code.
    const code = text.replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/\/\/.*$/, "");
    for (const m of code.matchAll(/(^|[^\w.]|\.)([A-Za-z]\w*)/g)) {
      const from = HOME.get(m[2]);
      // Derrière un point : seulement une extension (`.padding(`, `16.dp`), pas un membre (`Transition.Fade`).
      if (from && (m[1] !== "." || /^[a-z]/.test(m[2]))) out.add(from);
    }
  }
  // `by` les appelle sans les nommer.
  if (lines.some((l) => / by remember(Saveable)? /.test(l.text))) ["getValue", "setValue"].forEach((n) => out.add(HOME.get(n)!));
  return [...out].sort();
}

/** Noms qu'une variable d'écran cacherait. */
const TAKEN = [...HOME.keys(), "c", "nav", "status", "query", "found", "draft", "messages", "send", "sheet", "article", "it", "item", "row", "added", "email", "password", "again", "name", "lastName"].map((n) => n.toLowerCase());

/* ---------- Écrans ---------- */

class ScreenWriter {
  constructor(
    private tokens: Tokens,
    private names: ThemeNames,
    private icons: Icons,
    /** Écran → sa valeur dans `Route`. */
    private routes: ReadonlyMap<string, string>,
    private live: Live,
    private page: Screen,
    /** L'application a un serveur : ce que cet écran y prend. */
    private online: Online | null,
  ) {}
  /** On dessine la carte d'un article de la base (`item`), et non un élément du design. */
  private item: Article | null = null;
  /** La rangée d'une grille dont on dessine les cartes ajoutées, et combien elle en porte. */
  private grid: More["row"];
  /** On est dans une des cartes de la rangée. */
  private inRow = false;
  private picks = new Names(camel, "choix", TAKEN, WORDS);

  /* Ce qui vit dans l'écran */

  private choice(id: string): { c: Choice; i: number; name: string } | null {
    const c = this.live.choices.find((x) => x.buttons.includes(id));
    return c ? { c, i: c.buttons.indexOf(id), name: this.picks.of(c.id) } : null;
  }
  /** Le « Choisi » d'une ligne ne se montre que sur la ligne choisie. */
  private chosen(id: string): string | undefined {
    const mark = this.live.marks.get(id);
    return mark && `${this.picks.of(mark.choice.id)} == ${mark.i}`;
  }
  /** Un texte du design ; dans le panier ou une fiche, il suit les articles. */
  private words(id: string, text: string): string {
    const said = saidBy(this.live, this.online, this.item, id, text);
    switch (said.by) {
      case "item":
        return `item.${said.part}`;
      case "line":
        return `Cart.line(${str(said.line)}, ${str(text)})`;
      case "paid":
      case "total":
      case "fee":
        return `Cart.${said.by}(${str(text)})`;
      case "account":
        return `Account.${said.word}(${str(text)})`;
      case "placed":
        return `Orders.placed(${str(text)})`;
      case "catalog":
        return `Catalog.${said.part}(${str(said.id)}, ${str(text)})`;
      case "sheet":
        return `sheet.show(${str(text)})`;
    }
    return (this.live.forms.quotes.get(id) ?? []).reduce((said, q) => `Answers.say(${said}, ${str(q.name)}, ${str(q.drawn)})`, str(text));
  }
  /** Nom d'un favori ; dans une fiche, chaque article a le sien. */
  private kept(id: string): string {
    const name = str(savedName(this.page, id));
    if (this.item) return `${name.slice(0, -1)}/\${item.id}"`;
    return this.live.sheet ? `sheet.saved(${name})` : name;
  }
  /** Dans une carte répétée, le nom d'un élément porte celui de l'article. */
  private tag(id: string): string {
    return this.item ? `${str(id).slice(0, -1)}/\${${this.grid && !this.inRow ? "row.first()" : "item"}.id}"` : str(id);
  }
  /** La carte d'un article de la base : le même dessin que celle du design, une fois par article de `list`. */
  private each(card: Element, ctx: Ctx, more: More, list: string): Block {
    [this.item, this.grid] = [more.article, more.row];
    const { id: _, ...doc } = this.element(card, { ...ctx, start: 0 });
    [this.item, this.grid] = [null, undefined];
    return { ...doc, notes: [], loop: more.row ? `for (row in ${list}.chunked(${more.row.size})) {` : `for (item in ${list}) {` };
  }
  /** Connecter, inscrire, déconnecter ou effacer le compte, puis le lien. */
  private enter(id: string, action: Action | undefined): string | undefined {
    if (!this.online?.account) return undefined;
    const { form, forgot, exits, removes } = this.online.account;
    const go = this.go(action);
    const next = go ? `{ ${go} }` : "{}";
    if (form?.submit === id) {
      const names = [...accountFields(this.online.account).values()];
      const args = names.filter((n) => n !== "lastName").map((n) => `${n} = ${n === "name" && names.includes("lastName") ? '"$name $lastName"' : n}`);
      return `Account.${form.signUp ? "signUp" : "signIn"}(${args.join(", ")}) ${next}`;
    }
    if (forgot?.submit === id) return `Account.forgotPassword(email = email) ${next}`;
    const run = exits.has(id) ? "signOut" : removes.has(id) ? "remove" : undefined;
    return run && `Account.${run} ${next}`;
  }
  /** La variable qui garde ce qu'on tape. */
  private entry(id: string): string {
    return accountFields(this.online?.account).get(id) ?? this.picks.of(id);
  }
  /** Les lignes d'un formulaire. */
  private lines(form: string): string {
    return this.picks.of(`added-${form}`);
  }
  /** Ce que dit un champ, un choix ou la fiche. */
  private answer(from: Source): string {
    if ("input" in from) return this.entry(from.input);
    if ("article" in from) return `sheet.open.${from.article}`;
    return `listOf(${from.choice.labels.map(str).join(", ")})[${this.picks.of(from.choice.id)}]`;
  }
  /** Ce que le client dit de sa commande : son nom, son adresse… */
  private details(id: string): string {
    const said = this.live.forms.details.get(id) ?? [];
    return said.length ? `details = listOf(${said.map(({ label, from }) => `${str(label)} to ${"kept" in from ? `Answers.read(${str(from.kept)})` : this.answer(from)}`).join(", ")})` : "";
  }
  /** Ce qu'un bouton valide avant de suivre son lien. */
  private submit(id: string): string[] {
    const { keeps, adds } = this.live.forms;
    const kept = keeps.get(id);
    const line = adds.get(id);
    return [
      ...(kept ? [`Answers.keep(${kept.map((a) => `${str(a.name)} to ${this.answer(a.source)}`).join(", ")})`] : []),
      ...(line ? [`Added(${str(this.page.id)}).add(${line.map((s) => this.answer(s)).join(", ")})`] : []),
    ];
  }
  /** Ce qu'un élément fait au panier, puis son lien. */
  private run(id: string, action: Action | undefined): string | undefined {
    const { adds, edits, pays } = this.live.cart ?? {};
    const edit = edits?.get(id);
    const enters = this.enter(id, action);
    if (enters) return enters;
    if (edit) return `Cart.change(${str(edit.line)}, ${edit.by})`;
    const pick = this.choice(id);
    if (pick) return `${pick.name} = ${pick.i}`;
    const opens = this.live.opens.get(id);
    const go = this.go(action, this.live.sheet?.carries.has(id) ? "sheet.id" : opens === undefined ? undefined : this.item ? "item.id" : str(opens));
    const article = adds?.get(id);
    if (go && pays?.has(id) && this.online) {
      const found = laterOf(this.live);
      const later = found ? `later = ${found.at.map((i) => `${this.choice(found.choice.buttons[0])!.name} == ${i}`).join(" || ")}` : "";
      const args = [later, this.details(id)].filter(Boolean).join(", ");
      return [...this.submit(id), `Orders.send${args && `(${args})`} { ${go}; Cart.clear() }`].join("; ");
    }
    const steps = [...this.submit(id), ...(go ? [go] : []), ...(go && pays?.has(id) ? ["Cart.clear()"] : [])];
    if (!article) return steps.length ? steps.join("; ") : undefined;
    const picked = this.live.cart!.options.map((c) => `listOf(${c.labels.map(str).join(", ")})[${this.choice(c.buttons[0])!.name}]`);
    const option = picked.length ? `, ${picked.length > 1 ? picked.join(' + ", " + ') : picked[0]}` : "";
    const add = this.item && article.title === this.item.title ? `Cart.add(item.title, item.price${option})` : article.title === this.live.sheet?.drawn.title ? `Cart.add(sheet.open.title, sheet.open.price${option})` : `Cart.add(${str(article.title)}, ${str(article.price)}${option})`;
    return go ? `${add}; ${go}` : add;
  }
  private results(): Block {
    const { finder, others, owner } = this.live;
    const say = (o: (typeof others)[number], part: "title" | "text") => (o.article !== undefined && this.online?.sold.has(o.article) ? `Catalog.${part}(${str(o.article)}, ${str(o[part])})` : str(o[part]));
    const list = others.map((o): Doc => block("OtherPage", [["title", say(o, "title")], ["page", str(o.screenName)], ["text", say(o, "text")], ["onClick", `{ ${this.go({ navigate: o.to ?? o.screenId }, o.article === undefined ? undefined : str(o.article)) ?? this.go({ navigate: o.screenId }) ?? ""} }`]]));
    return block("SearchResults", [["none", `found.none${this.online?.catalog?.more ? " && added.isEmpty()" : ""}${this.live.forms.receivers.map((r) => ` && ${this.lines(r.form)}.lines.isEmpty()`).join("")}`], finder!.inputs.length > 0 && ["query", "query"], list.length > 0 && ["others", { items: list }]], { id: owner });
  }
  /** Ce que l'écran retient, et ce qu'il cherche. */
  private state(): Line[] {
    const { finder, choices, composer, owner } = this.live;
    const out: Line[] = [];
    if (this.live.sheet) out.push({ text: `val sheet = ArticleSheet(${str(this.live.sheet.drawn.id)}, article)` });
    const saved = (name: string, value: string, id: string) => out.push({ text: `var ${name} by rememberSaveable { ${value} }`, id });
    const signs = accountFields(this.online?.account);
    // Un mot de passe ne se garde pas, même quand Android met l'application de côté.
    for (const [id, name] of signs) out.push({ text: `var ${name} by ${name === "password" || name === "again" ? "remember" : "rememberSaveable"} { mutableStateOf("") }`, id });
    if (finder?.inputs.length) saved("query", 'mutableStateOf("")', finder.inputs[0]);
    for (const c of choices) saved(this.picks.of(c.id), `mutableIntStateOf(${c.initial})`, c.id);
    if (finder) {
      const asked: Doc[] = finder.inputs.length ? ["query"] : [];
      for (const c of choices) {
        if (!c.words) continue;
        const name = this.picks.of(c.id);
        asked.push(`${c.initial < 0 ? `if (${name} < 0) "" else ` : ""}listOf(${c.words.map(str).join(", ")})[${name}]`);
      }
      out.push({ text: "// Où chercher : les textes de chaque élément.", id: owner }, { text: "val found = search(", id: owner });
      out.push(...indent(print({ items: asked }, owner, KOTLIN.width - 8, "", ","), 4));
      for (const i of finder.items) {
        const sold = this.online?.catalog?.cards.get(i.id);
        out.push({ text: `    ${str(i.id)} to ${sold === undefined ? str(i.text) : `Catalog.text(${str(sold)}, ${str(i.text)})`},`, id: i.id });
      }
      out.push({ text: ")", id: owner });
    }
    if (this.online?.catalog?.more) out.push({ text: "// Les articles mis dans la base après le dessin." }, { text: `val added = Catalog.added(${finder ? "found::fits" : ""})` });
    const { inputs, receivers } = this.live.forms;
    for (const id of inputs) if (!signs.has(id)) saved(this.picks.of(id), 'mutableStateOf("")', id);
    for (const r of receivers) out.push({ text: `val ${this.lines(r.form)} = Added(${str(r.form)}${finder ? ", found::fits" : ""})`, id: r.into });
    if (composer) {
      saved("draft", 'mutableStateOf("")', composer.input);
      const name = this.kept(composer.into);
      const send = [`val messages = Saved.texts(${name})`, "fun send() {", "    if (draft.isBlank()) return", `    Saved.add(${name}, draft.trim())`, '    draft = ""', "}"];
      out.push(...send.map((text): Line => ({ text, id: composer.input })));
    }
    return out;
  }

  private color(ref: string | undefined): string | undefined {
    if (ref === undefined || resolveColor(this.tokens, ref, "light") === undefined) return undefined;
    return ref.startsWith("#") ? hexColor(ref) : `c.${this.names.color.of(ref.slice(6))}`;
  }
  private size(ref: string | number | undefined): string | undefined {
    if (resolveSize(this.tokens, ref) === undefined) return undefined;
    if (typeof ref === "number") return `${ref}.dp`;
    const name = ref!.slice(ref!.indexOf(".") + 1);
    return ref!.startsWith("space.") ? `AppSpace.s${name}` : `AppRadius.${this.names.radius.of(name)}`;
  }
  private font(ref: string | undefined): string {
    return `AppText.${ref && resolveFont(this.tokens, ref) ? this.names.font.of(ref.slice(5)) : "body"}`;
  }
  private timing(ref: string | undefined): string | undefined {
    return resolveMotion(this.tokens, ref) ? `AppMotion.${this.names.motion.of(ref!.slice(7))}` : undefined;
  }
  /** Arguments de `padding(...)` ou de `PaddingValues(...)`. */
  private insets(s: Parameters<typeof sides>[0]): Arg[] | undefined {
    const v = sides(s);
    if (!v) return undefined;
    const zero = (x: Parameters<typeof resolveSize>[1]) => (resolveSize(this.tokens, x) ? this.size(x) : undefined);
    if ("all" in v) {
      const all = zero(v.all);
      return all ? [[null, all]] : undefined;
    }
    const [l, t, r, b] = [v.left, v.top, v.right, v.bottom].map(zero);
    const list: [string, string | undefined][] = l === r && t === b ? [["horizontal", l], ["vertical", t]] : [["start", l], ["top", t], ["end", r], ["bottom", b]];
    const out = list.flatMap(([k, x]): Arg[] => (x ? [[k, x]] : []));
    return out.length ? out : undefined;
  }
  private border(el: Element): { width: string; color: string } | undefined {
    const s = el.style;
    return s?.borderWidth ? { width: `${s.borderWidth}.dp`, color: this.color(s.borderColor) ?? "c.border" } : undefined;
  }
  private shadow(el: Element): string | undefined {
    const s = el.style?.shadow;
    return s && s !== "none" ? `AppShadow.${cap(s)}` : undefined;
  }

  private go(a: Action | undefined, article?: string): string | undefined {
    if (!a) return undefined;
    if (a.back) return "nav.back()";
    const to = a.navigate === undefined ? undefined : this.routes.get(a.navigate);
    return to && `nav.open(Route.${to}${a.transition && a.transition !== "push" ? `, Transition.${cap(a.transition)}` : ""}${article === undefined ? "" : `, article = ${article}`})`;
  }

  /** La place d'un élément chez son parent, et ce qui l'anime. */
  private outer(el: Element, ctx: Ctx): { chain: Doc[]; at: ReturnType<typeof place> } {
    const s = el.style ?? {};
    const m = el.motion;
    const at = place(el, ctx, this.tokens);
    const chain: Doc[] = [`.testTag(${this.tag(el.id)})`];
    const main = at.part > 0;
    if (main) chain.push(ctx.dir === "row" && ctx.shrink ? `.weight(${float(at.part)}, fill = false)` : `.weight(${float(at.part)})`);
    const wide = at.wide && !(main && ctx.dir === "row");
    const high = at.high && !(main && ctx.dir === "column");
    if (wide && high) chain.push(".fillMaxSize()");
    else if (wide) chain.push(".fillMaxWidth()");
    else if (high) chain.push(".fillMaxHeight()");
    if (ctx.separator) {
      if (s.borderWidth === undefined) chain.push(".topLine(c.border)");
      if (!setsTop(s.padding)) chain.push(`.padding(top = ${ctx.separator})`);
    }
    const margin = this.insets(s.margin);
    if (margin) chain.push(block(".padding", margin));
    const enter = m?.enter && m.enter.effect !== "countUp" ? this.timing(m.enter.timing) : undefined;
    if (enter) {
      const delay = ctx.start + (m!.enter!.delay ?? 0);
      chain.push(`.enter(EnterEffect.${cap(m!.enter!.effect)}, ${enter}${delay ? `, delay = ${delay}` : ""})`);
    }
    const loop = m && "loop" in m && m.loop ? this.timing(m.loop.timing) : undefined;
    if (loop) chain.push(`.${loopOf(el)?.effect === "float" ? "floating" : "pulse"}(${loop})`);
    if (s.opacity !== undefined && s.opacity < 1) chain.push(`.alpha(${float(s.opacity)})`);
    const width = at.capped ? "240.dp" : s.width === "fill" || s.width === "hug" ? undefined : this.size(s.width);
    const height = s.height === "fill" || s.height === "hug" ? undefined : this.size(s.height);
    if (width) chain.push(`.width(${width})`);
    if (height) chain.push(`.height(${height})`);
    return { chain, at };
  }
  /** Ombre, fond et bordure d'une boîte simple. */
  private look(el: Element, bg?: string): Doc[] {
    const color = this.color(el.style?.bg) ?? bg;
    const radius = resolveSize(this.tokens, el.style?.radius) ? this.size(el.style!.radius) : undefined;
    const shape = radius ? `, RoundedCornerShape(${radius})` : "";
    const [border, shadow] = [this.border(el), this.shadow(el)];
    return [
      ...(shadow ? [`.appShadow(${shadow}${radius ? `, ${radius}` : ""})`] : []),
      ...(color ? [`.background(${color}${shape})`] : []),
      ...(border ? [`.border(${border.width}, ${border.color}${shape})`] : []),
    ];
  }
  private padding(el: Element): Doc[] {
    const p = this.insets(el.style?.padding);
    return p ? [block(".padding", p)] : [];
  }
  /** `BoxStyle(...)` d'un composant. */
  private boxArg(el: Element): Arg | null {
    const [border, padding] = [this.border(el), this.insets(el.style?.padding)];
    const args = (
      [
        ["color", this.color(el.style?.bg)],
        ["radius", this.size(el.style?.radius)],
        ["border", border && `BorderStroke(${border.width}, ${border.color})`],
        ["shadow", this.shadow(el)],
        ["padding", padding && block("PaddingValues", padding)],
      ] as [string | null, Doc | undefined][]
    ).filter((a): a is Arg => a[1] !== undefined);
    return args.length ? ["box", block("BoxStyle", args)] : null;
  }

  /** Un élément, prêt à être l'enfant de son parent. */
  element(el: Element, ctx: Ctx): Block {
    const { chain, at } = this.outer(el, ctx);
    const own = isContainer(el) ? this.container(el, ctx, at, chain) : this.leaf(el, ctx, at, chain);
    const names = this.live.hides.get(el.id);
    const has = this.live.cart?.lines.has(el.id) ? `Cart.has(${str(el.id)})` : undefined;
    if (this.item) return { ...own, id: el.id };
    const sold = this.online?.catalog?.cards.get(el.id);
    const there = sold === undefined ? undefined : `Catalog.has(${str(sold)})`;
    const first = [there, has].filter(Boolean).join(" && ");
    const when = names ? block(`${first && `${first} && `}found.shows`, names.map((n) => [null, str(n)]), { chain: this.live.keepsList(el.id).map((form) => ` || ${this.lines(form)}.lines.isNotEmpty()`) }) : [first, this.chosen(el.id)].filter(Boolean).join(" && ");
    return { ...own, id: el.id, notes: remarks(el), ...(when ? { when } : {}) };
  }

  private leaf(el: Exclude<Element, Container>, ctx: Ctx, at: ReturnType<typeof place>, outer: Doc[]): Block {
    const mod = (...more: Doc[]): Arg => ["modifier", { call: "Modifier", bare: true, chain: [...outer, ...more] }];
    const tall = at.tall || at.high || resolveSize(this.tokens, el.style?.height) !== undefined;
    const ink = this.color(el.style?.color);
    const inkArg: Arg | null = ink ? ["ink", ink] : null;
    const press = el.motion && "press" in el.motion && el.motion.press ? this.timing(el.motion.press.timing) : undefined;
    const go = this.run(el.id, "action" in el ? el.action : undefined);
    const touch: (Arg | null)[] = [press ? ["press", press] : null, go ? ["onClick", `{ ${go} }`] : null];
    switch (el.type) {
      case "text": {
        const inner = [...this.look(el), ...this.padding(el)];
        if (el.content === "") return block("Box", [[null, mod(...inner)[1]]]);
        const font = this.font(el.variant);
        const enter = el.motion?.enter;
        const timing = enter?.effect === "countUp" ? this.timing(enter.timing) : undefined;
        const delay = ctx.start + (enter?.delay ?? 0);
        return block(timing ? "CountUp" : "Text", [
          ["text", this.words(el.id, el.content)],
          timing ? ["timing", timing] : null,
          mod(...inner),
          timing && delay ? ["delay", String(delay)] : null,
          ink ? ["color", ink] : null,
          font !== "AppText.body" && ["style", font],
        ]);
      }
      case "button": {
        const pick = this.choice(el.id);
        const variant: Arg | null = pick ? ["variant", `if (${pick.name} == ${pick.i}) ButtonVariant.Primary else ButtonVariant.${cap(pick.c.off)}`] : el.variant && el.variant !== "primary" ? ["variant", `ButtonVariant.${cap(el.variant)}`] : null;
        if (pick) touch[1] = ["onClick", `{ ${pick.name} = ${pick.c.initial < 0 ? `if (${pick.name} == ${pick.i}) -1 else ` : ""}${pick.i} }`];
        else if (this.live.composer?.send === el.id) touch[1] = ["onClick", "{ send() }"];
        return block("AppButton", [["label", this.words(el.id, el.label)], mod(), variant, !!el.icon && ["icon", this.icons.of(el.icon)], inkArg, this.boxArg(el), ...touch]);
      }
      case "input": {
        const typed: Arg[] = this.live.finder?.inputs.includes(el.id)
          ? [["value", "query"], ["onValueChange", "{ query = it }"]]
          : this.live.composer?.input === el.id ? [["value", "draft"], ["onValueChange", "{ draft = it }"], ["onSubmit", "{ send() }"]]
          : this.live.forms.inputs.has(el.id) || accountFields(this.online?.account).has(el.id) ? [["value", this.entry(el.id)], ["onValueChange", `{ ${this.entry(el.id)} = it }`]] : [];
        return block("AppInput", [mod(), el.kind && el.kind !== "text" && ["kind", `InputKind.${cap(el.kind)}`], !!el.label && ["label", str(el.label)], !!el.placeholder && ["placeholder", str(el.placeholder)], ...typed, this.boxArg(el)]);
      }
      case "image": {
        const src = imageSrc(el.src);
        const width = resolveSize(this.tokens, el.style?.width);
        const follows = !this.item && !!this.live.sheet?.follows.has(el.id);
        const said = this.item ? undefined : this.online?.catalog?.parts.get(el.id);
        return block("AppPicture", [["alt", this.item ? "item.title" : said ? `Catalog.alt(${str(said.id)}, ${str(el.alt)})` : follows ? `sheet.alt(${str(el.alt)})` : str(el.alt)], mod(), this.item ? ["src", "item.src"] : said ? ["src", `Catalog.src(${str(said.id)}${src ? `, ${str(src)}` : ""})`] : follows ? ["src", `sheet.src(${src ? str(src) : ""})`] : !!src && ["src", str(src)], el.fit === "contain" && ["fit", "ContentScale.Fit"], width !== undefined && width < 100 && ["small", "true"], inkArg, this.boxArg(el), ...touch]);
      }
      case "icon": {
        const size = this.size(el.size);
        const toggle = this.live.toggles.get(el.id);
        if (toggle) return block("AppToggle", [["kind", `ToggleKind.${cap(toggle)}`], ["label", str(el.role ?? el.name)], mod(...this.look(el), ...this.padding(el)), size ? ["size", size] : null, ink || ctx.ink !== "c.text" ? ["color", ink ?? ctx.ink] : null, press ? ["press", press] : null, (toggle === "heart" || toggle === "bookmark") && ["name", this.kept(el.id)]]);
        const send = this.live.composer?.send === el.id;
        const tap = send || go || press ? [this.tap(press, send ? "send()" : go, send ? "Envoyer" : this.live.cart?.edits.get(el.id)?.by === 0 ? "Retirer" : (el.role ?? el.name))] : [];
        return block("AppIcon", [["icon", this.icons.of(el.name)], mod(...tap, ...this.look(el), ...this.padding(el)), size ? ["size", size] : null, ink || ctx.ink !== "c.text" ? ["color", ink ?? ctx.ink] : null]);
      }
      case "header": {
        const actions = (el.actions ?? []).map((a, i): Doc => {
          const toggle = headerToggle(el, i);
          if (toggle) return block("HeaderAction", [[null, this.icons.of(iconOf(a))], [null, str(iconOf(a))], [null, `ToggleKind.${cap(toggle)}`], [null, this.kept(`${el.id}-${i}`)]]);
          const name = typeof a === "string" ? a : a.icon;
          const run = typeof a === "string" ? undefined : this.go(a.action);
          return block("HeaderAction", [[null, this.icons.of(name)], [null, str(name)], run ? ["onClick", `{ ${run} }`] : null]);
        });
        return block("AppHeader", [["title", this.words(el.id, el.title)], mod(), !!el.back && ["onBack", "{ nav.back() }"], actions.length > 0 && ["actions", { items: actions }], inkArg ?? (ctx.ink === "c.text" ? null : ["ink", ctx.ink]), this.boxArg(el)]);
      }
      case "tabbar": {
        const tabs = el.tabs.map((t): Doc => {
          const to = t.action && this.routes.get(t.action.navigate);
          return block("AppTab", [[null, this.icons.of(t.icon)], [null, str(t.label)], to ? [null, `{ nav.openTab(Route.${to}) }`] : null]);
        });
        return block("AppTabBar", [["tabs", { items: tabs }], mod(), el.active ? ["active", String(el.active)] : null, this.boxArg(el)]);
      }
      case "chart":
        return block("Chart", [
          ["kind", `ChartKind.${cap(el.kind)}`],
          ["data", { items: el.data.map((d) => block("ChartPoint", [[null, str(d.label)], [null, double(d.value)], this.color(d.color) ? [null, this.color(d.color)!] : null])) }],
          ["alt", str(el.alt)],
          mod(...(tall ? [] : [".height(190.dp)"]), ...this.look(el), ...this.padding(el)),
          ink ? ["color", ink] : null,
        ]);
      case "table":
        return block("AppTable", [["columns", { items: el.columns.map(str) }], ["rows", el.rows.length ? { items: el.rows.map((r) => ({ items: r.map(str) })) } : "emptyList()"], mod(...this.look(el), ...this.padding(el)), inkArg]);
      case "scene": {
        const vec = (v: readonly number[]) => `Vec3(${v.map((x) => `${x}f`).join(", ")})`;
        const objects = el.objects.map((o) => block("SceneObject", [[null, `Solid.${cap(o.shape)}`], ["size", vec(o.size)], ["color", this.color(o.color) ?? "c.primary"], o.position ? ["position", vec(o.position)] : null, o.rotation ? ["rotation", vec(o.rotation)] : null]));
        return block("Scene", [["objects", { items: objects }], ["alt", str(el.alt)], mod(...(tall ? [] : [".height(220.dp)"]), ...this.look(el), ...this.padding(el)), el.camera ? ["yaw", float(el.camera.yaw)] : null, el.camera ? ["pitch", float(el.camera.pitch)] : null, el.spin ? ["spin", "true"] : null]);
      }
      case "drawing":
        return this.drawing(el.alt, el.view, marks(el.shapes), mod(...this.look(el), ...this.padding(el)));
      case "diagram": {
        const plan = layoutDiagram(el);
        return this.drawing(el.alt, plan, diagramMarks(el, plan), mod(...this.look(el), ...this.padding(el)), tall ? undefined : `${num(plan.width * 1.15)}.dp`);
      }
    }
  }

  private tap(press: string | undefined, go: string | undefined, label?: string): Doc {
    const args = [press, label && `label = ${str(label)}`].filter(Boolean).join(", ");
    return `.tap${args || !go ? `(${args})` : ""}${go ? ` { ${go} }` : ""}`;
  }
  private drawing(alt: string, view: { width: number; height: number }, list: Mark[], modifier: Arg, maxWidth?: string): Block {
    const shapes = list.map((m) => {
      const [fill, stroke] = [this.color(m.fill), this.color(m.stroke)];
      const paint: (Arg | null)[] = [fill ? ["fill", fill] : null, stroke ? ["stroke", stroke] : null, stroke && m.strokeWidth !== undefined && m.strokeWidth !== 2 ? ["strokeWidth", float(m.strokeWidth)] : null, m.opacity !== undefined && m.opacity < 1 ? ["opacity", float(m.opacity)] : null];
      if ("path" in m) return block("Shape.Line", [[null, str(m.path)], ...paint]);
      return block("Shape.Label", [[null, str(m.text)], ["x", float(m.x)], ["y", float(m.y)], ["size", float(m.size)], m.anchor && m.anchor !== "start" ? ["anchor", `Anchor.${cap(m.anchor)}`] : null, ...paint]);
    });
    return block("Drawing", [["alt", str(alt)], ["width", float(view.width)], ["height", float(view.height)], ["shapes", { items: shapes }], modifier, maxWidth ? ["maxWidth", maxWidth] : null]);
  }

  private container(el: Container, ctx: Ctx, at: ReturnType<typeof place>, outer: Doc[]): Block {
    const row = el.type === "row";
    const { own, measure, longest, even } = inside(el, { ...ctx, shrink: at.shrink, tall: at.tall }, this.tokens);
    own.ink = this.color(el.style?.color) ?? ctx.ink;
    const gap = resolveSize(this.tokens, el.gap) ? this.size(el.gap) : undefined;
    const separator = el.type === "list" ? (this.size(el.gap) ?? "8.dp") : undefined;
    const stagger = el.motion?.stagger ?? 0;
    const cards = this.grid?.id === el.id;
    if (cards) this.inRow = true;
    const body = el.children.map((k, i): Doc => {
      const b = this.element(k, { ...own, start: stagger * i, ...(i && separator ? { separator } : {}) });
      if (k !== longest || shares(k)) return b;
      // Un texte long laisse leur place aux autres.
      const modifier = b.args?.find((a) => a[0] === "modifier")?.[1];
      if (typeof modifier === "object" && "chain" in modifier) modifier.chain!.splice(1, 0, ".weight(1f, fill = false)");
      return b;
    });
    if (cards) {
      this.inRow = false;
      // La même carte, une fois par article de la rangée ; ce qui manque reste vide.
      const { size } = this.grid!;
      body.splice(0, body.length, { ...(body[0] as Block), id: undefined, loop: "for (item in row) {" });
      if (size > 1) body.push(block("Spacer", [[null, `Modifier.weight(${size > 2 ? `(${size} - row.size).toFloat()` : "1f"})`]], { when: `row.size < ${size}` }));
    }
    const { more, orders } = (!this.item && this.online?.catalog) || {};
    /** Pose des éléments de plus après celui-ci. */
    const after = (id: string, model: Element | undefined, one: More, list: string, ...others: Doc[]) => {
      const last = body.findIndex((b) => (b as Block).id === id);
      if (last >= 0 && model) body.splice(last + 1, 0, this.each(model, { ...own, ...(el.children[0].id !== id && separator ? { separator } : {}) }, one, list), ...others);
    };
    const model = more && el.children.find((k) => k.id === (more.row?.id ?? more.card));
    if (more && model) after(model.id, more.row && isContainer(model) ? { ...model, children: model.children.map(() => model.children.find((k) => k.id === more.card)!) } : model, more, "added");
    if (orders) after(orders.last, el.children.find((k) => k.id === orders.first.card) ?? el.children.find((k) => k.id === orders.last), { ...orders.first, row: undefined }, "Account.orders", block("NoOrders"));
    const { finder, composer } = this.live;
    const at0 = el.children.findIndex((k) => k.id === (finder?.before ?? finder?.after));
    if (finder && at0 >= 0) body.splice(finder.before === undefined ? at0 + 1 : at0, 0, this.results());
    const last = body.findIndex((b) => typeof b === "object" && "id" in b && b.id !== undefined && b.id === this.live.cart?.after);
    if (last >= 0) body.splice(last + 1, 0, block("CartLines", [], { id: this.live.cart!.after }));
    for (const r of this.live.forms.receivers) {
      const end = r.into === el.id ? body.findIndex((b) => typeof b === "object" && "id" in b && b.id === r.after) : -1;
      if (end >= 0) body.splice(end + 1, 0, block("AddedLines", [[null, this.lines(r.form)], !!r.opens && ["onOpen", `{ ${this.go(r.opens, "it")} }`]], { id: r.after }));
    }
    if (composer?.into === el.id) body.push(block("Sent", [[null, "messages"]], { id: composer.input }));

    const justify = el.justify ?? "start";
    const edge = row ? { start: "Alignment.Start", center: "Alignment.CenterHorizontally", end: "Alignment.End" } : { start: "Alignment.Top", center: "Alignment.CenterVertically", end: "Alignment.Bottom" };
    const plain = row ? { start: "Arrangement.Start", center: "Arrangement.Center", end: "Arrangement.End" } : { start: "Arrangement.Top", center: "Arrangement.Center", end: "Arrangement.Bottom" };
    const arrange =
      justify === "between" || justify === "around"
        ? gap ? `space${cap(justify)}(${gap})` : `Arrangement.Space${cap(justify)}`
        : gap ? `Arrangement.spacedBy(${gap}${justify === "start" ? "" : `, ${edge[justify]}`})` : justify === "start" ? undefined : plain[justify];
    const align = el.align === "center" || el.align === "end" ? (row ? { center: "Alignment.CenterVertically", end: "Alignment.Bottom" } : { center: "Alignment.CenterHorizontally", end: "Alignment.End" })[el.align] : undefined;

    const press = el.motion?.press ? this.timing(el.motion.press.timing) : undefined;
    const go = this.run(el.id, el.action);
    const chain: Doc[] = [
      ...outer,
      ...(even ? [".height(IntrinsicSize.Min)"] : []),
      ...(measure ? [".width(IntrinsicSize.Max)"] : []),
      ...(go || press ? [this.tap(press, go)] : []),
      ...(this.online?.account?.photo === el.id ? [`.profilePhoto(${this.size(el.style?.radius) ?? ""})`] : []),
      ...this.look(el, el.type === "card" ? "c.surface" : undefined),
      ...(el.scroll ? [row ? ".horizontalScroll(rememberScrollState())" : ".verticalScroll(rememberScrollState())"] : []),
      ...this.padding(el),
    ];
    return block(
      row ? "Row" : "Column",
      [["modifier", { call: "Modifier", bare: true, chain }], arrange ? [row ? "horizontalArrangement" : "verticalArrangement", arrange] : null, align ? [row ? "verticalAlignment" : "horizontalAlignment", align] : null],
      { body: body.length ? body : ["Unit"] },
    );
  }

  file(name: string, screen: Screen, dark: boolean | undefined, states: { kind: keyof typeof STATE_WORD; name: string }[]): CodeFile {
    const root = this.element(withMarks(screen.root, this.live.choices), ROOT);
    const state = indent(this.state(), 4);
    const content = indent([...(root.notes ?? []).map((n): Line => ({ text: `// ${n}`, id: screen.root.id })), ...print(root, screen.root.id, KOTLIN.width - 8)], 8);
    const line = (text: string): Line => ({ text });
    const frame = [dark === undefined ? "" : `dark = ${dark}`, scrolls(screen.root) ? "" : "fit = true"].filter(Boolean).join(", ");
    const uses = (what: RegExp) => [...state, ...content].some((l) => what.test(l.text.replace(/"(?:\\.|[^"\\])*"/g, '""')));
    const code: Line[] = [
      line(`/** Écran « ${comment(screen.name).replace(/\/\*/g, "/ *")} », dessiné dans WordMobile. */`),
      line("@Composable"),
      line(`fun ${name}(${[states.length && "status: ScreenStatus = ScreenStatus.Ready", this.live.sheet && 'article: String = ""'].filter(Boolean).join(", ")}) {`),
      ...(states.length ? [line("    when (status) {"), line("        ScreenStatus.Ready -> Unit"), ...states.map((s) => line(`        ScreenStatus.${STATE_WORD[s.kind]} -> return ${s.name}()`)), ...(states.length < 3 ? [line("        else -> Unit")] : []), line("    }")] : []),
      ...(uses(/\bnav\./) ? [line("    val nav = LocalNavigator.current")] : []),
      ...state,
      line(`    AppScreen${frame ? `(${frame})` : ""} { ${uses(/\bc\.\w/) ? "c" : "_"} ->`),
      ...content,
      line("    }"),
      line("}"),
      line(""),
      line("@Preview"),
      line("@Composable"),
      line(`private fun ${name}Preview() {`),
      line("    AppTheme {"),
      line(`        ${name}()`),
      line("    }"),
      line("}"),
    ];
    return fromLines(`screens/${name}.kt`, [line("package com.example.app.screens"), line(""), ...importsOf(code).map(line), line(""), ...code], screen.id);
  }
}

/* ---------- Thème ---------- */

const EASINGS = { linear: "LinearEasing", "ease-in": "EaseIn", "ease-out": "EaseOut", "ease-in-out": "EaseInOut", spring: "EaseOutBack" };

function themeFile(tokens: Tokens, names: ThemeNames): string {
  const t = fullTheme(tokens);
  const dark = new Map(t.dark);
  const google = googleFont(t.family);
  const family = google?.family ?? t.family;
  const colors = t.light.map(([k]) => names.color.of(k));
  const scheme = (pick: (k: string, v: string) => string) => t.light.map(([k, v]) => `            ${names.color.of(k)} = ${hexColor(pick(k, v))},`);
  const font = (name: string, f: { size: number; weight: number; lineHeight: number }) => `    val ${name} = style(${num(f.size)}, ${f.weight}, ${num(f.lineHeight)})`;
  const used = [...new Set(t.motion.map(([, m]) => EASINGS[m.easing]))];
  const imports = [
    ...["Easing", ...used].map((e) => `androidx.compose.animation.core.${e}`),
    "androidx.compose.foundation.isSystemInDarkTheme",
    ...["LocalContentColor", "LocalTextStyle", "MaterialTheme", "darkColorScheme", "lightColorScheme"].map((n) => `androidx.compose.material3.${n}`),
    ...["Composable", "CompositionLocalProvider", "Immutable", "ReadOnlyComposable", "staticCompositionLocalOf"].map((n) => `androidx.compose.runtime.${n}`),
    "androidx.compose.ui.graphics.Color",
    "androidx.compose.ui.text.TextStyle",
    ...["FontFamily", "FontWeight"].map((n) => `androidx.compose.ui.text.font.${n}`),
    "androidx.compose.ui.text.style.LineHeightStyle",
    ...["dp", "sp"].map((n) => `androidx.compose.ui.unit.${n}`),
  ];
  return `package com.example.app.theme

${imports.sort().map((i) => `import ${i}`).join("\n")}

// Le thème du design : changez-le dans WordMobile, onglet Thème.

@Immutable
data class AppColors(
${colors.map((n) => `    val ${n}: Color,`).join("\n")}
) {
    companion object {
        val light = AppColors(
${scheme((_, v) => v).join("\n")}
        )

        val dark = AppColors(
${scheme((k, v) => dark.get(k) ?? v).join("\n")}
        )

        /** Les couleurs de l'écran où l'on est. */
        val current: AppColors
            @Composable @ReadOnlyComposable
            get() = if (LocalDark.current) dark else light
    }
}

val LocalDark = staticCompositionLocalOf { false }

object AppSpace {
${t.space.map((v, i) => `    val s${i} = ${v}.dp`).join("\n")}
}

object AppRadius {
${t.radius.map(([k, v]) => `    val ${names.radius.of(k)} = ${v}.dp`).join("\n")}
}

object AppText {
    /**
     * Le design demande la police « ${comment(family).replace(/\/\*/g, "/ *")} ». Pour l'avoir, posez ses
     * fichiers dans res/font et citez-les ici : FontFamily(Font(R.font.nom)).
     */
    private val family: FontFamily = FontFamily.Default

${[...t.fonts.map(([n, f]) => font(names.font.of(n), f)), font("button", { ...t.fonts.find(([n]) => n === "body")![1], weight: 600 })].join("\n")}

    private fun style(size: Number, weight: Int, lineHeight: Number) = TextStyle(
        fontFamily = family,
        fontSize = size.toFloat().sp,
        fontWeight = FontWeight(weight),
        lineHeight = lineHeight.toFloat().sp,
        lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
    )
}

/** Un rythme ; [duration] est en millisecondes. */
@Immutable
data class MotionToken(val duration: Int, val easing: Easing)

object AppMotion {
${t.motion.map(([k, m]) => `    val ${names.motion.of(k)} = MotionToken(${m.duration}, ${EASINGS[m.easing]})`).join("\n")}
}

@Composable
fun AppTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val c = if (dark) AppColors.dark else AppColors.light
    val scheme = if (dark) darkColorScheme() else lightColorScheme()
    MaterialTheme(
        colorScheme = scheme.copy(
            primary = c.primary,
            onPrimary = c.onPrimary,
            surface = c.surface,
            onSurface = c.text,
            background = c.background,
            onBackground = c.text,
            outline = c.border,
        ),
    ) {
        CompositionLocalProvider(
            LocalDark provides dark,
            LocalContentColor provides c.text,
            LocalTextStyle provides AppText.body,
            content = content,
        )
    }
}
`;
}

/* ---------- Articles et panier ---------- */

/** Les fiches, celles des lignes ajoutées par un formulaire comprises. */
const withLines = (kit: string): string => kit.replace(/(private fun find\(id: String\): Article\? = .*)/, "$1 ?: addedArticle(id)");

const articlesFile = (list: Article[], catalog: Catalog | null): string => {
  const one = ({ id, title, price, initials, detail, image }: Article) => {
    const src = imageSrc(image?.src);
    return block("Article", [[null, str(title)], !!price && ["price", str(price)], !!initials && ["initials", str(initials)], !!detail && ["detail", str(detail)], !!src && ["src", str(src)], !!image && ["alt", str(image.alt)], !!catalog?.rows.has(id) && ["row", str(catalog.rows.get(id)!)], !!catalog?.papers.has(id) && ["order", "true"]]);
  };
  return ["package com.example.app.data", "", ...(catalog ? ["/**", " * Les articles dessinés, en attendant ceux de la base. `row` : leur identifiant", " * dans la table `articles` ; `order` : une commande d'exemple.", " */"] : ["/** Les articles que les écrans montrent. Remplacez-les par vos données. */"]), "val articles = mapOf(", ...list.flatMap((a) => indent(print(one(a), undefined, KOTLIN.width - 4, `${str(a.id)} to `, ","), 4).map((l) => l.text)), ")", ""].join("\n");
};

const cartFile = (lines: CartLine[], fees?: number): string =>
  ["package com.example.app.data", "", fees === undefined ? "/** Les lignes du panier telles que dessinées. Remplacez-les par vos données. */" : "/** Le panier dessiné. Avec un serveur, il commence vide ; ces lignes ne servent qu'à compter les totaux. */", "val drawn = listOf(", ...lines.map((l) => `    CartLine(${str(l.id)}, ${str(l.title)}, ${str(l.price)}, ${l.quantity}${l.option ? `, ${str(l.option)}` : ""}),`), ")", ...(fees === undefined ? [] : ["", "/** Ce que le total compte en plus des articles (livraison, service). Le serveur a le même montant, table `fees`. */", `const val FEES = ${double(fees)}`]), ""].join("\n");

/** Les fiches, celles des commandes du client comprises. */
const withOrders = (kit: string): string => kit.replace("= Catalog.article(id)", "= Catalog.article(id, Account.orders)");
/** Le même panier, au nom et au prix de la base. */
const onlineCart = (kit: string): string =>
  kit
    .replace("            return drawn.map { it.copy(quantity = now.optInt(it.id, it.quantity)) } + added", "            return (drawn.map { it.copy(quantity = now.optInt(it.id, it.quantity)) } + added).map(::renewed)")
    .replace("    val isEmpty: Boolean", "    /** Au nom et au prix du moment. */\n    private fun renewed(line: CartLine): CartLine {\n        val (title, price) = Catalog.line(line.title, line.price)\n        return line.copy(title = title, price = price)\n    }\n\n$&");

/** Avec un serveur, un vrai client commence avec un panier vide. */
const emptyCart = (kit: string): string =>
  kit
    .replace(/( +)return .*drawn\.map/, "$1// Avec un serveur, un vrai client commence avec un panier vide.\n$&")
    .replace("now.optInt(it.id, it.quantity)", "now.optInt(it.id, if (Server.isOn) 0 else it.quantity)");

/** La page de paiement ramène dans l'application déjà ouverte. */
const comesBack = (manifest: string): string =>
  manifest
    .replace('            android:exported="true"\n', '$&            android:launchMode="singleTask"\n')
    .replace("            </intent-filter>\n", `$&            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="\${applicationId}" />
            </intent-filter>\n`);

/* ---------- Projet ---------- */

export function composeProject(design: Design, only?: string): GeneratedProject {
  const slug = projectSlug(design);
  const names = new ThemeNames(fullTheme(design.tokens));
  const icons = new Icons();
  const { adds, answers, opened } = formUse(design);
  if (cartIn(design) || adds) icons.of("trash");
  const online = onlineOf(design);
  const { pages, statesOf } = splitScreens(design);
  const classes = new Names((s) => pascal(s).replace(/Screen$/, ""), "Page", ["App"]);
  const routes = new Map(pages.map((s) => [s.id, classes.of(s.id)]));
  const taken = new Set<string>();
  const screens = pages.flatMap((page): CodeFile[] => {
    const name = `${routes.get(page.id)!}Screen`;
    const seen = new Set<string>();
    const states = statesOf(page.id).flatMap((screen) => {
      const kind = screen.state!.kind;
      if (seen.has(kind)) return [];
      seen.add(kind);
      return [{ kind, name: `${name}${STATE_WORD[kind]}`, screen }];
    });
    const write = (cls: string, screen: Screen, own: typeof states): CodeFile => {
      if (only !== undefined && screen.id !== only) return { path: "", content: "" };
      taken.add(cls);
      return new ScreenWriter(design.tokens, names, icons, routes, liveOf(design, screen), page, online?.of(screen.id) ?? null).file(cls, screen, page.theme === undefined ? undefined : page.theme === "dark", own);
    };
    return [write(name, page, states), ...states.map((s) => write(s.name, s.screen, []))];
  });

  const { all, sheets } = articlesIn(design);
  const cart = cartIn(design);
  const [catalog, accounts] = [online?.catalog ?? null, online?.accounts ?? null];
  const orders = !!online && !!cart;
  const server = orders || !!catalog || !!accounts;

  const code = screens.map((f) => f.content).join("\n");
  const has = (word: string) => new RegExp(`\\b${word}\\(`).test(code.replace(/"(?:\\.|[^"\\])*"/g, '""'));
  const optional: Record<string, string> = { AddedLines: "AddedLines", AppButton: "AppButton", AppInput: "AppInput", AppPicture: "AppPicture", AppHeader: "AppHeader", AppTabBar: "AppTabBar", AppTable: "AppTable", AppToggle: "(?:AppToggle|AppHeader)", CartLines: "CartLines", NoOrders: "NoOrders", PhotoDrawing: "AppPicture", ProfilePhoto: "profilePhoto", Search: "search", SearchResults: "SearchResults", Sent: "Sent", Chart: "Chart", CountUp: "CountUp", Drawing: "Drawing", Scene: "Scene" };
  const components = Object.keys(KIT)
    .filter((p) => p.startsWith("components/"))
    .filter((p) => {
      const word = optional[p.slice(11, -3)];
      return p === "components/ServerMessage.kt" ? server : !word || has(word);
    });

  const saves = !!cart || !!catalog || !!accounts || adds || answers || has("Sent") || components.includes("components/AppToggle.kt");
  const data = [saves && "Saved", adds && "Added", answers && "Answers", (cart || sheets.size || answers || accounts) && "Money", cart && !online && "Cart", opened && "AddedArticle", server && "ServerAddress", server && "Server", catalog && "Catalog", accounts && "Account", accounts && "Vault", orders && "Orders"].filter((n): n is string => !!n);

  // Un mot réservé de Java ne peut pas nommer un paquet.
  const last = slug.replace(/-/g, "");
  const pkg = `com.example.${new Names((s) => s.replace(" ", ""), "app", [], WORDS).of(last)}`;
  const mine = (text: string) => text.replaceAll("com.example.app", pkg);
  const src = `app/src/main/kotlin/${pkg.replace(/\./g, "/")}`;
  const file = (path: string, content: string): CodeFile => ({ path, content: mine(content) });
  const list = pages.map((p) => routes.get(p.id)!);
  const routesFile = `package com.example.app.navigation

import androidx.compose.runtime.Composable
${list.map((r) => `import com.example.app.screens.${r}Screen`).sort().join("\n")}

/** Un nom par écran. */
enum class Route { ${list.join(", ")} }

@Composable
fun ScreenOf(route: Route, article: String) {
    when (route) {
${list.map((r, i) => `        Route.${r} -> ${r}Screen(${sheets.has(pages[i].id) ? "article = article" : ""})`).join("\n")}
    }
}
`;
  const reads = [...(catalog ? ["Catalog::refresh"] : []), ...(accounts ? ["Account::refresh"] : []), ...(orders ? ["Orders::checkPayment"] : [])];
  const imports = [
    ...(orders ? ["android.content.ActivityNotFoundException", "android.content.Intent", "android.net.Uri"] : []),
    "android.os.Bundle",
    "androidx.activity.ComponentActivity",
    "androidx.activity.compose.setContent",
    "androidx.activity.enableEdgeToEdge",
    ...(server ? ["com.example.app.components.ServerMessage"] : []),
    ...(accounts ? ["com.example.app.data.Account"] : []),
    ...(catalog ? ["com.example.app.data.Catalog"] : []),
    ...(orders ? ["com.example.app.data.Orders"] : []),
    ...(saves ? ["com.example.app.data.Saved"] : []),
    ...(server ? ["com.example.app.data.Server"] : []),
    ...(accounts ? ["com.example.app.data.Vault"] : []),
    "com.example.app.navigation.AppNavigation",
    "com.example.app.navigation.Route",
    "com.example.app.theme.AppTheme",
  ];
  const main = `package com.example.app

${imports.map((i) => `import ${i}`).join("\n")}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
${saves ? "        Saved.restore(this)\n" : ""}${accounts ? "        Vault.open(this)\n        Account.restore()\n" : ""}${orders ? '        Orders.back = "$packageName://paid"\n        Orders.openPage = ::openPage\n' : ""}${server ? `        Server.refreshers = listOf(${reads.join(", ")})\n` : ""}        enableEdgeToEdge()
        setContent {
            AppTheme {
                AppNavigation(start = Route.${list[0]})
${server ? "                ServerMessage()\n" : ""}            }
        }
    }
${
  server
    ? `
    /** À l'ouverture et à chaque retour dans l'application. */
    override fun onResume() {
        super.onResume()
        Server.refresh()
    }
`
    : ""
}${
  orders
    ? `
    /** La page de paiement s'ouvre par-dessus l'application (onglet de Chrome), ou dans le navigateur. */
    private fun openPage(page: String): Boolean {
        val session = Bundle().apply { putBinder("android.support.customtabs.extra.SESSION", null) }
        return try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(page)).putExtras(session))
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }
`
    : ""
}}
`;
  const gradle = has("AppPicture") || has("profilePhoto") ? KIT["app/build.gradle.kts"] : KIT["app/build.gradle.kts"].replace(/^.*io\.coil-kt.*\n/gm, "");
  const run = ["gradle wrapper", "./gradlew installDebug"];
  return {
    target: "jetpack-compose",
    slug,
    run,
    files: [
      ...screens.map((f) => ({ ...f, path: `${src}/${f.path}`, content: mine(f.content) })),
      file(`${src}/theme/Theme.kt`, themeFile(design.tokens, names)),
      ...components.map((p) => file(`${src}/${p}`, KIT[p])),
      ...(components.includes("components/AppPicture.kt") ? [file(`${src}/data/Photos.kt`, kotlinPhotos(design))] : []),
      ...data.map((n) => file(`${src}/data/${n}.kt`, KIT[`data/${n}.kt`])),
      ...(cart ? [...(online ? [file(`${src}/data/Cart.kt`, emptyCart(catalog ? onlineCart(KIT["data/Cart.kt"]) : KIT["data/Cart.kt"]))] : []), file(`${src}/data/CartItems.kt`, cartFile(cart.lines, online ? cart.fees : undefined))] : []),
      ...(sheets.size ? [file(`${src}/data/ArticleSheet.kt`, (opened ? withLines : String)(!catalog ? KIT["data/ArticleSheet.kt"] : accounts ? withOrders(KIT["data/ArticleSheet.online.kt"]) : KIT["data/ArticleSheet.online.kt"])), file(`${src}/data/Articles.kt`, articlesFile([...all.values()], catalog))] : []),
      file(`${src}/components/AppIcons.kt`, icons.file()),
      file(`${src}/navigation/Navigation.kt`, KIT["navigation/Navigation.kt"]),
      file(`${src}/navigation/Routes.kt`, routesFile),
      file(`${src}/MainActivity.kt`, main),
      file("app/src/main/AndroidManifest.xml", orders ? comesBack(KIT["app/AndroidManifest.xml"]) : KIT["app/AndroidManifest.xml"]),
      // Un serveur essayé sur l'ordinateur répond en http, ce qu'Android refuse sinon.
      ...(server ? [file("app/src/debug/AndroidManifest.xml", KIT["app/debug.AndroidManifest.xml"])] : []),
      file("app/src/main/res/values/strings.xml", `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">${appTitle(design.project)}</string>\n</resources>\n`),
      ...photoFiles(design, "app/src/main/assets/photos"),
      file("app/build.gradle.kts", gradle),
      file("build.gradle.kts", KIT["build.gradle.kts"]),
      file("settings.gradle.kts", KIT["settings.gradle.kts"].replace("wordmobile-app", slug)),
      file("gradle.properties", KIT["gradle.properties"]),
      file("gradle/wrapper/gradle-wrapper.properties", KIT["gradle/gradle-wrapper.properties"]),
      file(".gitignore", KIT["gitignore"]),
      file("README.md", readme(design, run, src, server, googleFont(design.tokens.font.family)?.family ?? design.tokens.font.family)),
    ],
  };
}

function readme(design: Design, run: string[], src: string, server: boolean, family: string): string {
  return `# ${comment(design.project)}

Application Android en Kotlin et Jetpack Compose, écrite par WordMobile à partir
du design.

## La lancer

Ouvrez ce dossier dans Android Studio, attendez la fin de la préparation, puis
appuyez sur ▶. Chaque écran a aussi son aperçu (\`@Preview\`).

Sans Android Studio, avec Gradle 9.6 ou plus et un téléphone branché :

\`\`\`sh
${run.join("\n")}
\`\`\`
${server ? `
Pour travailler avec la base de données, écrivez l'adresse du serveur dans
\`data/ServerAddress.kt\`. Tant qu'elle est vide, l'application marche seule, avec
ce qui est dessiné. Le serveur et sa mise en ligne sont expliqués dans
\`server/README.md\`.
` : ""}
## Où est quoi

Dans \`${src}\` :

- \`screens\` : un fichier par écran du design. Le \`testTag\` d'un élément est son
  identifiant dans WordMobile.
- \`theme/Theme.kt\` : couleurs, espaces, arrondis, polices, rythmes.
- \`components\` : bouton, champ, barre d'onglets, graphique...
- \`data\` : ce qui reste sur le téléphone (favoris, messages, panier,
  formulaires), et les articles du design, ${server ? "remplacés par ceux de la base.\n  Les demandes au serveur sont dans `Server.kt`, les clients dans `Account.kt`,\n  les commandes et le paiement dans `Orders.kt`" : "à remplacer par les vôtres"}.
- \`navigation\` : la liste des écrans et le passage de l'un à l'autre.

Un écran qui a des états les montre avec \`status\`, par exemple
\`AccueilScreen(ScreenStatus.Loading)\` pendant que les données arrivent.

## La police

Le design utilise « ${comment(family)} ». L'application prend celle du téléphone
tant que ses fichiers ne sont pas dans \`app/src/main/res/font\` et cités dans
\`theme/Theme.kt\`.
`;
}
