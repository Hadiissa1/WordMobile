/**
 * Design → projet Xcode en Swift et SwiftUI. Voir docs/41-code-en-direct.md.
 *
 * Chaque élément devient une vue et ses modificateurs, dans l'ordre où SwiftUI
 * les lit : espace intérieur, taille, fond, bordure, toucher, animation, marge.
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
import { block, printer, SWIFT, type Arg, type Block, type Doc } from "./blocks";
import {
  appTitle, camel, comment, fromLines, fullTheme, googleFont, indent, formUse, liveOf, Names, pascal, photoFiles, projectSlug, remarks, setsTop, sides, splitScreens, STATE_WORD, swiftString as str, imageSrc,
  type CodeFile, type FullTheme, type GeneratedProject, type Line, type Live,
} from "./common";
import type { Catalog, More } from "./catalog";
import { accountFields, laterOf, onlineOf, saidBy, type Online } from "./online";
import { inside, place, reach, ROOT, scrolls, touchable, type Ctx, type Place } from "./flex";
import { swiftuiKit as KIT } from "./kits";
import { swiftPhotos } from "./photos";
import { diagramMarks, marks, type Mark } from "./shapes";

const print = printer(SWIFT);
const WORDS = new Set("func let self Self init deinit nil guard where repeat inout struct protocol subscript fileprivate internal open rethrows throws fallthrough defer some none associatedtype precedencegroup typealias Any Type".split(" "));
const num = (n: number): string => String(Math.round(n * 100) / 100);

/** Couleur hex du design (#RVB ou #RRVVBBAA) → `Color(rgba: 0xRRVVBBAA)`. */
function hexColor(hex: string): string {
  const h = hex.slice(1);
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  return `Color(rgba: 0x${full.slice(0, 6).toUpperCase()}${(full.slice(6) || "FF").toUpperCase()})`;
}

/** Noms des SF Symbols ; l'intégration continue vérifie qu'ils existent tous. */
export const SYMBOLS: Record<string, string> = {
  home: "house", search: "magnifyingglass", user: "person", profile: "person", account: "person", cart: "cart", "shopping-cart": "cart", bag: "bag", heart: "heart", favorite: "heart", bell: "bell", notifications: "bell", settings: "gearshape", gear: "gearshape",
  menu: "line.3.horizontal", back: "chevron.left", "chevron-left": "chevron.left", "arrow-left": "arrow.left", "arrow-right": "arrow.right", "arrow-up": "arrow.up", "arrow-down": "arrow.down", "chevron-right": "chevron.right", "chevron-down": "chevron.down", "chevron-up": "chevron.up",
  plus: "plus", add: "plus", minus: "minus", close: "xmark", x: "xmark", check: "checkmark", star: "star", inbox: "tray", filter: "line.3.horizontal.decrease", share: "square.and.arrow.up", more: "ellipsis", image: "photo", mail: "envelope", email: "envelope", lock: "lock",
  calendar: "calendar", clock: "clock", pin: "mappin.and.ellipse", "map-pin": "mappin.and.ellipse", map: "map", phone: "phone", chat: "bubble.left", message: "bubble.left", send: "paperplane", play: "play.fill", pause: "pause.fill", "skip-forward": "forward.end.fill", "skip-back": "backward.end.fill", music: "music.note",
  card: "creditcard", "credit-card": "creditcard", chart: "chart.bar", book: "book", users: "person.2", truck: "truck.box", food: "fork.knife", utensils: "fork.knife", restaurant: "fork.knife", pizza: "fork.knife", soup: "fork.knife", "check-circle": "checkmark.circle", sparkle: "sparkles", refresh: "arrow.clockwise", grid: "square.grid.2x2", list: "list.bullet", edit: "pencil", trash: "trash", camera: "camera", video: "video", mic: "mic",
  download: "arrow.down.to.line", upload: "arrow.up.to.line", link: "link", eye: "eye", "eye-off": "eye.slash", info: "info.circle", help: "questionmark.circle", alert: "exclamationmark.triangle", warning: "exclamationmark.triangle", sun: "sun.max", moon: "moon", wifi: "wifi", "wifi-off": "wifi.slash", gift: "gift", tag: "tag", wallet: "wallet.pass",
  file: "doc.text", folder: "folder", logout: "rectangle.portrait.and.arrow.right", "log-out": "rectangle.portrait.and.arrow.right", bookmark: "bookmark", globe: "globe", key: "key", shield: "shield", activity: "waveform.path.ecg", zap: "bolt", tool: "wrench", briefcase: "briefcase", coffee: "cup.and.saucer", plane: "airplane", car: "car", bed: "bed.double",
  store: "storefront", percent: "percent", dollar: "dollarsign", smile: "face.smiling",
};
const icon = (name: string) => str(Object.hasOwn(SYMBOLS, name) ? SYMBOLS[name] : "circle");

/** Identifiants Swift des tokens, les mêmes dans le thème et dans les écrans. */
class ThemeNames {
  readonly color = new Names(camel, "color", ["light", "dark", "of"], WORDS);
  readonly radius = new Names(camel, "radius", [], WORDS);
  readonly font = new Names(camel, "text", ["button", "family", "installed"], WORDS);
  readonly motion = new Names(camel, "motion", [], WORDS);
  constructor(t: FullTheme) {
    t.light.forEach(([k]) => this.color.of(k));
    t.radius.forEach(([k]) => this.radius.of(k));
    t.fonts.forEach(([k]) => this.font.of(k));
    t.motion.forEach(([k]) => this.motion.of(k));
  }
}

/* ---------- Écrans ---------- */

const X = { start: "leading", stretch: "leading", center: "center", end: "trailing" } as const;
const Y = { start: "top", stretch: "top", center: "center", end: "bottom" } as const;
/** `Alignment` à partir d'un côté horizontal et d'un côté vertical. */
function corner(x: string, y: string): string {
  if (x === "center") return y === "center" ? ".center" : `.${y}`;
  return y === "center" ? `.${x}` : `.${y}${x === "leading" ? "Leading" : "Trailing"}`;
}

/** Noms déjà pris dans un écran, ou qu'une variable cacherait. */
const TAKEN = "c nav status body content query found draft messages send search matches sheet article cart saved answers account catalog orders server item row added email password again name lastname".split(" ");

class ScreenWriter {
  constructor(
    private tokens: Tokens,
    private names: ThemeNames,
    /** Écran → son cas dans `Route`. */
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
        return `cart.line(${str(said.line)}, ${str(text)})`;
      case "paid":
      case "total":
      case "fee":
        return `cart.${said.by}(${str(text)})`;
      case "account":
        return `account.${said.word}(${str(text)})`;
      case "placed":
        return `orders.placed(${str(text)})`;
      case "catalog":
        return `catalog.${said.part}(${str(said.id)}, ${str(text)})`;
      case "sheet":
        return `sheet.show(${str(text)})`;
    }
    return (this.live.forms.quotes.get(id) ?? []).reduce((said, q) => `answers.say(${said}, ${str(q.name)}, ${str(q.drawn)})`, str(text));
  }
  /** Nom d'un favori ; dans une fiche, chaque article a le sien. */
  private kept(id: string): string {
    const name = str(savedName(this.page, id));
    if (this.item) return `${name.slice(0, -1)}/\\(item.id)"`;
    return this.live.sheet ? `sheet.saved(${name})` : name;
  }
  /** Dans une carte répétée, le nom d'un élément porte celui de l'article. */
  private tag(id: string): string {
    return this.item ? `${str(id).slice(0, -1)}/\\(${this.grid && !this.inRow ? "row" : "item"}.id)"` : str(id);
  }
  /** La carte d'un article de la base : le même dessin que celle du design, une fois par article de `list`. */
  private each(card: Element, ctx: Ctx, more: More, list: string): Block {
    [this.item, this.grid] = [more.article, more.row];
    const { id: _, ...doc } = this.element(card, { ...ctx, start: 0 });
    [this.item, this.grid] = [null, undefined];
    return { ...doc, notes: [], loop: more.row ? `ForEach(rowsOf(${list}, ${more.row.size})) { row in` : `ForEach(${list}) { item in` };
  }
  /** Connecter, inscrire, déconnecter ou effacer le compte, puis le lien. */
  private enter(id: string, action: Action | undefined): string | undefined {
    if (!this.online?.account) return undefined;
    const { form, forgot, exits, removes } = this.online.account;
    const go = this.go(action);
    const next = go ? `{ ${go} }` : "{}";
    if (form?.submit === id) {
      const names = [...accountFields(this.online.account).values()];
      const args = names.filter((n) => n !== "lastName").map((n) => `${n}: ${n === "name" && names.includes("lastName") ? '"\\(name) \\(lastName)"' : n}`);
      return `account.${form.signUp ? "signUp" : "signIn"}(${args.join(", ")}) ${next}`;
    }
    if (forgot?.submit === id) return `account.forgotPassword(email: email) ${next}`;
    const run = exits.has(id) ? "signOut" : removes.has(id) ? "remove" : undefined;
    return run && `account.${run} ${next}`;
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
    return `[${from.choice.labels.map(str).join(", ")}][${this.picks.of(from.choice.id)}]`;
  }
  /** Ce que le client dit de sa commande : son nom, son adresse… */
  private details(id: string): string {
    const said = this.live.forms.details.get(id) ?? [];
    return said.length ? `details: [${said.map(({ label, from }) => `${str(label)}: ${"kept" in from ? `answers.read(${str(from.kept)})` : this.answer(from)}`).join(", ")}]` : "";
  }
  /** Ce qu'un bouton valide avant de suivre son lien. */
  private submit(id: string): string[] {
    const { keeps, adds } = this.live.forms;
    const kept = keeps.get(id);
    const line = adds.get(id);
    return [
      ...(kept ? [`answers.keep([${kept.map((a) => `${str(a.name)}: ${this.answer(a.source)}`).join(", ")}])`] : []),
      ...(line ? [`Added(${str(this.page.id)}).add(${line.map((s) => this.answer(s)).join(", ")})`] : []),
    ];
  }
  /** Ce qu'un élément fait au panier, puis son lien. */
  private run(id: string, action: Action | undefined): string | undefined {
    const { adds, edits, pays } = this.live.cart ?? {};
    const edit = edits?.get(id);
    const enters = this.enter(id, action);
    if (enters) return enters;
    if (edit) return `cart.change(${str(edit.line)}, by: ${edit.by})`;
    const pick = this.choice(id);
    if (pick) return `${pick.name} = ${pick.i}`;
    const opens = this.live.opens.get(id);
    const go = this.go(action, this.live.sheet?.carries.has(id) ? "sheet.id" : opens === undefined ? undefined : this.item ? "item.id" : str(opens));
    const article = adds?.get(id);
    if (go && pays?.has(id) && this.online) {
      const found = laterOf(this.live);
      const later = found ? `later: ${found.at.map((i) => `${this.choice(found.choice.buttons[0])!.name} == ${i}`).join(" || ")}` : "";
      const args = [later, this.details(id)].filter(Boolean).join(", ");
      return [...this.submit(id), `orders.send${args && `(${args})`} { ${go}; cart.clear() }`].join("; ");
    }
    const steps = [...this.submit(id), ...(go ? [go] : []), ...(go && pays?.has(id) ? ["cart.clear()"] : [])];
    if (!article) return steps.length ? steps.join("; ") : undefined;
    const picked = this.live.cart!.options.map((c) => `[${c.labels.map(str).join(", ")}][${this.choice(c.buttons[0])!.name}]`);
    const option = picked.length ? `, ${picked.length > 1 ? picked.join(' + ", " + ') : picked[0]}` : "";
    const add = this.item && article.title === this.item.title ? `cart.add(item.title, item.price${option})` : article.title === this.live.sheet?.drawn.title ? `cart.add(sheet.open.title, sheet.open.price${option})` : `cart.add(${str(article.title)}, ${str(article.price)}${option})`;
    return go ? `${add}; ${go}` : add;
  }
  private results(): Block {
    const { finder, others, owner } = this.live;
    const say = (o: (typeof others)[number], part: "title" | "text") => (o.article !== undefined && this.online?.sold.has(o.article) ? `catalog.${part}(${str(o.article)}, ${str(o[part])})` : str(o[part]));
    const list = others.map((o): Doc => block("OtherPage", [["title", say(o, "title")], ["page", str(o.screenName)], ["text", say(o, "text")], ["action", `{ ${this.go({ navigate: o.to ?? o.screenId }, o.article === undefined ? undefined : str(o.article)) ?? this.go({ navigate: o.screenId }) ?? ""} }`]]));
    return block("SearchResults", [["none", `found.none${this.online?.catalog?.more ? " && added.isEmpty" : ""}${this.live.forms.receivers.map((r) => ` && ${this.lines(r.form)}.lines.isEmpty`).join("")}`], finder!.inputs.length > 0 && ["query", "query"], list.length > 0 && ["others", { items: list }]], { id: owner });
  }
  /** Ce que l'écran retient, ce qu'il fait, et ce qu'il cherche à chaque dessin. */
  private state(): { fields: Line[]; methods: Line[]; before: Line[] } {
    const { finder, choices, composer, owner } = this.live;
    const [fields, methods, before]: Line[][] = [[], [], []];
    if (this.live.sheet) {
      const sheet = `ArticleSheet(drawn: ${str(this.live.sheet.drawn.id)}, article: article)`;
      // Ses messages sont lus hors de `body` : la fiche doit s'y trouver aussi.
      if (composer) fields.push({ text: `private var sheet: ArticleSheet { ${sheet} }` });
      else before.push({ text: `let sheet = ${sheet}` });
    }
    const signs = accountFields(this.online?.account);
    for (const [id, name] of signs) fields.push({ text: `@State private var ${name} = ""`, id });
    if (finder?.inputs.length) fields.push({ text: '@State private var query = ""', id: finder.inputs[0] });
    for (const c of choices) fields.push({ text: `@State private var ${this.picks.of(c.id)} = ${c.initial}`, id: c.id });
    if (finder) {
      const asked: Doc[] = finder.inputs.length ? ["query"] : [];
      for (const c of choices) {
        if (!c.words) continue;
        const name = this.picks.of(c.id);
        asked.push(`${c.initial < 0 ? `${name} < 0 ? "" : ` : ""}[${c.words.map(str).join(", ")}][${name}]`);
      }
      before.push({ text: "// Où chercher : les textes de chaque élément.", id: owner });
      before.push(...print({ items: asked }, owner, SWIFT.width - 12, "let found = search(", ", in: ["));
      const said = (i: (typeof finder.items)[number]) => {
        const sold = this.online?.catalog?.cards.get(i.id);
        return sold === undefined ? str(i.text) : `catalog.text(${str(sold)}, ${str(i.text)})`;
      };
      finder.items.forEach((i, n) => before.push({ text: `    ${str(i.id)}: ${said(i)}${n < finder.items.length - 1 ? "," : ""}`, id: i.id }));
      if (!finder.items.length) before.push({ text: "    :", id: owner });
      before.push({ text: "])", id: owner });
    }
    if (this.online?.catalog?.more) before.push({ text: "// Les articles mis dans la base après le dessin." }, { text: `let added = catalog.added(${finder ? "found.fits" : ""})` });
    const { inputs, receivers } = this.live.forms;
    for (const id of inputs) if (!signs.has(id)) fields.push({ text: `@State private var ${this.picks.of(id)} = ""`, id });
    for (const r of receivers) before.push({ text: `let ${this.lines(r.form)} = Added(${str(r.form)}${finder ? ", shows: found.fits" : ""})`, id: r.into });
    if (composer) {
      const mine = (list: Line[], ...texts: string[]) => list.push(...texts.map((text): Line => ({ text, id: composer.input })));
      const name = this.kept(composer.into);
      mine(fields, '@State private var draft = ""', `private var messages: [String] { saved.texts(${name}) }`);
      mine(methods, "private func send() {", "    let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)", "    guard !text.isEmpty else { return }", `    saved.add(text, to: ${name})`, '    draft = ""', "}");
    }
    return { fields, methods, before };
  }

  private color(ref: string | undefined): string | undefined {
    if (ref === undefined || resolveColor(this.tokens, ref, "light") === undefined) return undefined;
    return ref.startsWith("#") ? hexColor(ref) : `c.${this.names.color.of(ref.slice(6))}`;
  }
  private size(ref: string | number | undefined): string | undefined {
    if (resolveSize(this.tokens, ref) === undefined) return undefined;
    if (typeof ref === "number") return String(ref);
    const name = ref!.slice(ref!.indexOf(".") + 1);
    return ref!.startsWith("space.") ? `AppSpace.s${name}` : `AppRadius.${this.names.radius.of(name)}`;
  }
  private font(ref: string | undefined): string {
    return `AppText.${ref && resolveFont(this.tokens, ref) ? this.names.font.of(ref.slice(5)) : "body"}`;
  }
  private timing(ref: string | undefined): string | undefined {
    return resolveMotion(this.tokens, ref) ? `AppMotion.${this.names.motion.of(ref!.slice(7))}` : undefined;
  }
  private insets(s: Parameters<typeof sides>[0]): Doc | undefined {
    const v = sides(s);
    if (!v) return undefined;
    const seen = (x: Parameters<typeof resolveSize>[1]) => (resolveSize(this.tokens, x) ? this.size(x) : undefined);
    if ("all" in v) {
      const all = seen(v.all);
      return all && block("EdgeInsets", [["all", all]]);
    }
    const [l, t, r, b] = [v.left, v.top, v.right, v.bottom].map(seen);
    if (!l && !t && !r && !b) return undefined;
    if (l === r && t === b) return block("EdgeInsets", [l ? ["x", l] : null, t ? ["y", t] : null]);
    return block("EdgeInsets", [["top", t ?? "0"], ["leading", l ?? "0"], ["bottom", b ?? "0"], ["trailing", r ?? "0"]]);
  }
  private padding(s: Parameters<typeof sides>[0]): Doc[] {
    const v = this.insets(s);
    if (!v) return [];
    const only = typeof v === "object" && "args" in v && v.args!.length === 1 ? v.args![0] : undefined;
    if (only) return [block(".padding", [only[0] === "all" ? null : [null, only[0] === "x" ? ".horizontal" : ".vertical"], [null, only[1]]])];
    return [block(".padding", [[null, v]])];
  }
  private border(el: Element): { width: number; color: string } | undefined {
    const s = el.style;
    return s?.borderWidth ? { width: s.borderWidth, color: this.color(s.borderColor) ?? "c.border" } : undefined;
  }
  private shadow(el: Element): string | undefined {
    const s = el.style?.shadow;
    return s && s !== "none" ? `.${s}` : undefined;
  }
  private fixed(v: string | number | undefined): string | undefined {
    return v === "fill" || v === "hug" ? undefined : this.size(v);
  }

  private go(a: Action | undefined, article?: string): string | undefined {
    if (!a) return undefined;
    if (a.back) return "nav.back()";
    const to = a.navigate === undefined ? undefined : this.routes.get(a.navigate);
    return to && `nav.open(.${to}${a.transition && a.transition !== "push" ? `, .${a.transition}` : ""}${article === undefined ? "" : `, article: ${article}`})`;
  }

  /** Taille d'une boîte. `more` : hauteur par défaut d'un graphique ou d'une scène. */
  private frame(el: Element, at: Place, align: string, more?: string): Doc[] {
    const s = el.style ?? {};
    const width = at.capped ? "240" : this.fixed(s.width);
    const height = this.fixed(s.height) ?? (at.tall || at.high ? undefined : more);
    const where: Arg | null = align === ".center" ? null : ["alignment", align];
    return [
      ...(at.wide || at.high ? [block(".frame", [at.wide && ["maxWidth", ".infinity"], at.high && ["maxHeight", ".infinity"], where])] : []),
      ...(width || height ? [block(".frame", [width ? ["width", width] : null, height ? ["height", height] : null, where])] : []),
    ];
  }
  /** Fond, bordure et ombre d'une boîte simple. */
  private look(el: Element, bg?: string): Doc[] {
    const color = this.color(el.style?.bg) ?? bg;
    const radius = resolveSize(this.tokens, el.style?.radius) ? this.size(el.style!.radius) : undefined;
    const [border, shadow] = [this.border(el), this.shadow(el)];
    return [
      ...(color ? [`.background(${color}${radius ? `, in: RoundedRectangle(cornerRadius: ${radius})` : ""})`] : []),
      ...(border ? [`.appBorder(${border.color}${border.width === 1 ? "" : `, width: ${border.width}`}${radius ? `, radius: ${radius}` : ""})`] : []),
      ...(shadow ? [`.appShadow(${shadow})`] : []),
    ];
  }
  /** `BoxStyle(...)` d'un composant. `fills` : il ne prend pas toute la largeur de lui-même. */
  private boxArg(el: Element, at: Place, fills = false): Arg | null {
    const border = this.border(el);
    const args = (
      [
        ["color", this.color(el.style?.bg)],
        ["radius", this.size(el.style?.radius)],
        ["border", border && block("AppBorder", [["color", border.color], border.width !== 1 && ["width", String(border.width)]])],
        ["shadow", this.shadow(el)],
        ["padding", this.insets(el.style?.padding)],
        ["width", at.capped ? "240" : this.fixed(el.style?.width)],
        ["height", this.fixed(el.style?.height)],
        ["fillWidth", fills && at.wide ? "true" : undefined],
        ["fillHeight", fills && at.high ? "true" : undefined],
      ] as [string | null, Doc | undefined][]
    ).filter((a): a is Arg => a[1] !== undefined);
    return args.length ? ["box", block("BoxStyle", args)] : null;
  }
  /** Ce qui entoure un élément une fois dessiné : animation, marge, trait de séparation. */
  private around(el: Element, ctx: Ctx): Doc[] {
    const s = el.style ?? {};
    const m = el.motion;
    const press = m && "press" in m && m.press;
    const loop = m && "loop" in m && m.loop ? this.timing(m.loop.timing) : undefined;
    const enter = m?.enter && m.enter.effect !== "countUp" ? this.timing(m.enter.timing) : undefined;
    const delay = ctx.start + (m?.enter?.delay ?? 0);
    return [
      ...(s.opacity !== undefined && s.opacity < 1 ? [`.opacity(${num(s.opacity)})`] : []),
      ...(loop ? [`.${loopOf(el)?.effect === "float" ? "floating" : "pulse"}(${loop})`] : []),
      ...(enter ? [`.enter(.${m!.enter!.effect}, ${enter}${delay ? `, delay: ${delay}` : ""})`] : []),
      ...this.padding(s.margin),
      ...(ctx.separator && !setsTop(s.padding) ? [`.padding(.top, ${ctx.separator})`] : []),
      ...(ctx.separator && s.borderWidth === undefined ? [".overlay(alignment: .top) { Line(color: c.border) }"] : []),
      // Sans cela, l'identifiant d'un conteneur remplacerait ceux de ses enfants.
      ...(isContainer(el) && !el.action && !press && !this.choice(el.id) ? [".accessibilityElement(children: .contain)"] : []),
      `.accessibilityIdentifier(${this.tag(el.id)})`,
    ];
  }

  /** Un élément, prêt à être l'enfant de son parent. */
  element(el: Element, ctx: Ctx): Block {
    const at = place(el, ctx, this.tokens);
    const own = isContainer(el) ? this.container(el, ctx, at) : this.leaf(el, ctx, at);
    const names = this.live.hides.get(el.id);
    const has = this.live.cart?.lines.has(el.id) ? `cart.has(${str(el.id)})` : undefined;
    const around = [...(own.chain ?? []), ...this.around(el, ctx)];
    if (this.item) return { ...own, chain: around, id: el.id };
    const sold = this.online?.catalog?.cards.get(el.id);
    const there = sold === undefined ? undefined : `catalog.has(${str(sold)})`;
    const first = [there, has].filter(Boolean).join(" && ");
    const when = names ? block(`${first && `${first} && `}found.shows`, names.map((n) => [null, str(n)]), { chain: this.live.keepsList(el.id).map((form) => ` || !${this.lines(form)}.lines.isEmpty`) }) : [first, this.chosen(el.id)].filter(Boolean).join(" && ");
    return { ...own, chain: around, id: el.id, notes: remarks(el), ...(when ? { when } : {}) };
  }

  private leaf(el: Exclude<Element, Container>, ctx: Ctx, at: Place): Block {
    const ink = this.color(el.style?.color);
    const inkArg: Arg | null = ink ? ["ink", ink] : null;
    const press = el.motion && "press" in el.motion && el.motion.press ? this.timing(el.motion.press.timing) : undefined;
    const go = this.run(el.id, "action" in el ? el.action : undefined);
    const touch: (Arg | null)[] = [press ? ["press", press] : null, go ? ["action", `{ ${go} }`] : null];
    const boxed = (more?: string, align = ".center"): Doc[] => [...this.padding(el.style?.padding), ...this.frame(el, at, align, more), ...this.look(el)];
    switch (el.type) {
      case "text": {
        const align = corner("leading", ctx.dir === "row" ? "center" : "top");
        if (el.content === "") return block("Color.clear", [], { bare: true, chain: boxed() });
        const font = this.font(el.variant);
        const enter = el.motion?.enter;
        const timing = enter?.effect === "countUp" ? this.timing(enter.timing) : undefined;
        const delay = ctx.start + (enter?.delay ?? 0);
        const view = timing ? block("CountUp", [["text", this.words(el.id, el.content)], ["timing", timing], delay ? ["delay", String(delay)] : null]) : block("Text", [["verbatim", this.words(el.id, el.content)]]);
        return { ...view, chain: [`.appText(${font})`, ...(ink ? [`.foregroundStyle(${ink})`] : []), ...boxed(undefined, align)] };
      }
      case "button": {
        const pick = this.choice(el.id);
        const variant: Arg | null = pick ? ["variant", `${pick.name} == ${pick.i} ? .primary : .${pick.c.off}`] : el.variant && el.variant !== "primary" ? ["variant", `.${el.variant}`] : null;
        if (pick) touch[1] = ["action", `{ ${pick.name} = ${pick.c.initial < 0 ? `${pick.name} == ${pick.i} ? -1 : ` : ""}${pick.i} }`];
        else if (this.live.composer?.send === el.id) touch[1] = ["action", "send"];
        return block("AppButton", [["label", this.words(el.id, el.label)], variant, !!el.icon && ["icon", icon(el.icon)], inkArg, this.boxArg(el, at, true), ...touch]);
      }
      case "input": {
        const typed: Arg[] = this.live.finder?.inputs.includes(el.id) ? [["text", "$query"]] : this.live.composer?.input === el.id ? [["text", "$draft"], ["onSubmit", "send"]] : this.live.forms.inputs.has(el.id) || accountFields(this.online?.account).has(el.id) ? [["text", `$${this.entry(el.id)}`]] : [];
        return block("AppInput", [el.kind && el.kind !== "text" && ["kind", `.${el.kind}`], !!el.label && ["label", str(el.label)], !!el.placeholder && ["placeholder", str(el.placeholder)], ...typed, this.boxArg(el, at)]);
      }
      case "image": {
        const src = imageSrc(el.src);
        const follows = !this.item && !!this.live.sheet?.follows.has(el.id);
        const said = this.item ? undefined : this.online?.catalog?.parts.get(el.id);
        return block("AppPicture", [["alt", this.item ? "item.title" : said ? `catalog.alt(${str(said.id)}, ${str(el.alt)})` : follows ? `sheet.alt(${str(el.alt)})` : str(el.alt)], this.item ? ["src", "item.src"] : said ? ["src", `catalog.src(${str(said.id)}${src ? `, ${str(src)}` : ""})`] : follows ? ["src", `sheet.src(${src ? str(src) : ""})`] : !!src && ["src", str(src)], el.fit === "contain" && ["fit", ".fit"], inkArg, this.boxArg(el, at, true), ...touch]);
      }
      case "icon": {
        const size = this.size(el.size);
        const color = ink ?? (ctx.ink === "c.text" ? undefined : ctx.ink);
        const toggle = this.live.toggles.get(el.id);
        if (toggle) return block("AppToggle", [["kind", `.${toggle}`], ["label", str(el.role ?? el.name)], size ? ["size", size] : null, color ? ["color", color] : null, press ? ["press", press] : null, (toggle === "heart" || toggle === "bookmark") && ["name", this.kept(el.id)]], { chain: boxed() });
        const send = this.live.composer?.send === el.id;
        return block("AppIcon", [[null, icon(el.name)], size ? ["size", size] : null, color ? ["color", color] : null], { chain: [...boxed(), ...(send || go || press ? [this.tap(press, send ? "send()" : go, send ? "Envoyer" : this.live.cart?.edits.get(el.id)?.by === 0 ? "Retirer" : (el.role ?? el.name))] : [])] });
      }
      case "header": {
        const actions = (el.actions ?? []).map((a, i): Doc => {
          const toggle = headerToggle(el, i);
          if (toggle) return block("HeaderAction", [["icon", icon(iconOf(a))], ["label", str(iconOf(a))], ["toggle", `.${toggle}`], ["saved", this.kept(`${el.id}-${i}`)]]);
          const name = typeof a === "string" ? a : a.icon;
          const run = typeof a === "string" ? undefined : this.go(a.action);
          return block("HeaderAction", [["icon", icon(name)], ["label", str(name)], run ? ["action", `{ ${run} }`] : null]);
        });
        return block("AppHeader", [["title", this.words(el.id, el.title)], !!el.back && ["onBack", "{ nav.back() }"], actions.length > 0 && ["actions", { items: actions }], inkArg ?? (ctx.ink === "c.text" ? null : ["ink", ctx.ink]), this.boxArg(el, at)]);
      }
      case "tabbar": {
        const tabs = el.tabs.map((t): Doc => {
          const to = t.action && this.routes.get(t.action.navigate);
          return block("AppTab", [["icon", icon(t.icon)], ["label", str(t.label)], to ? ["action", `{ nav.openTab(.${to}) }`] : null]);
        });
        return block("AppTabBar", [["tabs", { items: tabs }], el.active ? ["active", String(el.active)] : null, this.boxArg(el, at)]);
      }
      case "chart":
        return block("Chart", [["kind", `.${el.kind}`], ["data", { items: el.data.map((d) => block("ChartPoint", [[null, str(d.label)], [null, String(d.value)], this.color(d.color) ? [null, this.color(d.color)!] : null])) }], ["alt", str(el.alt)], ink ? ["color", ink] : null], { chain: boxed("190") });
      case "table":
        return block("AppTable", [["columns", { items: el.columns.map(str) }], ["rows", { items: el.rows.map((r) => ({ items: r.map(str) })) }], inkArg], { chain: boxed() });
      case "scene": {
        const vec = (v: readonly number[]) => `[${v.join(", ")}]`;
        const objects = el.objects.map((o) => block("SceneObject", [["shape", `.${o.shape}`], ["size", vec(o.size)], ["color", this.color(o.color) ?? "c.primary"], o.position ? ["position", vec(o.position)] : null, o.rotation ? ["rotation", vec(o.rotation)] : null]));
        return block("Scene3D", [["objects", { items: objects }], ["alt", str(el.alt)], el.camera ? ["yaw", num(el.camera.yaw)] : null, el.camera ? ["pitch", num(el.camera.pitch)] : null, el.spin ? ["spin", "true"] : null], { chain: boxed("220") });
      }
      case "drawing":
        return { ...this.drawing(el.alt, el.view, marks(el.shapes)), chain: boxed() };
      case "diagram": {
        const plan = layoutDiagram(el);
        const free = !at.tall && !at.high && this.fixed(el.style?.height) === undefined;
        return { ...this.drawing(el.alt, plan, diagramMarks(el, plan), free ? num(plan.width * 1.15) : undefined), chain: boxed() };
      }
    }
  }

  private tap(press: string | undefined, go: string | undefined, label?: string): Doc {
    const args = [press && `press: ${press}`, label && `label: ${str(label)}`].filter(Boolean).join(", ");
    return `.tap${args || !go ? `(${args})` : ""}${go ? ` { ${go} }` : ""}`;
  }
  private drawing(alt: string, view: { width: number; height: number }, list: Mark[], maxWidth?: string): Block {
    const shapes = list.map((m) => {
      const [fill, stroke] = [this.color(m.fill), this.color(m.stroke)];
      const paint: (Arg | null)[] = [fill ? ["fill", fill] : null, stroke ? ["stroke", stroke] : null, stroke && m.strokeWidth !== undefined && m.strokeWidth !== 2 ? ["strokeWidth", num(m.strokeWidth)] : null, m.opacity !== undefined && m.opacity < 1 ? ["opacity", num(m.opacity)] : null];
      if ("path" in m) return block(".line", [[null, str(m.path)], ...paint]);
      return block(".label", [[null, str(m.text)], ["x", num(m.x)], ["y", num(m.y)], ["size", num(m.size)], m.anchor && m.anchor !== "start" ? ["anchor", m.anchor === "middle" ? ".center" : ".trailing"] : null, ...paint]);
    });
    return block("Drawing", [["alt", str(alt)], ["width", num(view.width)], ["height", num(view.height)], ["shapes", { items: shapes }], maxWidth ? ["maxWidth", maxWidth] : null]);
  }

  private container(el: Container, ctx: Ctx, at: Place): Block {
    const row = el.type === "row";
    const scroll = !!el.scroll;
    const { own, measure, even } = inside(el, { ...ctx, shrink: at.shrink, tall: at.tall }, this.tokens);
    own.ink = this.color(el.style?.color) ?? ctx.ink;
    const gap = resolveSize(this.tokens, el.gap) ? this.size(el.gap)! : "0";
    const separator = el.type === "list" ? (this.size(el.gap) ?? "8") : undefined;
    const stagger = el.motion?.stagger ?? 0;
    // SwiftUI ne sait partager une ligne ou une colonne qu'en parts égales.
    const parts = el.children.map((k) => place(k, own, this.tokens).part);
    const uneven = !scroll && new Set(parts.filter((p) => p > 0)).size > 1;
    const cards = this.grid?.id === el.id;
    if (cards) this.inRow = true;
    const kids = el.children.map((k, i): Doc => {
      const b = this.element(k, { ...own, start: stagger * i, ...(i && separator ? { separator } : {}) });
      return uneven && parts[i] > 0 ? { ...b, chain: [...b.chain!, `.share(${num(parts[i])})`] } : b;
    });
    if (cards) {
      this.inRow = false;
      // La même carte, une fois par article de la rangée ; ce qui manque reste vide.
      kids.splice(0, kids.length, { ...(kids[0] as Block), id: undefined, loop: "ForEach(row.items) { item in" });
      kids.push(block("Color.clear", [], { bare: true, chain: [".frame(maxWidth: .infinity, maxHeight: 0)"], loop: `ForEach(row.items.count..<${this.grid!.size}, id: \\.self) { _ in` }));
    }
    const { more, orders } = (!this.item && this.online?.catalog) || {};
    /** Pose des éléments de plus après celui-ci. */
    const after = (id: string, model: Element | undefined, one: More, list: string, ...others: Doc[]) => {
      const last = kids.findIndex((b) => (b as Block).id === id);
      if (last >= 0 && model) kids.splice(last + 1, 0, this.each(model, { ...own, ...(el.children[0].id !== id && separator ? { separator } : {}) }, one, list), ...others);
    };
    const model = more && el.children.find((k) => k.id === (more.row?.id ?? more.card));
    if (more && model) after(model.id, more.row && isContainer(model) ? { ...model, children: model.children.map(() => model.children.find((k) => k.id === more.card)!) } : model, more, "added");
    if (orders) after(orders.last, el.children.find((k) => k.id === orders.first.card) ?? el.children.find((k) => k.id === orders.last), { ...orders.first, row: undefined }, "account.orders", block("NoOrders"));
    const { finder, composer } = this.live;
    const at0 = el.children.findIndex((k) => k.id === (finder?.before ?? finder?.after));
    if (finder && at0 >= 0) kids.splice(finder.before === undefined ? at0 + 1 : at0, 0, this.results());
    const last = kids.findIndex((b) => typeof b === "object" && "id" in b && b.id !== undefined && b.id === this.live.cart?.after);
    if (last >= 0) kids.splice(last + 1, 0, block("CartLines", [], { id: this.live.cart!.after }));
    for (const r of this.live.forms.receivers) {
      const end = r.into === el.id ? kids.findIndex((b) => typeof b === "object" && "id" in b && b.id === r.after) : -1;
      if (end >= 0) kids.splice(end + 1, 0, block("AddedLines", [[null, this.lines(r.form)], !!r.opens && ["onOpen", `{ ${this.go(r.opens, "$0")} }`]], { id: r.after }));
    }
    const talks = composer?.into === el.id;
    if (talks) kids.push(block("Sent", [[null, "messages"]], { id: composer!.input }));

    const justify = el.justify ?? "start";
    const spread = (justify === "between" || justify === "around") && kids.length > 0 && !uneven;
    const spring = `Spacer(minLength: ${justify === "around" && gap !== "0" ? `${gap} / 2` : gap})`;
    const body = !spread ? kids : justify === "between" ? kids.flatMap((k, i) => (i ? [spring, k] : [k])) : ["Spacer(minLength: 0)", ...kids.flatMap((k, i) => (i ? [spring, spring, k] : [k])), "Spacer(minLength: 0)"];
    const align = el.align ?? "stretch";
    const main = justify === "center" || justify === "end" ? justify : "start";
    const where = row ? corner(X[main], Y[align]) : corner(X[align], Y[main]);
    const cross = { start: undefined, stretch: undefined, center: ".center", end: ".end" }[align];
    const stack = block(uneven ? "Shares" : row ? "HStack" : "VStack", uneven ? [!row && ["axis", ".vertical"], !!cross && ["align", cross], gap !== "0" && ["spacing", gap]] : [row ? (align === "center" ? null : ["alignment", `.${Y[align]}`]) : align === "center" ? null : ["alignment", `.${X[align]}`], ["spacing", spread ? "0" : gap]], {
      body: body.length ? body : ["EmptyView()"],
      chain: [
        ...(even ? [".fixedSize(horizontal: false, vertical: true)"] : []),
        // Une colonne étroite prend la largeur de son plus long enfant.
        ...(measure && reach(el) <= 30 ? [".fixedSize(horizontal: true, vertical: false)"] : []),
        ...this.padding(el.style?.padding),
      ],
    });
    const press = el.motion?.press ? this.timing(el.motion.press.timing) : undefined;
    const go = this.run(el.id, el.action);
    const tap = !go && !press ? [] : el.children.some(touchable) ? [`.tapAround${go ? ` { ${go} }` : "()"}`] : [this.tap(press, go)];
    const outer = [...this.frame(el, at, where), ...this.look(el, el.type === "card" ? "c.surface" : undefined), ...tap];
    if (this.online?.account?.photo === el.id) outer.push(`.profilePhoto(${this.size(el.style?.radius) ? `radius: ${this.size(el.style?.radius)}` : ""})`);
    if (!scroll) return { ...stack, chain: [...stack.chain!, ...outer] };
    const inner = row ? stack : { ...stack, chain: [...stack.chain!, block(".frame", [["maxWidth", ".infinity"], ["alignment", corner(X[align], "top")]])] };
    return block("ScrollView", row ? [[null, ".horizontal"]] : [], { body: [inner], chain: [".scrollIndicators(.hidden)", ...(talks ? [".followed(by: messages)"] : []), ...outer] });
  }

  file(name: string, screen: Screen, theme: Screen["theme"], states: { kind: keyof typeof STATE_WORD; name: string }[], start: string): CodeFile {
    const root = this.element(withMarks(screen.root, this.live.choices), ROOT);
    const { fields, methods, before } = this.state();
    const content = indent([...before, ...(root.notes ?? []).map((n): Line => ({ text: `// ${n}`, id: screen.root.id })), ...print(root, screen.root.id, SWIFT.width - 12)], 12);
    const line = (text: string): Line => ({ text });
    const frame = [theme && `theme: .${theme}`, !scrolls(screen.root) && "fit: true"].filter(Boolean).join(", ");
    const uses = (what: RegExp) => content.some((l) => what.test(l.text.replace(/"(?:\\.|[^"\\])*"/g, '""')));
    const all = states.length === 3;
    return fromLines(
      `App/Screens/${name}.swift`,
      [
        line("import SwiftUI"),
        line(""),
        line(`/// Écran « ${comment(screen.name)} », dessiné dans WordMobile.`),
        line(`struct ${name}: View {`),
        ...(states.length ? [line("    var status = ScreenStatus.ready")] : []),
        ...(this.live.sheet ? [line('    var article = ""')] : []),
        ...(uses(/\bnav\./) ? [line("    @Environment(Navigator.self) private var nav")] : []),
        ...indent(fields, 4),
        ...(states.length || this.live.sheet || fields.length || uses(/\bnav\./) ? [line("")] : []),
        ...(states.length
          ? [
              line("    var body: some View {"),
              line("        switch status {"),
              ...states.map((s) => line(`        case .${s.kind}: ${s.name}()`)),
              line(`        ${all ? "case .ready" : "default"}: content`),
              line("        }"),
              line("    }"),
              line(""),
              line("    private var content: some View {"),
            ]
          : [line("    var body: some View {")]),
        line(`        AppScreen${frame ? `(${frame})` : ""} { ${uses(/\bc\.\w/) ? "c" : "_"} in`),
        ...content,
        line("        }"),
        line("    }"),
        ...(methods.length ? [line(""), ...indent(methods, 4)] : []),
        line("}"),
        line(""),
        line("#Preview {"),
        line(`    ${name}().environment(Navigator(.${start}))`),
        line("}"),
      ],
      screen.id,
    );
  }
}

/* ---------- Thème ---------- */

const seconds = (ms: number) => String(ms / 1000);
const CURVES: Record<string, (ms: number) => string> = {
  linear: (d) => `.linear(duration: ${seconds(d)})`,
  "ease-in": (d) => `.easeIn(duration: ${seconds(d)})`,
  "ease-out": (d) => `.easeOut(duration: ${seconds(d)})`,
  "ease-in-out": (d) => `.easeInOut(duration: ${seconds(d)})`,
  spring: (d) => `.spring(duration: ${seconds(d)}, bounce: 0.3)`,
};
const WEIGHTS = ["ultraLight", "thin", "light", "regular", "medium", "semibold", "bold", "heavy", "black"];
const weight = (w: number) => WEIGHTS[Math.min(8, Math.max(0, Math.round(w / 100) - 1))];

function themeFile(tokens: Tokens, names: ThemeNames): string {
  const t = fullTheme(tokens);
  const dark = new Map(t.dark);
  const family = googleFont(t.family)?.family ?? t.family;
  const scheme = (pick: (k: string, v: string) => string) => t.light.map(([k, v]) => `        ${names.color.of(k)}: ${hexColor(pick(k, v))}`).join(",\n");
  const font = (name: string, f: { size: number; weight: number; lineHeight: number }) => `    static let ${name} = TextToken(size: ${num(f.size)}, weight: .${weight(f.weight)}, lineHeight: ${num(f.lineHeight)})`;
  return `import SwiftUI

// Le thème du design : changez-le dans WordMobile, onglet Thème.

struct AppColors {
${t.light.map(([k]) => `    let ${names.color.of(k)}: Color`).join("\n")}

    static let light = AppColors(
${scheme((_, v) => v)}
    )

    static let dark = AppColors(
${scheme((k, v) => dark.get(k) ?? v)}
    )

    static func of(_ scheme: ColorScheme) -> AppColors {
        scheme == .dark ? dark : light
    }
}

enum AppSpace {
${t.space.map((v, i) => `    static let s${i}: CGFloat = ${v}`).join("\n")}
}

enum AppRadius {
${t.radius.map(([k, v]) => `    static let ${names.radius.of(k)}: CGFloat = ${v}`).join("\n")}
}

struct TextToken {
    let size: CGFloat
    let weight: Font.Weight
    let lineHeight: CGFloat

    var font: Font { AppText.family(size).weight(weight) }
}

enum AppText {
${[...t.fonts.map(([n, f]) => font(names.font.of(n), f)), font("button", { ...t.fonts.find(([n]) => n === "body")![1], weight: 600 })].join("\n")}

    private static let name = ${str(family)}

    /// La police du design, si ses fichiers (.ttf ou .otf) sont dans le dossier App.
    private static let installed: Bool = {
        for type in ["ttf", "otf"] {
            for url in Bundle.main.urls(forResourcesWithExtension: type, subdirectory: nil) ?? [] {
                CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            }
        }
        return !UIFont.fontNames(forFamilyName: name).isEmpty
    }()

    /// Sans ces fichiers, celle du téléphone. La taille suit les réglages de la personne.
    static func family(_ size: CGFloat) -> Font {
        installed ? .custom(name, size: size) : .system(size: UIFontMetrics.default.scaledValue(for: size))
    }
}

extension View {
    /// Police, et hauteur de ligne du design.
    func appText(_ token: TextToken) -> some View {
        let extra = token.lineHeight - UIFont.systemFont(ofSize: token.size).lineHeight
        return font(token.font)
            .lineSpacing(max(0, extra))
            .padding(.vertical, extra / 2)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Un rythme ; \`duration\` est en secondes.
struct MotionToken {
    let duration: Double
    let animation: Animation
}

enum AppMotion {
${t.motion.map(([k, m]) => `    static let ${names.motion.of(k)} = MotionToken(duration: ${seconds(m.duration)}, animation: ${CURVES[m.easing](m.duration)})`).join("\n")}
}

extension Color {
    /// Couleur écrite 0xRRVVBBAA.
    init(rgba: UInt32) {
        self.init(
            .sRGB,
            red: Double(rgba >> 24) / 255,
            green: Double(rgba >> 16 & 0xFF) / 255,
            blue: Double(rgba >> 8 & 0xFF) / 255,
            opacity: Double(rgba & 0xFF) / 255
        )
    }
}
`;
}

/* ---------- Articles et panier ---------- */

/** Les fiches, celles des lignes ajoutées par un formulaire comprises. */
const withLines = (kit: string): string => kit.replace(/(let found = .*)/, "$1 ?? addedArticle(article)");

const articlesFile = (list: Article[], catalog: Catalog | null): string => {
  const one = ({ id, title, price, initials, detail, image }: Article) => {
    const src = imageSrc(image?.src);
    return block("Article", [["title", str(title)], !!price && ["price", str(price)], !!initials && ["initials", str(initials)], !!detail && ["detail", str(detail)], !!src && ["src", str(src)], !!image && ["alt", str(image.alt)], !!catalog?.rows.has(id) && ["row", str(catalog.rows.get(id)!)], !!catalog?.papers.has(id) && ["order", "true"]]);
  };
  return [...(catalog ? ["/// Les articles dessinés, en attendant ceux de la base. `row` : leur identifiant", "/// dans la table `articles` ; `order` : une commande d'exemple."] : ["/// Les articles que les écrans montrent. Remplacez-les par vos données."]), "let articles: [String: Article] = [", ...list.flatMap((a) => indent(print(one(a), undefined, SWIFT.width - 4, `${str(a.id)}: `, ","), 4).map((l) => l.text)), "]", ""].join("\n");
};

const cartFile = (lines: CartLine[], fees?: number): string =>
  [...(fees === undefined ? ["/// Les lignes du panier telles que dessinées. Remplacez-les par vos données."] : ["/// Le panier dessiné. Avec un serveur, il commence vide ; ces lignes ne servent", "/// qu'à compter les totaux."]), "let drawn: [CartLine] = [", ...lines.map((l) => `    CartLine(id: ${str(l.id)}, title: ${str(l.title)}, price: ${str(l.price)}, quantity: ${l.quantity}${l.option ? `, option: ${str(l.option)}` : ""}),`), "]", ...(fees === undefined ? [] : ["", "/// Ce que le total compte en plus des articles (livraison, service). Le serveur a", "/// le même montant, table `fees`.", `let fees = ${Number.isInteger(fees) ? `${fees}.0` : fees}`]), ""].join("\n");

/** Les fiches, celles des commandes du client comprises. */
const withOrders = (kit: string): string => kit.replace("catalog.article(article)", "catalog.article(article, orders: account.orders)");
/** Le même panier, au nom et au prix de la base. */
const onlineCart = (kit: string): string =>
  kit
    .replace("        return drawn.map { line -> CartLine in", "        let all = drawn.map { line -> CartLine in")
    .replace("            return line\n        } + added\n", "            return line\n        } + added\n        return all.map(renewed)\n")
    .replace("    var isEmpty: Bool", "    /// Au nom et au prix du moment.\n    private func renewed(_ line: CartLine) -> CartLine {\n        let now = catalog.line(line.title, line.price)\n        return CartLine(id: line.id, title: now.title, price: now.price, quantity: line.quantity, option: line.option)\n    }\n\n$&");

/** Avec un serveur, un vrai client commence avec un panier vide. */
const emptyCart = (kit: string): string =>
  kit.replace("            line.quantity = now[line.id] ?? line.quantity\n", "            // Avec un serveur, un vrai client commence avec un panier vide.\n            line.quantity = now[line.id] ?? (server.isOn ? 0 : line.quantity)\n");

/* ---------- Projet ---------- */

const PROJECT = "MobileApp.xcodeproj/project.pbxproj";

export function swiftuiProject(design: Design, only?: string): GeneratedProject {
  const slug = projectSlug(design);
  const names = new ThemeNames(fullTheme(design.tokens));
  const online = onlineOf(design);
  const { pages, statesOf } = splitScreens(design);
  const classes = new Names((s) => pascal(s).replace(/Screen$/, ""), "Page", ["App"]);
  const cases = new Names(camel, "page", ["screen"], WORDS);
  const routes = new Map(pages.map((s) => [s.id, cases.of(classes.of(s.id))]));
  const first = routes.get(pages[0].id)!;
  const screens = pages.flatMap((page): CodeFile[] => {
    const name = `${classes.of(page.id)}Screen`;
    const seen = new Set<string>();
    const states = statesOf(page.id).flatMap((screen) => {
      const kind = screen.state!.kind;
      if (seen.has(kind)) return [];
      seen.add(kind);
      return [{ kind, name: `${name}${STATE_WORD[kind]}`, screen }];
    });
    const write = (cls: string, screen: Screen, own: typeof states): CodeFile => {
      if (only !== undefined && screen.id !== only) return { path: "", content: "" };
      return new ScreenWriter(design.tokens, names, routes, liveOf(design, screen), page, online?.of(screen.id) ?? null).file(cls, screen, page.theme, own, first);
    };
    return [write(name, page, states), ...states.map((s) => write(s.name, s.screen, []))];
  });
  const code = screens.map((f) => f.content.replace(/"(?:\\.|[^"\\])*"/g, '""')).join("\n");
  const optional = ["AddedLines", "AppButton", "AppInput", "AppPicture", "AppHeader", "AppTabBar", "AppTable", "AppToggle", "CartLines", "Chart", "CountUp", "Drawing", "NoOrders", "ProfilePhoto", "Scene3D", "Search", "SearchResults", "Sent", "Shares"];
  const calls: Record<string, string> = { AppToggle: "(?:AppToggle|AppHeader)", Drawing: "(?:Drawing|AppPicture)", Search: "search", ProfilePhoto: "profilePhoto" };
  const { all, sheets } = articlesIn(design);
  const cart = cartIn(design);
  const [catalog, accounts] = [online?.catalog ?? null, online?.accounts ?? null];
  const pays = !!online && !!cart;
  const server = pays || !!catalog || !!accounts;
  const components = Object.keys(KIT)
    .filter((p) => p.startsWith("App/Components/"))
    .filter((p) => {
      const word = p.slice(15, -6);
      return word === "ServerMessage" ? server : !optional.includes(word) || new RegExp(`\\b${calls[word] ?? word}(?:\\(| \\{)`).test(code);
    });
  const { adds, answers, opened } = formUse(design);
  const saves = !!cart || !!catalog || !!accounts || adds || answers || /\bSent\(/.test(code) || components.includes("App/Components/AppToggle.swift");
  const data = [saves && "Saved", adds && "Added", answers && "Answers", (cart || sheets.size || answers || accounts) && "Money", cart && !online && "Cart", opened && "AddedArticle", server && "ServerAddress", server && "Server", catalog && "Catalog", accounts && "Account", accounts && "Vault", pays && "Orders"].filter((n): n is string => !!n);
  const file = (path: string, content: string): CodeFile => ({ path, content });
  const run = ["open MobileApp.xcodeproj"];
  return {
    target: "swiftui",
    slug,
    run,
    files: [
      ...screens,
      file("App/Theme/Theme.swift", themeFile(design.tokens, names)),
      ...components.map((p) => file(p, KIT[p])),
      ...(components.includes("App/Components/AppPicture.swift") ? [file("App/Data/Photos.swift", swiftPhotos(design))] : []),
      ...photoFiles(design, components.includes("App/Components/AppPicture.swift"), "App/Photos"),
      ...data.map((n) => file(`App/Data/${n}.swift`, KIT[`App/Data/${n}.swift`])),
      ...(cart ? [...(online ? [file("App/Data/Cart.swift", emptyCart(catalog ? onlineCart(KIT["App/Data/Cart.swift"]) : KIT["App/Data/Cart.swift"]))] : []), file("App/Data/CartItems.swift", cartFile(cart.lines, online ? cart.fees : undefined))] : []),
      ...(sheets.size ? [file("App/Data/ArticleSheet.swift", (opened ? withLines : String)(!catalog ? KIT["App/Data/ArticleSheet.swift"] : accounts ? withOrders(KIT["App/Data/ArticleSheet.online.swift"]) : KIT["App/Data/ArticleSheet.online.swift"])), file("App/Data/Articles.swift", articlesFile([...all.values()], catalog))] : []),
      file("App/Navigation/Navigation.swift", server ? KIT["App/Navigation/Navigation.swift"].replace(/^( *)\.fullScreenCover\(.*\n/m, "$&$1.modifier(ServerMessage(on: nav.cover == nil))\n") : KIT["App/Navigation/Navigation.swift"]),
      file(
        "App/Navigation/Route.swift",
        `import SwiftUI

/// Un nom par écran.
enum Route: Hashable, CaseIterable {
${pages.map((p) => `    case ${routes.get(p.id)}`).join("\n")}

    @MainActor @ViewBuilder
    func screen(article: String = "") -> some View {
        switch self {
${pages.map((p) => `        case .${routes.get(p.id)}: ${classes.of(p.id)}Screen(${sheets.has(p.id) ? "article: article" : ""})`).join("\n")}
        }
    }
}
`,
      ),
      file(
        "App/MainApp.swift",
        `import SwiftUI

@main
struct MainApp: App {
${server ? `    @Environment(\\.scenePhase) private var phase

    init() {
${accounts ? "        account.restore()\n" : ""}        server.refreshers = [${[...(catalog ? ["catalog.refresh"] : []), ...(accounts ? ["account.refresh"] : []), ...(pays ? ["orders.checkPayment"] : [])].join(", ")}]
    }

` : ""}    var body: some Scene {
        WindowGroup {
            AppNavigation(start: .${first})
        }
${server ? `        // À l'ouverture et à chaque retour dans l'application.
        .onChange(of: phase, initial: true) {
            if phase == .active { server.refresh() }
        }
` : ""}    }
}
`,
      ),
      file(PROJECT, (server ? KIT[PROJECT].replace(/^(\t*)GENERATE_INFOPLIST_FILE = YES;\n/gm, "$&$1INFOPLIST_FILE = Info.plist;\n") : KIT[PROJECT]).replaceAll("WORDMOBILE_TITLE", appTitle(design.project)).replaceAll("wordmobile-app", slug)),
      ...(server ? [file("Info.plist", KIT["Info.plist"])] : []),
      file(".gitignore", KIT["gitignore"]),
      file("README.md", readme(design, run, server, googleFont(design.tokens.font.family)?.family ?? design.tokens.font.family)),
    ],
  };
}

function readme(design: Design, run: string[], server: boolean, family: string): string {
  return `# ${comment(design.project)}

Application iPhone en Swift et SwiftUI, écrite par WordMobile à partir du design.
Il faut un Mac avec Xcode 16 ou plus ; l'application marche à partir d'iOS 17.

## La lancer

\`\`\`sh
${run.join("\n")}
\`\`\`

Choisissez un iPhone du simulateur, puis appuyez sur ▶. Pour un vrai iPhone,
choisissez d'abord votre équipe dans « Signing & Capabilities ». Chaque écran a
aussi son aperçu (\`#Preview\`).
${server ? `
Pour travailler avec la base de données, écrivez l'adresse du serveur dans
\`App/Data/ServerAddress.swift\`. Tant qu'elle est vide, l'application marche seule,
avec ce qui est dessiné. Le serveur et sa mise en ligne sont expliqués dans
\`server/README.md\`.
` : ""}
## Où est quoi

Xcode suit le dossier \`App\` : un fichier ajouté y est pris tout seul.

- \`App/Screens\` : un fichier par écran du design. L'\`accessibilityIdentifier\` d'un
  élément est son identifiant dans WordMobile.
- \`App/Theme/Theme.swift\` : couleurs, espaces, arrondis, polices, rythmes.
- \`App/Components\` : bouton, champ, barre d'onglets, graphique...
- \`App/Data\` : ce qui reste sur le téléphone (favoris, messages, panier,
  formulaires), et les articles du design, ${server ? "remplacés par ceux de la base.\n  Les demandes au serveur sont dans `Server.swift`, les clients dans `Account.swift`,\n  les commandes et le paiement dans `Orders.swift`" : "à remplacer par les vôtres"}.
- \`App/Navigation\` : la liste des écrans et le passage de l'un à l'autre.

Un écran qui a des états les montre avec \`status\`, par exemple
\`AccueilScreen(status: .loading)\` pendant que les données arrivent.

## La police

Le design utilise « ${comment(family)} ». L'application prend celle du téléphone
tant que ses fichiers (.ttf ou .otf) ne sont pas dans le dossier \`App\`.
`;
}
