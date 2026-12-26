/**
 * Design → projet Flutter complet. Voir docs/41-code-en-direct.md.
 *
 * La mise en page du design est du Flexbox, comme l'aperçu. Flutter calcule
 * autrement : un enfant d'une `Row` n'a pas de largeur maximale, une `Column`
 * étirée dans une `Row` est une erreur. `Ctx` suit donc ce que l'on sait de la
 * place disponible, et le code ajoute `Expanded`, `Flexible`, `Align` ou
 * `IntrinsicWidth` là où il en faut un.
 */
import type { Action, Shape } from "@wordmobile/schema";
import { headerToggle, type Choice, withMarks } from "../model/behavior";
import { articlesIn, type Article } from "../model/article";
import { cartIn, savedName, type CartLine } from "../model/cart";
import { placedPhotos } from "../model/photoFiles";
import { readsKept, type Source } from "../model/form";
import { layoutDiagram, NODE_FONT } from "../model/diagram";
import { iconOf } from "../model/links";
import { loopOf, resolveMotion } from "../model/motion";
import { resolveColor, resolveFont, resolveSize } from "../model/tokens";
import { isContainer, type Container, type Design, type Element, type ElementOf, type Screen, type Tokens } from "../model/types";
import {
  camel, comment, dartString, fromLines, fullTheme, googleFont, indent, formUse, liveOf, Names, pascal, photoFiles, projectSlug, remarks, setsTop, sides, snake, splitScreens, STATE_WORD, imageSrc,
  type CodeFile, type Dir, type FullTheme, type GeneratedProject, type Line, type Live,
} from "./common";
import { flutterKit as KIT } from "./kits";
import { dartPhotos } from "./photos";
import type { Catalog, More } from "./catalog";
import { accountFields, laterOf, onlineOf, saidBy, type Online } from "./online";

/* ---------- Écriture ---------- */

/** Une expression Dart : un morceau simple, un appel, ou une liste. */
type Doc = string | { call: string; args: Arg[]; id?: string; notes?: string[]; when?: string } | { items: Doc[] };
type Arg = [name: string | null, value: Doc];

const WIDTH = 80;

const owned = (d: Doc): d is Extract<Doc, { call: string }> => typeof d === "object" && (("id" in d && d.id !== undefined) || ("when" in d && d.when !== undefined));

/** Chaque morceau est relu à tous les niveaux au-dessus de lui : il n'est écrit qu'une fois. */
const flats = new WeakMap<object, string | null>();
/** Sur une ligne, ou `null` : un élément du design garde ses propres lignes, qui le relient au dessin. */
function flat(d: Doc): string | null {
  if (typeof d === "string") return d;
  let text = flats.get(d);
  if (text !== undefined) return text;
  const args = "items" in d ? d.items.map((x): Arg => [null, x]) : d.args;
  const parts = args.map(([name, v]) => {
    const one = owned(v) ? null : flat(v);
    return one === null ? null : name ? `${name}: ${one}` : one;
  });
  const [open, close] = "items" in d ? ["[", "]"] : [`${d.call}(`, ")"];
  text = parts.includes(null) ? null : open + parts.join(", ") + close;
  flats.set(d, text);
  return text;
}

/** `if (...)` ou `for (...)` devant un enfant ; une longue liste d'éléments prend une ligne chacun. */
function condition(when: string, id: string | undefined, room: number): Line[] {
  const line = (text: string): Line => ({ text: `  ${text}`, id });
  const names = /^(.*)found\.shows\(const \[(.*)\]\)$/.exec(when);
  if (when.startsWith("for (")) return [line(when)];
  if (!names || when.length + 5 <= room) return [line(`if (${when})`)];
  return [line(`if (${names[1]}found.shows(const [`), ...names[2].split(", ").map((n) => line(`  ${n},`)), line("]))")];
}

/** Met en lignes comme `dart format` : sur une ligne si ça tient, sinon un argument par ligne. */
function print(d: Doc, id: string | undefined, room: number, before = "", after = ""): Line[] {
  const own = owned(d) ? d.id : id;
  const one = flat(d);
  const list = typeof d === "object" && "items" in d;
  if (one !== null && (typeof d === "string" || before.length + one.length + after.length <= room)) return [{ text: before + one + after, id: own }];
  if (typeof d === "string") return [{ text: before + d + after, id: own }];
  const [open, close] = list ? ["[", "]"] : [`${d.call}(`, ")"];
  const inner = list ? d.items.map((x): Arg => [null, x]) : d.args;
  return [
    { text: before + open, id: own },
    ...inner.flatMap(([name, v]) => [
      ...(typeof v === "object" && "notes" in v ? (v.notes ?? []).map((n): Line => ({ text: `  // ${n}`, id: v.id ?? own })) : []),
      ...(typeof v === "object" && "when" in v && v.when
        ? [...condition(v.when, v.id ?? own, room - 2), ...indent(print(v, own, room - 4, "", ","), 4)]
        : indent(print(v, own, room - 2, name ? `${name}: ` : "", ","))),
    ]),
    { text: close + after, id: own },
  ];
}

/** Le même appel, sans l'élément du design dont il vient. */
const bare = (d: Exclude<Doc, string>): Extract<Doc, { call: string }> => ("items" in d ? { call: "", args: [] } : { call: d.call, args: d.args });
const call = (name: string, args: (Arg | null | undefined | false)[]): Doc => ({ call: name, args: args.filter((a): a is Arg => !!a) });
const num = (n: number): string => String(Math.round(n * 100) / 100);
/** Couleur hex du design (#RVB ou #RRVVBBAA) → `Color(0xAARRGGBB)`. */
function hexColor(hex: string): string {
  const h = hex.slice(1);
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  return `Color(0x${(full.slice(6) || "FF").toUpperCase()}${full.slice(0, 6).toUpperCase()})`;
}

/* ---------- Icônes ---------- */

export const ICONS: Record<string, string> = {
  home: "home_outlined", search: "search", user: "person_outline", profile: "person_outline", account: "person_outline", cart: "shopping_cart_outlined", "shopping-cart": "shopping_cart_outlined", bag: "shopping_bag_outlined",
  heart: "favorite_border", favorite: "favorite_border", bell: "notifications_none", notifications: "notifications_none", settings: "settings_outlined", gear: "settings_outlined", menu: "menu", back: "chevron_left",
  "chevron-left": "chevron_left", "arrow-left": "arrow_back", "arrow-right": "arrow_forward", "arrow-up": "arrow_upward", "arrow-down": "arrow_downward", "chevron-right": "chevron_right", "chevron-down": "expand_more", "chevron-up": "expand_less",
  plus: "add", add: "add", minus: "remove", close: "close", x: "close", check: "check", star: "star_border", inbox: "inbox_outlined", filter: "filter_alt_outlined", share: "share_outlined", more: "more_horiz", image: "image_outlined",
  mail: "mail_outline", email: "mail_outline", lock: "lock_outline", calendar: "calendar_today_outlined", clock: "schedule", pin: "place_outlined", "map-pin": "place_outlined", map: "map_outlined", phone: "phone_outlined", chat: "chat_bubble_outline",
  message: "chat_bubble_outline", send: "send_outlined", play: "play_arrow", pause: "pause", "skip-forward": "skip_next", "skip-back": "skip_previous", music: "music_note", card: "credit_card", "credit-card": "credit_card", chart: "bar_chart",
  book: "menu_book", users: "group_outlined", truck: "local_shipping_outlined", food: "restaurant", utensils: "restaurant", restaurant: "restaurant", pizza: "restaurant", soup: "restaurant", "check-circle": "check_circle_outline", sparkle: "auto_awesome_outlined", refresh: "refresh", grid: "grid_view", list: "list", edit: "edit_outlined", trash: "delete_outline",
  camera: "photo_camera_outlined", video: "videocam_outlined", mic: "mic_none", download: "download", upload: "upload", link: "link", eye: "visibility_outlined", "eye-off": "visibility_off_outlined", info: "info_outline", help: "help_outline",
  alert: "warning_amber", warning: "warning_amber", sun: "light_mode_outlined", moon: "dark_mode_outlined", wifi: "wifi", "wifi-off": "wifi_off", gift: "card_giftcard", tag: "sell_outlined", wallet: "account_balance_wallet_outlined",
  file: "description_outlined", folder: "folder_outlined", logout: "logout", "log-out": "logout", bookmark: "bookmark_border", globe: "public", key: "key", shield: "shield_outlined", activity: "show_chart", zap: "bolt", tool: "build_outlined",
  briefcase: "work_outline", coffee: "coffee_outlined", plane: "flight", car: "directions_car_outlined", bed: "bed_outlined", store: "storefront", percent: "percent", dollar: "attach_money", smile: "sentiment_satisfied_alt",
};
const icon = (name: string) => `Icons.${Object.hasOwn(ICONS, name) ? ICONS[name] : "circle_outlined"}`;

/* ---------- Noms du thème ---------- */

/** Identifiants Dart des tokens, les mêmes dans theme.dart et dans les écrans. */
class ThemeNames {
  readonly color = new Names(camel, "color", ["light", "dark", "of"]);
  readonly radius = new Names(camel, "radius");
  readonly font = new Names(camel, "text", ["button"]);
  readonly motion = new Names(camel, "motion");
  constructor(t: FullTheme) {
    t.light.forEach(([k]) => this.color.of(k));
    t.radius.forEach(([k]) => this.radius.of(k));
    t.fonts.forEach(([k]) => this.font.of(k));
    t.motion.forEach(([k]) => this.motion.of(k));
  }
}

/* ---------- Écrans ---------- */

interface Ctx {
  /** Sens du parent ; `null` : racine de l'écran. */
  dir: Dir | null;
  /** Les enfants d'une colonne sont étirés sur toute sa largeur. */
  stretch: boolean;
  /** Largeur prise au contenu, et non imposée par le parent. */
  shrink: boolean;
  /** La hauteur du parent est connue : `Expanded` peut la partager. */
  tall: boolean;
  /** Zone qui défile sur le côté : pas de largeur maximale. */
  endless: boolean;
  ink: string;
  start: number;
  separator?: string;
}

/** Types qui prennent toute la largeur qu'on leur laisse. */
const HUNGRY = new Set(["input", "chart", "table", "scene", "drawing", "diagram", "header", "tabbar"]);
const BOXY = new Set(["button", "image", "card", "list", ...HUNGRY]);
const boxy = (el: Element): boolean => BOXY.has(el.type) || !!el.style?.bg || !!el.style?.borderWidth || (isContainer(el) && ((!!el.justify && el.justify !== "start") || el.children.some(boxy)));
const sized = (el: Element) => el.style?.width !== undefined && el.style.width !== "hug";
const hungry = (el: Element): boolean => !sized(el) && (HUNGRY.has(el.type) || (isContainer(el) && !el.scroll && el.children.some(hungry)));
/** Longueur du plus long texte d'une ligne : celui qui passera à la ligne. */
const reach = (el: Element): number => {
  if (sized(el)) return 0;
  if (el.type === "text") return el.content.length;
  if (el.type === "button") return el.label.length;
  if (!isContainer(el) || el.scroll) return 0;
  const all = el.children.map(reach);
  return el.type === "row" ? all.reduce((a, b) => a + b, 0) : Math.max(0, ...all);
};
const scrolls = (el: Element): boolean => isContainer(el) && ((!!el.scroll && el.type !== "row") || el.children.some(scrolls));

interface Look {
  color?: string;
  radius?: string;
  border?: Doc;
  shadow?: string;
  padding?: Doc;
  width?: string;
  height?: string;
}

/** Noms déjà pris dans la classe d'un écran. */
const TAKEN = "c context widget mounted query found others draft messages send cart saved answers article sheet account catalog item row added email password again name lastname placed online dispose build status open openTab goBack matches search setState initState createState".split(" ").map((n) => n.toLowerCase());

class ScreenWriter {
  private widgets = new Set<string>();
  private screens = new Set<string>();
  private navigates = false;

  constructor(
    private tokens: Tokens,
    private names: ThemeNames,
    /** Écran → classe et fichier. */
    private routes: ReadonlyMap<string, { name: string; file: string }>,
    private live: Live,
    private page: Screen,
    /** L'application a un serveur : ce que cet écran y prend. */
    private online: Online | null,
  ) {}
  /** Fichiers de l'application que l'écran lit : `catalog`, `account`, `orders`. */
  private reads = new Set<string>();
  /** On dessine la carte d'un article de la base (`item`), et non un élément du design. */
  private item: Article | null = null;
  /** La rangée d'une grille dont on dessine les cartes ajoutées, et combien elle en porte. */
  private grid: More["row"];
  private picks = new Names(camel, "choix", TAKEN);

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
  /** Un texte du design ; dans le panier, il suit les articles. */
  private words(id: string, text: string): string {
    const said = saidBy(this.live, this.online, this.item, id, text);
    const own = dartString(text);
    switch (said.by) {
      case "item":
        return `item.${said.part}`;
      case "line":
        return `cart.line(${dartString(said.line)}, ${own})`;
      case "paid":
      case "total":
      case "fee":
        return `cart.${said.by}(${own})`;
      case "account":
        return `${this.read("account")}.${said.word}(${own})`;
      case "placed":
        this.read("orders");
        return `placed(${own})`;
      case "catalog":
        return `${this.read("catalog")}.${said.part}(${dartString(said.id)}, ${own})`;
      case "sheet":
        return `sheet.show(${own})`;
    }
    return (this.live.forms.quotes.get(id) ?? []).reduce((said, q) => `answers.say(${said}, ${dartString(q.name)}, ${dartString(q.drawn)})`, dartString(text));
  }
  /** Nom d'un favori ; dans une fiche, chaque article a le sien. */
  private kept(id: string): string {
    const name = dartString(savedName(this.page, id));
    if (this.item) return `${name.slice(0, -1)}/\${item.id}'`;
    return this.live.sheet ? `sheet.saved(${name})` : name;
  }
  private read(file: string): string {
    this.reads.add(file);
    return file;
  }
  /** Dans une carte répétée, le nom d'un élément porte celui de l'article. */
  private keyOf(id: string): Arg {
    const name = dartString(id);
    return ["key", this.item ? `Key(${name.slice(0, -1)}/\${${this.grid && !this.inRow ? "row.first" : "item"}.id}')` : `const Key(${name})`];
  }
  /** On est dans une des cartes de la rangée. */
  private inRow = false;
  /** La carte d'un article de la base : le même dessin que celle du design, une fois par article de `list`. */
  private each(card: Element, ctx: Ctx, more: More, list: string): Doc {
    [this.item, this.grid] = [more.article, more.row];
    const doc = this.element(card, { ...ctx, start: 0 });
    [this.item, this.grid] = [null, undefined];
    const loop = more.row ? `for (final row in rowsOf(${list}, ${more.row.size}))` : `for (final item in ${list})`;
    return typeof doc === "string" ? doc : { ...bare(doc), when: loop };
  }
  /** Connecter, inscrire, déconnecter ou effacer le compte, puis le lien. */
  private enter(id: string, action: Action | undefined): string | undefined {
    if (!this.online?.account) return undefined;
    const { form, forgot, exits, removes } = this.online.account;
    const next = this.tap(action, id) ?? "() {}";
    if (form?.submit === id) {
      this.read("account");
      const names = [...accountFields(this.online.account).values()];
      const args = names.filter((n) => n !== "lastName").map((n) => `${n}: ${n === "name" && names.includes("lastName") ? "'$name $lastName'" : n}`);
      return `() => ${form.signUp ? "signUp" : "signIn"}(context, ${next}, ${args.join(", ")})`;
    }
    if (forgot?.submit === id) return (this.read("account"), `() => forgotPassword(context, ${next}, email: email)`);
    const run = exits.has(id) ? "signOut" : removes.has(id) ? "removeAccount" : undefined;
    return run && (this.read("account"), `() => ${run}(context, ${next})`);
  }
  /** Le nom du champ de l'état qui garde ce qu'on tape. */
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
    return `const [${from.choice.labels.map(dartString).join(", ")}][${this.picks.of(from.choice.id)}]`;
  }
  /** Ce que le client dit de sa commande : son nom, son adresse… */
  private details(id: string): string {
    const said = this.live.forms.details.get(id);
    if (!said) return "";
    return `, details: {${said.map(({ label, from }) => `${dartString(label)}: ${"kept" in from ? `answers.read(${dartString(from.kept)})` : this.answer(from)}`).join(", ")}}`;
  }
  /** Ce qu'un bouton valide avant de suivre son lien. */
  private submit(id: string): string {
    const { keeps, adds } = this.live.forms;
    const kept = keeps.get(id);
    const line = adds.get(id);
    return [
      ...(kept ? [`answers.keep({${kept.map((a) => `${dartString(a.name)}: ${this.answer(a.source)}`).join(", ")}}); `] : []),
      ...(line ? [`const Added(${dartString(this.page.id)}).add([${line.map((s) => this.answer(s)).join(", ")}]); `] : []),
    ].join("");
  }
  /** Ce qu'un bouton ou une icône fait au panier, puis son lien. */
  private shop(id: string, action: Action | undefined): string | undefined {
    const { adds, edits, pays } = this.live.cart ?? {};
    const article = adds?.get(id);
    const edit = edits?.get(id);
    const enters = this.enter(id, action);
    if (enters) return enters;
    if (edit) return `() => cart.change(${dartString(edit.line)}, ${edit.by})`;
    const next = this.tap(action, id)?.replace("() => ", "");
    const first = this.submit(id);
    if (next && pays?.has(id) && this.online) {
      this.read("orders");
      const found = laterOf(this.live);
      const later = found ? `, later: ${found.at.map((i) => `${this.choice(found.choice.buttons[0])!.name} == ${i}`).join(" || ")}` : "";
      const send = `sendOrder(context, () { ${next}; cart.clear(); }${later}${this.details(id)})`;
      return first ? `() { ${first}${send}; }` : `() => ${send}`;
    }
    if (next && pays?.has(id)) return `() { ${first}${next}; cart.clear(); }`;
    if (!article) return first ? `() { ${first}${next ? `${next}; ` : ""}}` : undefined;
    const picked = this.live.cart!.options.map((c) => `[${c.labels.map(dartString).join(", ")}][${this.choice(c.buttons[0])!.name}]`);
    const option = picked.length ? `, ${picked.length > 1 ? `[${picked.join(", ")}].join(', ')` : picked[0]}` : "";
    const add = this.item && article.title === this.item.title ? `cart.add(item.title, item.price${option})` : article.title === this.live.sheet?.drawn.title ? `cart.add(sheet.open.title, sheet.open.price${option})` : `cart.add(${dartString(article.title)}, ${dartString(article.price)}${option})`;
    return next ? `() { ${add}; ${next}; }` : `() => ${add}`;
  }
  private results(): Doc {
    const { finder, others, owner } = this.live;
    this.widgets.add("search_results");
    const query = finder!.inputs.length > 0;
    const say = (o: (typeof others)[number], part: "title" | "text") => (o.article !== undefined && this.online?.sold.has(o.article) ? `${this.read("catalog")}.${part}(${dartString(o.article)}, ${dartString(o[part])})` : dartString(o[part]));
    const list = others.map((o) => call("OtherPage", [["title", say(o, "title")], ["page", dartString(o.screenName)], ["text", say(o, "text")], ["onTap", `() => open(context, ${this.screen(o.to, o.article === undefined ? undefined : dartString(o.article)) ?? this.screen(o.screenId)})`]]));
    // Rien à dire tant qu'on ne cherche pas : l'espace de la colonne ne change pas.
    const none = `found.none${this.online?.catalog?.more ? " && added.isEmpty" : ""}${this.live.forms.receivers.map((r) => ` && ${this.lines(r.form)}.lines.isEmpty`).join("")}`;
    const speaks = list.length ? `${none === "found.none" ? none : `(${none})`} || (query.trim().isNotEmpty && others.any((o) => matches(o.text, query)))` : none;
    this.lists = list.length ? { items: list } : null;
    return { call: "SearchResults", args: [...(query ? [["query", "query"] as Arg] : []), ["none", none], ...(list.length ? [["others", "others"] as Arg] : [])], id: owner, when: speaks };
  }
  /** Les éléments des autres pages, écrits en tête de l'écran. */
  private lists: Doc | null = null;

  /** Champs de l'état, puis ce que `build` calcule à chaque fois. */
  private state(): { fields: Line[]; methods: Line[]; before: Line[] } {
    const { finder, choices, composer, owner } = this.live;
    const fields: Line[] = [];
    const methods: Line[] = [];
    const before: Line[] = [];
    const drawn = this.live.sheet && dartString(this.live.sheet.drawn.id);
    if (drawn && composer) fields.push({ text: `Sheet get sheet => Sheet(${drawn}, widget.article);` });
    else if (drawn) before.push({ text: `final sheet = Sheet(${drawn}, ${finder || choices.length ? "widget." : ""}article);` });
    const signs = accountFields(this.online?.account);
    for (const [id, name] of signs) fields.push({ text: `String ${name} = '';`, id });
    if (finder?.inputs.length) fields.push({ text: "String query = '';", id: finder.inputs[0] });
    for (const c of choices) fields.push({ text: `int ${this.picks.of(c.id)} = ${c.initial};`, id: c.id });
    if (finder) {
      const asked: Doc[] = [
        ...(finder.inputs.length ? ["query"] : []),
        ...choices.flatMap((c) => {
          if (!c.words) return [];
          const name = this.picks.of(c.id);
          return [`${c.initial < 0 ? `${name} < 0 ? '' : ` : ""}const [${c.words.map(dartString).join(", ")}][${name}]`];
        }),
      ];
      before.push({ text: "// Où chercher : les textes de chaque élément.", id: owner });
      before.push(...print({ items: asked }, owner, WIDTH - 4, "final found = Search(", finder.items.some((i) => this.online?.catalog?.cards.has(i.id)) ? ", {" : ", const {"));
      for (const i of finder.items) {
        const sold = this.online?.catalog?.cards.get(i.id);
        before.push({ text: `  ${dartString(i.id)}: ${sold === undefined ? dartString(i.text) : `${this.read("catalog")}.text(${dartString(sold)}, ${dartString(i.text)})`},`, id: i.id });
      }
      before.push({ text: "});", id: owner });
    }
    if (this.online?.catalog?.more) before.push({ text: "// Les articles mis dans la base après le dessin." }, { text: `final added = catalog.added(${finder ? "found.fits" : ""});` });
    if (finder) {
      if (this.lists) before.push(...print(this.lists, owner, WIDTH - 4, "final others = ", ";"));
    }
    const { inputs, receivers } = this.live.forms;
    for (const id of inputs) if (!signs.has(id)) fields.push({ text: `String ${this.picks.of(id)} = '';`, id });
    for (const r of receivers) before.push({ text: `${finder ? "final" : "const"} ${this.lines(r.form)} = Added(${dartString(r.form)}${finder ? ", found.fits" : ""});`, id: r.into });
    if (composer) {
      const mine = (list: Line[], ...texts: string[]) => list.push(...texts.map((text) => ({ text, id: text ? composer.input : undefined })));
      mine(fields, "final draft = TextEditingController();", `List<String> get messages => saved.texts(${this.kept(composer.into)});`);
      mine(methods, "void send() {", "  final text = draft.text.trim();", "  if (text.isEmpty) return;", `  saved[${this.kept(composer.into)}] = [...messages, text];`, "  draft.clear();", "}", "", "@override", "void dispose() {", "  draft.dispose();", "  super.dispose();", "}");
    }
    return { fields, methods, before };
  }

  private color(ref: string | undefined): string | undefined {
    if (ref === undefined || resolveColor(this.tokens, ref, "light") === undefined) return undefined;
    return ref.startsWith("#") ? `const ${hexColor(ref)}` : `c.${this.names.color.of(ref.slice(6))}`;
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
    if (!resolveMotion(this.tokens, ref)) return undefined;
    return `AppMotion.${this.names.motion.of(ref!.slice(7))}`;
  }
  private insets(s: Parameters<typeof sides>[0]): Doc | undefined {
    const v = sides(s);
    if (!v) return undefined;
    if ("all" in v) {
      const all = this.size(v.all);
      return all && all !== "0" ? `EdgeInsets.all(${all})` : undefined;
    }
    const [l, t, r, b] = [v.left, v.top, v.right, v.bottom].map((x) => (resolveSize(this.tokens, x) ? this.size(x) : undefined));
    const args = (...list: [string, string | undefined][]) => list.flatMap(([k, x]): Arg[] => (x ? [[k, x]] : []));
    if (l === r && t === b) return l || t ? call("EdgeInsets.symmetric", args(["horizontal", l], ["vertical", t])) : undefined;
    return call("EdgeInsets.only", args(["left", l], ["top", t], ["right", r], ["bottom", b]));
  }

  private look(el: Element, bg?: string): Look {
    const s = el.style ?? {};
    const fixed = (v: typeof s.width) => (v === "fill" || v === "hug" ? undefined : this.size(v));
    return {
      color: this.color(s.bg) ?? bg,
      radius: this.size(s.radius),
      border: s.borderWidth ? call("Border.all", [["color", this.color(s.borderColor) ?? "c.border"], s.borderWidth !== 1 && ["width", String(s.borderWidth)]]) : undefined,
      shadow: s.shadow && s.shadow !== "none" ? (this.widgets.add("box_style"), `Shadows.${s.shadow}`) : undefined,
      padding: this.insets(s.padding),
      width: fixed(s.width),
      height: fixed(s.height),
    };
  }
  /** `BoxStyle(...)` d'un composant. */
  private boxArg(l: Look): Arg | null {
    const args = Object.entries(l).filter(([, v]) => v !== undefined) as Arg[];
    if (!args.length) return null;
    this.widgets.add("box_style");
    return ["box", call("BoxStyle", args)];
  }
  /** La plus simple des boîtes qui donne cet aspect. */
  private boxed(l: Look, child: Doc | null): Doc {
    const round = l.radius ? `BorderRadius.circular(${l.radius})` : undefined;
    const decorated = round || l.border || l.shadow;
    const inner: Arg | null = child ? ["child", child] : null;
    const w: Arg | null = l.width ? ["width", l.width] : null;
    const h: Arg | null = l.height ? ["height", l.height] : null;
    if (!decorated && !l.color) {
      if (!l.padding && !w && !h) return child ?? "const SizedBox.shrink()";
      if (!l.padding) return call("SizedBox", [w, h, inner]);
      if (!w && !h) return call("Padding", [["padding", l.padding], inner]);
    }
    return call("Container", [
      w, h,
      l.padding ? ["padding", l.padding] : null,
      decorated ? ["decoration", call("BoxDecoration", [l.color ? ["color", l.color] : null, round ? ["borderRadius", round] : null, l.border ? ["border", l.border] : null, l.shadow ? ["boxShadow", l.shadow] : null])] : l.color ? ["color", l.color] : null,
      inner,
    ]);
  }

  private tap(a: Action | undefined, id?: string): string | undefined {
    if (!a) return undefined;
    if (a.back) {
      this.navigates = true;
      return "() => goBack(context)";
    }
    const opens = id === undefined ? undefined : this.live.opens.get(id);
    const to = this.screen(a.navigate, opens === undefined ? undefined : this.item ? "item.id" : dartString(opens), id !== undefined && this.live.sheet?.carries.has(id));
    return to && `() => open(context, ${to}${a.transition && a.transition !== "push" ? `, Transition.${a.transition}` : ""})`;
  }
  private screen(id: string | undefined, article?: string, same = false): string | undefined {
    const to = id === undefined ? undefined : this.routes.get(id);
    if (!to) return undefined;
    this.navigates = true;
    this.screens.add(to.file);
    // La même personne, dans une autre de ses pages.
    if (same) return `${to.name}(article: sheet.id)`;
    return `${article === "item.id" || article === "article" ? "" : "const "}${to.name}(${article === undefined ? "" : `article: ${article}`})`;
  }

  /** Un élément, avec tout ce qui l'entoure, prêt à être l'enfant de son parent. */
  element(el: Element, ctx: Ctx): Doc {
    const s = el.style ?? {};
    const m = el.motion;
    const fillsWidth = s.width === "fill";
    // `flex` dans le sens du parent, si celui-ci a une place connue à partager.
    const along = ctx.dir === "row" ? (s.flex ?? (fillsWidth ? 1 : 0)) : ctx.dir === "column" && ctx.tall ? (s.flex ?? (s.height === "fill" ? 1 : 0)) : 0;
    const expanded = along > 0 && !(ctx.dir === "row" && (ctx.endless || ctx.shrink));
    const loose = along > 0 && ctx.dir === "row" && ctx.shrink && !ctx.endless;
    const fixedWidth = sized(el) && !fillsWidth;
    const capped = ctx.endless && hungry(el);
    const shrink = !fixedWidth && !capped && (ctx.dir === "row" ? !expanded : ctx.dir === "column" ? (s.width === "hug" || !ctx.stretch ? !fillsWidth : false) || (ctx.shrink && !fillsWidth && !ctx.stretch) : false);
    const tall = ctx.dir === null || (s.height !== undefined && resolveSize(this.tokens, s.height) !== undefined && typeof s.height !== "undefined" && s.height !== "hug" && s.height !== "fill") || (ctx.dir === "column" && expanded);

    let doc = this.core(el, { ...ctx, shrink, tall });
    const loop = m && "loop" in m && m.loop ? this.timing(m.loop.timing) : undefined;
    if (s.opacity !== undefined && s.opacity < 1) doc = call("Opacity", [["opacity", String(s.opacity)], ["child", doc]]);
    if (loop) {
      this.widgets.add("motion");
      doc = call(loopOf(el)?.effect === "float" ? "Floating" : "Pulse", [["timing", loop], ["child", doc]]);
    }
    const timing = m?.enter && m.enter.effect !== "countUp" ? this.timing(m.enter.timing) : undefined;
    if (m?.enter && timing) {
      this.widgets.add("motion");
      const delay = ctx.start + (m.enter.delay ?? 0);
      doc = call("Enter", [["effect", `EnterEffect.${m.enter.effect}`], ["timing", timing], delay ? ["delay", String(delay)] : null, ["child", doc]]);
    }
    const margin = this.insets(s.margin);
    if (margin) doc = call("Padding", [["padding", margin], ["child", doc]]);
    if (ctx.separator) {
      const line = s.borderWidth === undefined;
      const pad = setsTop(s.padding) ? undefined : ctx.separator;
      if (line) doc = call("Container", [pad ? ["padding", `EdgeInsets.only(top: ${pad})`] : null, ["decoration", "BoxDecoration(border: Border(top: BorderSide(color: c.border)))"], ["child", doc]]);
      else if (pad) doc = call("Padding", [["padding", `EdgeInsets.only(top: ${pad})`], ["child", doc]]);
    }
    if (capped) doc = call("SizedBox", [["width", "240"], ["child", doc]]);
    if (ctx.dir === "column") {
      if (ctx.stretch && (fixedWidth || s.width === "hug")) doc = call("Align", [["alignment", expanded ? "Alignment.topLeft" : "Alignment.centerLeft"], ["child", doc]]);
      else if (!ctx.stretch && fillsWidth && !ctx.endless) doc = call("SizedBox", [["width", "double.infinity"], ["child", doc]]);
    }
    if (expanded || loose) doc = call(expanded ? "Expanded" : "Flexible", [Math.round(along) > 1 ? ["flex", String(Math.round(along))] : null, ["child", doc]]);
    const notes = remarks(el);
    return typeof doc === "string" ? { call: "SizedBox", args: [["child", doc]], id: el.id, notes } : { ...doc, id: el.id, notes };
  }

  private core(el: Element, ctx: Ctx): Doc {
    if (isContainer(el)) return this.container(el, ctx);
    const keyArg = this.keyOf(el.id);
    const l = this.look(el);
    const use = (file: string, name: string, args: (Arg | null | undefined | false)[]) => (this.widgets.add(file), call(name, [keyArg, ...args]));
    const ink = this.color(el.style?.color);
    const inkArg: Arg | null = ink ? ["ink", ink] : null;
    const press = "motion" in el && el.motion && "press" in el.motion && el.motion.press ? this.timing(el.motion.press.timing) : undefined;
    const onTap = this.shop(el.id, "action" in el ? el.action : undefined) ?? ("action" in el ? this.tap(el.action, el.id) : undefined);
    const touch: (Arg | null)[] = [press ? ["press", press] : null, onTap ? ["onTap", onTap] : null];
    switch (el.type) {
      case "text": {
        if (el.content === "") return call("Container", [keyArg, ...((this.boxed({ ...l, color: l.color ?? "Colors.transparent" }, null) as { args: Arg[] }).args)]);
        const font = this.font(el.variant);
        const color = ink ?? (ctx.ink === "c.text" ? undefined : "c.text");
        const style: Arg | null = color ? ["style", `${font}.copyWith(color: ${color})`] : font === "AppText.body" ? null : ["style", font];
        const enter = el.motion?.enter;
        const timing = enter?.effect === "countUp" ? this.timing(enter.timing) : undefined;
        const text = timing
          ? (this.widgets.add("count_up"), call("CountUp", [[null, this.words(el.id, el.content)], keyArg, ["timing", timing], ctx.start + (enter!.delay ?? 0) ? ["delay", String(ctx.start + (enter!.delay ?? 0))] : null, style ?? ["style", font]]))
          : call("Text", [[null, this.words(el.id, el.content)], keyArg, style]);
        return this.boxed(l, text);
      }
      case "button": {
        const pick = this.choice(el.id);
        const variant: Arg | null = pick ? ["variant", `${pick.name} == ${pick.i} ? ButtonVariant.primary : ButtonVariant.${pick.c.off}`] : el.variant && el.variant !== "primary" ? ["variant", `ButtonVariant.${el.variant}`] : null;
        const next = pick && (pick.c.initial < 0 ? `${pick.name} == ${pick.i} ? -1 : ${pick.i}` : pick.i);
        const acts: (Arg | null)[] = pick ? [touch[0], ["onTap", `() => setState(() => ${pick.name} = ${next})`]] : this.live.composer?.send === el.id ? [touch[0], ["onTap", "send"]] : touch;
        return use("app_button", "AppButton", [["label", this.words(el.id, el.label)], variant, !!el.icon && ["icon", icon(el.icon)], inkArg, this.boxArg(l), ...acts]);
      }
      case "input": {
        const typed: Arg[] = this.live.finder?.inputs.includes(el.id) ? [["onChanged", "(text) => setState(() => query = text)"]] : this.live.composer?.input === el.id ? [["controller", "draft"], ["onSubmitted", "(_) => send()"]] : this.live.forms.inputs.has(el.id) || accountFields(this.online?.account).has(el.id) ? [["onChanged", `(text) => ${this.entry(el.id)} = text`]] : [];
        return use("app_input", "AppInput", [el.kind && el.kind !== "text" && ["kind", `InputKind.${el.kind}`], !!el.label && ["label", dartString(el.label)], !!el.placeholder && ["placeholder", dartString(el.placeholder)], ...typed, this.boxArg(l)]);
      }
      case "image": {
        const src = imageSrc(el.src);
        const follows = !this.item && !!this.live.sheet?.follows.has(el.id);
        const said = this.item ? undefined : this.online?.catalog?.parts.get(el.id);
        if (this.item || said) {
          const own = said ? `${this.read("catalog")}.src(${dartString(said.id)}${src ? `, ${dartString(src)}` : ""})` : "item.src";
          return use("app_picture", "AppPicture", [["src", own], ["alt", said ? `${this.read("catalog")}.alt(${dartString(said.id)}, ${dartString(el.alt)})` : "item.title"], el.fit === "contain" && ["fit", "BoxFit.contain"], inkArg, this.boxArg(l), ...touch]);
        }
        return use("app_picture", "AppPicture", [follows ? ["src", `sheet.src(${src ? dartString(src) : ""})`] : !!src && ["src", dartString(src)], ["alt", follows ? `sheet.alt(${dartString(el.alt)})` : dartString(el.alt)], el.fit === "contain" && ["fit", "BoxFit.contain"], inkArg, this.boxArg(l), ...touch]);
      }
      case "icon": {
        const size = resolveSize(this.tokens, el.size) ?? 24;
        const toggle = this.live.toggles.get(el.id);
        const send = this.live.composer?.send === el.id;
        const drawn = this.boxed(
          l,
          toggle
            ? use("app_toggle", "AppToggle", [[null, `ToggleKind.${toggle}`], ["label", dartString(el.role ?? el.name)], ["ink", ink ?? ctx.ink], size !== 24 && ["size", String(size)], press ? ["press", press] : null, (toggle === "heart" || toggle === "bookmark") && ["name", this.kept(el.id)]])
            : call("Icon", [[null, icon(el.name)], keyArg, ["size", String(size)], ["color", ink ?? ctx.ink]]),
        );
        // Étirée dans une colonne, une icône reste à gauche.
        const placed = ctx.dir === "column" && ctx.stretch && !ctx.shrink ? call("Align", [["alignment", "Alignment.centerLeft"], ["child", drawn]]) : drawn;
        return toggle ? placed : this.touchable(placed, send ? "send" : onTap, press, send ? "Envoyer" : this.live.cart?.edits.get(el.id)?.by === 0 ? "Retirer" : (el.role ?? el.name));
      }
      case "header": {
        const actions = (el.actions ?? []).map((a, i): Doc => {
          const toggle = headerToggle(el, i);
          if (toggle) {
            this.widgets.add("app_toggle");
            return call("HeaderAction.toggle", [[null, `ToggleKind.${toggle}`], [null, dartString(iconOf(a))], [null, this.kept(`${el.id}-${i}`)]]);
          }
          const name = typeof a === "string" ? a : a.icon;
          const tap = typeof a === "string" ? undefined : this.tap(a.action);
          return call("HeaderAction", [[null, icon(name)], [null, dartString(name)], tap ? [null, tap] : null]);
        });
        return use("app_header", "AppHeader", [["title", this.words(el.id, el.title)], el.back ? ["onBack", this.tap({ back: true })!] : null, actions.length > 0 && ["actions", { items: actions }], inkArg ?? (ctx.ink === "c.text" ? null : ["ink", ctx.ink]), this.boxArg(l)]);
      }
      case "tabbar": {
        const tabs = el.tabs.map((t): Doc => {
          const to = this.screen(t.action?.navigate);
          return call("AppTab", [[null, icon(t.icon)], [null, dartString(t.label)], to ? [null, `() => openTab(context, ${to})`] : null]);
        });
        return use("app_tab_bar", "AppTabBar", [el.active ? ["active", String(el.active)] : null, ["tabs", { items: tabs }], this.boxArg(l)]);
      }
      case "chart":
        return this.boxed({ ...l, height: l.height ?? (ctx.tall ? undefined : "190") }, use("chart", "Chart", [
          ["kind", `ChartKind.${el.kind}`], ["alt", dartString(el.alt)], ink ? ["color", ink] : null,
          ["data", { items: el.data.map((d) => call("ChartPoint", [[null, dartString(d.label)], [null, String(d.value)], this.color(d.color) ? [null, this.color(d.color)!] : null])) }],
        ]));
      case "table":
        return this.boxed(l, use("app_table", "AppTable", [["columns", { items: el.columns.map(dartString) }], ["rows", { items: el.rows.map((r) => ({ items: r.map(dartString) })) }], inkArg]));
      case "scene": {
        const vec = (v: readonly number[]) => `(${v.join(", ")})`;
        const objects = el.objects.map((o) => call("SceneObject", [[null, `Solid.${o.shape}`], ["size", vec(o.size)], o.position ? ["position", vec(o.position)] : null, o.rotation ? ["rotation", vec(o.rotation)] : null, ["color", this.color(o.color) ?? "c.primary"]]));
        return this.boxed({ ...l, height: l.height ?? (ctx.tall ? undefined : "220") }, use("scene", "Scene", [["alt", dartString(el.alt)], el.camera ? ["yaw", String(el.camera.yaw)] : null, el.camera ? ["pitch", String(el.camera.pitch)] : null, el.spin ? ["spin", "true"] : null, ["objects", { items: objects }]]));
      }
      case "drawing":
        return this.boxed(l, this.drawing(keyArg, el.alt, el.view, el.shapes.map((s) => this.shape(s)), !!l.height || ctx.tall));
      case "diagram": {
        const box = layoutDiagram(el);
        const drawn = this.drawing(keyArg, el.alt, box, this.diagram(el, box), !!l.height || ctx.tall);
        return this.boxed(l, l.height || ctx.tall ? drawn : call("Center", [["heightFactor", "1"], ["child", call("ConstrainedBox", [["constraints", `const BoxConstraints(maxWidth: ${num(box.width * 1.15)})`], ["child", drawn]])]]));
      }
      default:
        return "const SizedBox.shrink()";
    }
  }

  private touchable(child: Doc, onTap: string | undefined, press: string | undefined, label?: string): Doc {
    if (!onTap && !press) return child;
    this.widgets.add("motion");
    return call("Press", [label ? ["label", dartString(label)] : null, press ? ["press", press] : null, onTap ? ["onTap", onTap] : null, ["child", child]]);
  }

  private container(el: Container, ctx: Ctx): Doc {
    const row = el.type === "row";
    const l = this.look(el, el.type === "card" ? "c.surface" : undefined);
    const scroll = !!el.scroll;
    const filled = ctx.tall && !scroll;
    const kids = el.children;
    // Largeur prise au contenu et enfants étirés : il faut d'abord mesurer le plus large.
    const wanted = el.align ?? "stretch";
    const measure = !row && ctx.shrink && wanted === "stretch" && kids.some(boxy) && !kids.some(hungry);
    const stretch = !row && wanted === "stretch" && (!ctx.shrink || measure || kids.some(hungry));
    const gap = this.size(el.gap);
    const stagger = el.motion?.stagger ?? 0;
    const separator = el.type === "list" ? (gap ?? "8") : undefined;
    const inside: Ctx = {
      dir: row ? "row" : "column",
      stretch,
      shrink: row ? ctx.shrink : !stretch,
      tall: !row && filled,
      endless: row && scroll,
      ink: this.color(el.style?.color) ?? ctx.ink,
      start: 0,
    };
    // Une ligne ne coupe pas ses textes toute seule : celui qui peut être long devient souple.
    const shares = (k: Element) => row && !scroll && (!!k.style?.flex || k.style?.width === "fill");
    const longest = row && !scroll && !kids.some(shares) ? kids.reduce<Element | null>((a, k) => (reach(k) > Math.max(12, a ? reach(a) : 0) ? k : a), null) : null;
    const tightRow = row && (l.height !== undefined || filled);
    const even = row && wanted === "stretch" && !tightRow && kids.length > 1 && kids.some(boxy);
    const cards = this.grid?.id === el.id;
    const children = kids.map((k, i): Doc => {
      if (cards) this.inRow = true;
      let d = this.element(k, { ...inside, start: stagger * i, ...(i && separator ? { separator } : {}) });
      if (typeof d === "string" || !("args" in d)) return d;
      const wrap = (name: string, args: Arg[] = []): Doc => {
        const { id, notes, ...bare } = d as Extract<Doc, { args: Arg[] }>;
        return { call: name, args: [...args, ["child", bare]], id, notes };
      };
      const height = k.style?.height !== undefined && resolveSize(this.tokens, k.style.height) !== undefined;
      if (row && (even || (tightRow && wanted === "stretch")) && height && !shares(k)) d = wrap("Align", [["alignment", "Alignment.topCenter"], ["widthFactor", "1"]]);
      if (row && !scroll && !shares(k) && (hungry(k) || (k === longest && !kids.some(hungry)))) d = wrap("Flexible");
      const names = this.live.hides.get(k.id);
      const has = this.live.cart?.lines.has(k.id) ? `cart.has(${dartString(k.id)})` : undefined;
      const chosen = this.chosen(k.id);
      const sold = this.item ? undefined : this.online?.catalog?.cards.get(k.id);
      const there = sold === undefined ? undefined : `${this.read("catalog")}.has(${dartString(sold)})`;
      if (this.item || (!names && !has && !chosen && !there)) return d;
      // Une liste reste tant qu'une ligne ajoutée s'y montre.
      const more = this.live.keepsList(k.id).map((form) => ` || ${this.lines(form)}.lines.isNotEmpty`).join("");
      const found = names && `found.shows(const [${names.map(dartString).join(", ")}])`;
      const shown = found && more ? `(${found}${more})` : found;
      return { ...(d as Extract<Doc, { call: string }>), when: [there, has, chosen, shown].filter(Boolean).join(" && ") };
    });
    if (cards) {
      this.inRow = false;
      // La même carte, une fois par article de la rangée ; ce qui manque reste vide.
      const { size } = this.grid!;
      const [card] = children;
      children.splice(0, children.length, typeof card === "string" ? card : { ...bare(card), when: "for (final item in row)" });
      if (size > 1) children.push({ call: "Spacer", args: size > 2 ? [["flex", `${size} - row.length`]] : [], when: `row.length < ${size}` });
    }
    /** Pose des éléments de plus après celui-ci. */
    const after = (id: string, ...more: Doc[]) => {
      const last = children.findIndex((d) => (d as { id?: string }).id === id);
      if (last >= 0) children.splice(last + 1, 0, ...more);
    };
    const { more, orders } = (!this.item && this.online?.catalog) || {};
    const drawnLast = (id: string) => kids.some((k) => k.id === id);
    const line = (id: string): Ctx => ({ ...inside, ...(kids[0].id !== id && separator ? { separator } : {}) });
    if (more && drawnLast(more.row?.id ?? more.card)) {
      const model = kids.find((k) => k.id === (more.row?.id ?? more.card))!;
      const card = more.row && isContainer(model) ? { ...model, children: model.children.map(() => model.children.find((k) => k.id === more.card)!) } : model;
      after(model.id, this.each(card, line(model.id), more, "added"));
    }
    if (orders && drawnLast(orders.last)) {
      this.widgets.add("no_orders");
      const model = kids.find((k) => k.id === orders.first.card) ?? kids.find((k) => k.id === orders.last)!;
      after(orders.last, this.each(model, line(model.id), { ...orders.first, row: undefined }, `${this.read("account")}.orders`), { call: "NoOrders", args: [] });
    }
    const { finder, composer } = this.live;
    const at = kids.findIndex((k) => k.id === (finder?.before ?? finder?.after));
    if (finder && at >= 0) children.splice(finder.before === undefined ? at + 1 : at, 0, this.results());
    const lastLine = children.findIndex((_, i) => children.length && !!this.live.cart?.after && (children[i] as { id?: string }).id === this.live.cart.after);
    if (lastLine >= 0) {
      this.widgets.add("cart_lines");
      children.splice(lastLine + 1, 0, { call: "CartLines", args: [], id: this.live.cart!.after });
    }
    for (const r of this.live.forms.receivers) {
      const last = r.into === el.id ? children.findIndex((d) => (d as { id?: string }).id === r.after) : -1;
      if (last < 0) continue;
      this.widgets.add("added_lines");
      children.splice(last + 1, 0, { call: "AddedLines", args: [[null, this.lines(r.form)], ...(r.opens ? [["onOpen", `(article) => open(context, ${this.screen(r.opens.navigate, "article")}${r.opens.transition && r.opens.transition !== "push" ? `, Transition.${r.opens.transition}` : ""})`] as Arg] : [])], id: r.after });
    }
    if (composer?.into === el.id) {
      this.widgets.add("sent");
      children.push({ call: "Sent", args: [[null, "messages"]], id: composer.input, when: "messages.isNotEmpty" });
    }
    const cross = row
      ? wanted === "stretch" ? (even || tightRow ? "stretch" : "start") : wanted
      : stretch ? "stretch" : wanted === "stretch" ? "start" : wanted;
    const keyArg = this.keyOf(el.id);
    let doc = call(row ? "Row" : "Column", [
      keyArg,
      (row ? ctx.shrink || scroll : !filled) && ["mainAxisSize", "MainAxisSize.min"],
      el.justify && el.justify !== "start" && ["mainAxisAlignment", `MainAxisAlignment.${{ center: "center", end: "end", between: "spaceBetween", around: "spaceAround" }[el.justify]}`],
      cross !== "center" && ["crossAxisAlignment", `CrossAxisAlignment.${cross}`],
      gap && resolveSize(this.tokens, el.gap) ? ["spacing", gap] : null,
      ["children", { items: children }],
    ]);
    if (even) doc = call("IntrinsicHeight", [["child", doc]]);
    if (measure) doc = call("IntrinsicWidth", [["child", doc]]);
    if (scroll) {
      doc = call("SingleChildScrollView", [row && ["scrollDirection", "Axis.horizontal"], l.padding ? ["padding", l.padding] : null, ["child", doc]]);
      delete l.padding;
    } else if (ctx.dir === null && !scrolls(el)) {
      // Écran fixe : il remplit le téléphone, et défile seulement sur un plus petit.
      if (l.padding) doc = call("Padding", [["padding", l.padding], ["child", doc]]);
      delete l.padding;
      doc = call("CustomScrollView", [["slivers", { items: [call("SliverFillRemaining", [["hasScrollBody", "false"], ["child", doc]])] }]]);
    }
    doc = this.boxed(l, doc);
    if (this.online?.account?.photo === el.id) {
      this.widgets.add("profile_photo");
      doc = call("ProfilePhoto", [l.radius ? ["radius", l.radius] : null, ["child", doc]]);
    }
    const press = el.motion?.press ? this.timing(el.motion.press.timing) : undefined;
    const pick = this.choice(el.id);
    return this.touchable(doc, pick ? `() => setState(() => ${pick.name} = ${pick.i})` : this.tap(el.action, el.id), press);
  }

  /* Dessins : des formes SVG, dont les couleurs suivent le thème. */

  private drawing(keyArg: Arg, alt: string, view: { width: number; height: number }, shapes: string[], fixed: boolean): Doc {
    this.widgets.add("drawing");
    const doc = call("Drawing", [keyArg, ["alt", dartString(alt)], ["width", num(view.width)], ["height", num(view.height)], ["shapes", { items: shapes }]]);
    return fixed ? call("Center", [["child", doc]]) : doc;
  }
  private svg(tag: string, attrs: Record<string, string | number | undefined>, text?: string): string {
    const xml = (s: string) => dartString(s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")).slice(1, -1);
    const list = Object.entries(attrs).flatMap(([k, v]) => (v === undefined ? [] : [`${k}="${typeof v === "number" ? num(v) : v.startsWith("${") ? v : xml(v)}"`]));
    return `'<${[tag, ...list].join(" ")}${text === undefined ? "/>" : `>${xml(text)}</${tag}>`}'`;
  }
  private paint(ref: string | undefined, fallback: string): string {
    const c = this.color(ref) ?? fallback;
    // Une couleur fixe reste écrite telle quelle.
    return c.startsWith("c.") ? `\${svgColor(${c})}` : ref?.startsWith("#") ? ref : c;
  }
  private shape(s: Shape): string {
    const line = s.shape === "line";
    const none = line || (s.fill === undefined && s.stroke !== undefined);
    const stroked = s.stroke !== undefined || line;
    const look = {
      fill: s.shape === "text" ? this.paint(s.fill, "c.text") : none ? "none" : this.paint(s.fill, "#9CA3AF"),
      stroke: stroked ? this.paint(s.stroke ?? s.fill, "#6B7280") : undefined,
      "stroke-width": s.strokeWidth ?? (stroked ? 2 : undefined),
      "stroke-linejoin": stroked ? "round" : undefined,
      "stroke-linecap": stroked ? "round" : undefined,
      opacity: s.opacity,
    };
    const points = (list: readonly (readonly number[])[]) => list.map((p) => p.map(num).join(",")).join(" ");
    switch (s.shape) {
      case "rect":
        return this.svg("rect", { x: s.x, y: s.y, width: s.width, height: s.height, rx: s.radius, ...look });
      case "ellipse":
        return this.svg("ellipse", { cx: s.cx, cy: s.cy, rx: s.rx, ry: s.ry, ...look });
      case "line":
        return this.svg("polyline", { points: points(s.points), ...look });
      case "polygon":
        return this.svg("polygon", { points: points(s.points), ...look });
      case "path":
        return this.svg("path", { d: s.d.replace(/\s+/g, " "), ...look });
      case "text":
        return this.svg("text", { x: s.x, y: s.y, "font-size": s.size, "text-anchor": s.anchor, ...look }, s.text);
    }
  }
  private diagram(el: ElementOf<"diagram">, box: ReturnType<typeof layoutDiagram>): string[] {
    const [muted, surface, ink] = ["c.muted", "c.surface", "c.text"].map((x) => this.paint(undefined, x));
    const main = this.color(el.style?.color) ? el.style!.color : undefined;
    const points = (list: [number, number][]) => list.map((p) => p.map(num).join(",")).join(" ");
    return [
      ...box.links.flatMap((l) => [this.svg("path", { d: l.d.replace(/-?\d+\.\d+/g, (x) => num(Number(x))), fill: "none", stroke: muted, "stroke-width": 1.5 }), this.svg("polygon", { points: points(l.arrow), fill: muted })]),
      ...box.nodes.flatMap(({ node, x, y, w, h, lines }) => {
        const look = { fill: surface, stroke: this.paint(node.color ?? main, "c.primary"), "stroke-width": 1.5 };
        return [
          node.shape === "diamond"
            ? this.svg("polygon", { points: points([[x, y - h / 2], [x + w / 2, y], [x, y + h / 2], [x - w / 2, y]]), ...look })
            : this.svg("rect", { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: node.shape === "pill" ? h / 2 : 8, ...look }),
          ...lines.map((t, i) => this.svg("text", { x, y: y + (i - (lines.length - 1) / 2) * 17 + 4.5, "font-size": NODE_FONT, "text-anchor": "middle", fill: ink }, t)),
        ];
      }),
      // Le nom d'un lien, sur un fond qui coupe le trait.
      ...box.links.flatMap((l) => (l.label ? [{ stroke: surface, "stroke-width": 4, fill: surface }, { fill: muted }].map((look) => this.svg("text", { x: l.label!.x, y: l.label!.y + 4, "font-size": 11, "text-anchor": "middle", ...look }, l.label!.text)) : [])),
    ];
  }

  file(path: string, name: string, screen: Screen, brightness: Screen["theme"], states: { kind: string; name: string; file: string }[]): CodeFile {
    const root = this.element(withMarks(screen.root, this.live.choices), { dir: null, stretch: true, shrink: false, tall: true, endless: false, ink: "c.text", start: 0 });
    const { fields, methods, before } = this.state();
    // Ce qui se calcule avec les articles de la base se recalcule quand ils arrivent.
    const fresh = this.reads.has("catalog") || (!!this.live.sheet && !!this.online?.catalog);
    const inner = fresh && before.length > 0;
    const body: Line[] = inner
      ? [{ text: "builder: (context, c) {" }, ...indent(before), ...indent(print(root, screen.root.id, WIDTH - 8, "return ", ";")), { text: "}," }]
      : print(root, screen.root.id, WIDTH - 6, "builder: (context, c) => ", ",");
    const lives = fields.length > 0;
    const { adds, keeps, quotes, receivers } = this.live.forms;
    const follows = !!this.live.cart || !!this.live.composer || quotes.size > 0 || receivers.length > 0 || this.reads.size > 0 || fresh;
    const notes = remarks(screen.root).map((n): Line => ({ text: `// ${n}`, id: screen.root.id }));
    const line = (text: string): Line => ({ text });
    const files = [
      ...(this.navigates ? ["../navigation.dart"] : []),
      ...(body.some((l) => /\bApp(Space|Radius|Text|Motion)\./.test(l.text)) ? ["../theme.dart"] : []),
      ...(this.live.finder ? ["../search.dart"] : []),
      ...(adds.size || receivers.length ? ["../added.dart"] : []),
      ...(keeps.size || quotes.size || readsKept(this.live.forms) ? ["../answers.dart"] : []),
      ...(this.live.sheet ? ["../article.dart"] : []),
      ...(this.live.cart ? ["../cart.dart"] : []),
      ...[...this.reads].map((f) => `../${f}.dart`),
      ...(follows ? ["../saved.dart"] : []),
      ...["app_screen", ...this.widgets].map((w) => `../widgets/${w}.dart`),
      ...[...this.screens].filter((f) => `lib/screens/${f}.dart` !== path).map((f) => `${f}.dart`),
      ...states.map((s) => `${s.file}.dart`),
    ].sort();
    return fromLines(
      path,
      [
        line("import 'package:material_ui/material_ui.dart';"),
        line(""),
        ...files.map((f) => line(`import '${f}';`)),
        line(""),
        line(`/// Écran « ${comment(screen.name)} », dessiné dans WordMobile.`),
        line(`class ${name} extends ${lives ? "StatefulWidget" : "StatelessWidget"} {`),
        line(`  const ${name}({super.key${this.live.sheet ? `, this.article = ${dartString(this.live.sheet.drawn.id)}` : ""}${states.length ? ", this.status = ScreenStatus.ready" : ""}});`),
        line(""),
        ...(this.live.sheet ? [line("  /// Article dont la fiche s'ouvre."), line("  final String article;"), line("")] : []),
        ...(states.length ? [line("  final ScreenStatus status;"), line("")] : []),
        ...(lives ? [line("  @override"), line(`  State<${name}> createState() => _${name}State();`), line("}"), line(""), line(`class _${name}State extends State<${name}> {`), ...indent(fields), line(""), ...(methods.length ? [...indent(methods), line("")] : [])] : []),
        line("  @override"),
        line("  Widget build(BuildContext context) {"),
        ...states.map((s) => line(`    if (${lives ? "widget." : ""}status == ScreenStatus.${s.kind}) return const ${s.name}();`)),
        ...(inner ? [] : indent(before, 4)),
        ...indent(notes, 4),
        line("    return AppScreen("),
        ...(brightness ? [line(`      brightness: Brightness.${brightness},`)] : []),
        ...(follows ? [line("      follows: saved,")] : []),
        ...indent(body, 6),
        line("    );"),
        line("  }"),
        line("}"),
      ],
      screen.id,
    );
  }
  used(): Set<string> {
    return this.widgets;
  }
}

/* ---------- Thème ---------- */

const CURVES = { linear: "Curves.linear", "ease-in": "Curves.easeIn", "ease-out": "Curves.easeOut", "ease-in-out": "Curves.easeInOut", spring: "Curves.easeOutBack" };

function themeFile(tokens: Tokens, names: ThemeNames): string {
  const t = fullTheme(tokens);
  const google = googleFont(t.family);
  const dark = new Map(t.dark);
  const colors = t.light.map(([k]) => names.color.of(k));
  const scheme = (pick: (k: string, v: string) => string) => t.light.map(([k, v]) => `    ${names.color.of(k)}: ${hexColor(pick(k, v))},`);
  const body = t.fonts.find(([n]) => n === "body")![1];
  const font = (name: string, f: { size: number; weight: number; lineHeight: number }) => `  static TextStyle get ${name} => _font(${f.size}, FontWeight.w${google ? google.weight(f.weight) : f.weight}, ${f.lineHeight});`;
  return [
    ...(google ? ["import 'package:google_fonts/google_fonts.dart';"] : []),
    "import 'package:material_ui/material_ui.dart';",
    "",
    "// Le thème du design : changez-le dans WordMobile, onglet Thème.",
    "",
    "class AppColors {",
    "  const AppColors({",
    ...colors.map((n) => `    required this.${n},`),
    "  });",
    "",
    ...colors.map((n) => `  final Color ${n};`),
    "",
    "  static const light = AppColors(",
    ...scheme((_, v) => v),
    "  );",
    "",
    "  static const dark = AppColors(",
    ...scheme((k, v) => dark.get(k) ?? v),
    "  );",
    "",
    "  static AppColors of(BuildContext context) =>",
    "      Theme.of(context).brightness == Brightness.dark ? dark : light;",
    "}",
    "",
    "abstract final class AppSpace {",
    ...t.space.map((v, i) => `  static const s${i} = ${v}.0;`.replace(/(\.\d+)\.0;/, "$1;")),
    "}",
    "",
    "abstract final class AppRadius {",
    ...t.radius.map(([k, v]) => `  static const ${names.radius.of(k)} = ${Number.isInteger(v) ? `${v}.0` : v};`),
    "}",
    "",
    "abstract final class AppText {",
    ...(google
      ? [
          "  /// Télécharge la police au premier lancement ; coupé dans les tests.",
          "  static bool download = true;",
          "",
          "  static TextStyle _font(double size, FontWeight weight, double lineHeight) {",
          "    final style = TextStyle(",
          `      fontFamily: '${google.family}',`,
          "      fontSize: size,",
          "      fontWeight: weight,",
          "      height: lineHeight / size,",
          "      leadingDistribution: TextLeadingDistribution.even,",
          "      letterSpacing: 0,",
          "    );",
          "    return download",
          `        ? GoogleFonts.getFont('${google.family}', textStyle: style)`,
          "        : style;",
          "  }",
        ]
      : [
          `  // La police « ${comment(t.family)} » n'est pas fournie : celle du téléphone est utilisée.`,
          "  static bool download = false;",
          "",
          "  static TextStyle _font(double size, FontWeight weight, double lineHeight) =>",
          "      TextStyle(",
          "        fontSize: size,",
          "        fontWeight: weight,",
          "        height: lineHeight / size,",
          "        leadingDistribution: TextLeadingDistribution.even,",
          "        letterSpacing: 0,",
          "      );",
        ]),
    "",
    ...t.fonts.map(([n, f]) => font(names.font.of(n), f)),
    font("button", { ...body, weight: 600 }),
    "}",
    "",
    "class MotionToken {",
    "  const MotionToken(this.duration, this.curve);",
    "",
    "  final Duration duration;",
    "  final Curve curve;",
    "}",
    "",
    "/// Rythmes des animations.",
    "abstract final class AppMotion {",
    ...t.motion.flatMap(([k, m]) => [`  static const ${names.motion.of(k)} = MotionToken(`, `    Duration(milliseconds: ${m.duration}),`, `    ${CURVES[m.easing]},`, "  );"]),
    "}",
    "",
    "ThemeData appTheme(Brightness brightness) {",
    "  final c = brightness == Brightness.dark ? AppColors.dark : AppColors.light;",
    "  return ThemeData(",
    "    brightness: brightness,",
    "    scaffoldBackgroundColor: c.background,",
    "    colorScheme: ColorScheme.fromSeed(",
    "      seedColor: c.primary,",
    "      brightness: brightness,",
    "      primary: c.primary,",
    "      onPrimary: c.onPrimary,",
    "      surface: c.surface,",
    "      onSurface: c.text,",
    "    ),",
    "  );",
    "}",
    "",
  ].join("\n");
}

/* ---------- Articles et panier ---------- */

/** Les fiches, celles des lignes ajoutées par un formulaire comprises. */
const withLines = (kit: string): string => kit.replace("_find(String id) => articles[id];", "_find(String id) => articles[id] ?? addedArticle(id);").replace(/(catalog\.article\(id(?:, account\.orders)?\));/, "$1 ?? addedArticle(id);").replace("import 'articles.dart';", "import 'added_article.dart';\n$&");

const articlesFile = (list: Article[], catalog: Catalog | null = null): string =>
  [
    "import 'article.dart';",
    "",
    ...(catalog ? ["/// Les articles dessinés, en attendant ceux de la base. `row` : leur identifiant", "/// dans la table `articles` ; `order` : une commande d'exemple."] : ["/// Les articles que les écrans montrent. Remplacez-les par vos données."]),
    "const articles = <String, Article>{",
    ...list.flatMap((a) => {
      const src = imageSrc(a.image?.src);
      return [
        `  ${dartString(a.id)}: Article(`,
        `    ${dartString(a.title)},`,
        `    ${dartString(a.price)},`,
        ...(a.initials ? [`    initials: ${dartString(a.initials)},`] : []),
        ...(a.detail ? [`    detail: ${dartString(a.detail)},`] : []),
        ...(src ? [`    src: ${dartString(src)},`] : []),
        ...(a.image ? [`    alt: ${dartString(a.image.alt)},`] : []),
        ...(catalog?.rows.has(a.id) ? [`    row: ${dartString(catalog.rows.get(a.id)!)},`] : []),
        ...(catalog?.papers.has(a.id) ? ["    order: true,"] : []),
        "  ),",
      ];
    }),
    "};",
    "",
  ].join("\n");

const cartFile = (lines: CartLine[], fees?: number): string =>
  [
    "import 'cart.dart';",
    "",
    ...(fees === undefined
      ? ["/// Le panier dessiné, à la première ouverture."]
      : ["/// Le panier dessiné. Avec un serveur, il commence vide ; ces lignes ne servent", "/// qu'à compter les totaux."]),
    "const drawn = <CartLine>[",
    ...lines.map((l) => `  CartLine(${dartString(l.id)}, ${dartString(l.title)}, ${dartString(l.price)}, ${l.quantity}${l.option ? `, ${dartString(l.option)}` : ""}),`),
    "];",
    ...(fees === undefined ? [] : ["", "/// Ce que le total compte en plus des articles (livraison, service). Le serveur", "/// a le même montant, table `fees`.", `const fees = ${Number.isInteger(fees) ? `${fees}.0` : fees};`]),
    "",
  ].join("\n");

/** Les fiches, celles des commandes du client comprises. */
const withOrders = (kit: string): string => kit.replace("import 'articles.dart';", "import 'account.dart';\n$&").replace("_find(String id) => catalog.article(id)", "_find(String id) =>\n      catalog.article(id, account.orders)");
/** Le même panier, au nom et au prix de la base. */
const onlineCart = (kit: string): string =>
  kit
    .replace("import 'cart_items.dart';", "$&\nimport 'catalog.dart';")
    .replace("  CartLine times(int quantity)", "  /// Au nom et au prix du moment.\n  CartLine get now {\n    final (:title, :price) = catalog.line(this.title, this.price);\n    return CartLine(id, title, price, quantity, option);\n  }\n\n$&")
    .replace("      l.times(switch", "      l.now.times(switch")
    .replace("    ...added,\n  ];", "    for (final l in added) l.now,\n  ];");

/** Avec un serveur, un vrai client commence avec un panier vide. */
const emptyCart = (kit: string): string =>
  kit
    .replace("import 'saved.dart';", "$&\nimport 'server.dart';")
    .replace("        _ => l.quantity,\n", "        // Avec un serveur, un vrai client commence avec un panier vide.\n        _ => online ? 0 : l.quantity,\n");

/* ---------- Projet ---------- */

export function flutterProject(design: Design, only?: string): GeneratedProject {
  const { pages, statesOf } = splitScreens(design);
  const slug = projectSlug(design).replace(/-/g, "_");
  const names = new ThemeNames(fullTheme(design.tokens));
  const classes = new Names(pascal, "Page");
  const routes = new Map(
    pages.map((s) => {
      const name = classes.of(s.id);
      return [s.id, { name: `${name}Screen`, file: `${snake(name)}_screen` }];
    }),
  );
  const online = onlineOf(design);
  const used = new Set<string>(["app_screen"]);
  const screens = pages.flatMap((page): CodeFile[] => {
    const { name, file } = routes.get(page.id)!;
    const seen = new Set<string>();
    const states = statesOf(page.id).flatMap((s) => {
      const kind = s.state!.kind;
      if (seen.has(kind)) return [];
      seen.add(kind);
      return [{ kind, name: `${name}${STATE_WORD[kind]}`, file: `${file}_${kind}`, screen: s }];
    });
    const write = (path: string, cls: string, screen: Screen, own: typeof states): CodeFile => {
      if (only !== undefined && screen.id !== only) return { path: "", content: "" };
      const w = new ScreenWriter(design.tokens, names, routes, liveOf(design, screen), screen, online?.of(screen.id) ?? null);
      const out = w.file(`lib/screens/${path}.dart`, cls, screen, page.theme, own);
      w.used().forEach((u) => used.add(u));
      return out;
    };
    return [write(file, name, page, states), ...states.map((s) => write(s.file, s.name, s.screen, []))];
  });
  if (used.has("app_header")) used.add("app_toggle");
  if (used.has("app_picture")) used.add("photo_drawing");
  if (["app_button", "app_picture", "app_toggle"].some((w) => used.has(w))) used.add("motion");
  if (["app_button", "app_input", "app_picture", "app_header", "app_tab_bar"].some((w) => used.has(w))) used.add("box_style");
  const cart = cartIn(design);
  const { all, sheets } = articlesIn(design);
  const { adds, answers, opened } = formUse(design);
  const saves = !!cart || used.has("app_toggle") || used.has("sent") || adds || answers || !!online?.catalog || !!online?.accounts;

  const [catalog, accounts] = [online?.catalog ?? null, online?.accounts ?? null];
  const orders = !!online && !!cart;
  const server = orders || !!catalog || !!accounts;
  const reads = [...(catalog ? ["refreshCatalog"] : []), ...(accounts ? ["refreshAccount"] : []), ...(orders ? ["checkPayment"] : [])];

  const first = routes.get(pages[0].id)!;
  const main = `import 'package:material_ui/material_ui.dart';

${accounts ? "import 'account.dart';\n" : ""}${catalog ? "import 'catalog.dart';\n" : ""}${orders ? "import 'orders.dart';\n" : ""}${saves ? "import 'saved.dart';\n" : ""}import 'screens/${first.file}.dart';
${server ? "import 'server.dart';\n" : ""}import 'theme.dart';

${saves ? `Future<void> main() async {\n  WidgetsFlutterBinding.ensureInitialized();\n  await saved.restore();\n${accounts ? "  await restoreSession();\n" : ""}  runApp(const App());\n${server ? `  // Ce qui vient du serveur, à l'ouverture et à chaque retour dans l'application.\n  refreshers.addAll([${reads.join(", ")}]);\n  AppLifecycleListener(onResume: refresh);\n  refresh();\n` : ""}}` : "void main() => runApp(const App());"}

class App extends StatelessWidget {
  const App({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: ${dartString(design.project)},
      debugShowCheckedModeBanner: false,
${server ? "      navigatorKey: navigatorKey,\n" : ""}      theme: appTheme(Brightness.light),
      darkTheme: appTheme(Brightness.dark),
      home: const ${first.name}(),
    );
  }
}
`;
  const test = `import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:${slug}/main.dart';
import 'package:${slug}/theme.dart';

void main() {
  testWidgets("l'application s'ouvre", (tester) async {
    AppText.download = false;
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    // La police des tests est deux fois plus large qu'une vraie police.
    tester.platformDispatcher.textScaleFactorTestValue = 0.5;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(const App());
    await tester.pump(const Duration(seconds: 5));
    expect(find.byType(Scaffold), findsOneWidget);
  });
}
`;
  // Un paquet dont rien ne se sert n'est pas demandé.
  const pubspec = KIT["pubspec.kit.yaml"]
    .replace(/^name: .*$/m, `name: ${slug}`)
    .replace(/^description: .*$/m, `description: ${JSON.stringify(`${comment(design.project)}, écrit par WordMobile.`)}`)
    .replace(/^ {2}http: .*\n/m, server ? "$&" : "")
    .replace(/^ {2}image_picker: .*\n/m, used.has("profile_photo") ? "$&" : "")
    .replace(/^ {2}flutter_secure_storage: .*\n/m, accounts ? "$&" : "")
    .replace(/^ {2}url_launcher: .*\n/m, orders ? "$&" : "")
    .replace(/^ {2}flutter_svg: .*\n/m, used.has("drawing") || used.has("photo_drawing") ? "$&" : "")
    .replace(/^ {2}shared_preferences: .*\n/m, saves ? "$&" : "")
    .replace(/^ {2}google_fonts: .*\n/m, googleFont(design.tokens.font.family) ? "$&" : "")
    .replace(/ {2}uses-material-design: true\n/, placedPhotos(design).size ? "$&\n  assets:\n    - photos/\n" : "$&");
  const run = ["flutter create --platforms=android,ios .", "flutter run"];
  const file = (path: string, content: string): CodeFile => ({ path, content });
  return {
    target: "flutter",
    slug,
    run,
    files: [
      ...screens,
      file("lib/main.dart", main),
      file("lib/theme.dart", themeFile(design.tokens, names)),
      file("lib/navigation.dart", KIT["lib/navigation.dart"]),
      ...(used.has("app_picture") ? [file("lib/photos.dart", dartPhotos(design))] : []),
      ...(saves ? [file("lib/saved.dart", KIT["lib/saved.dart"])] : []),
      ...(adds ? [file("lib/added.dart", KIT["lib/added.dart"])] : []),
      ...(answers ? [file("lib/answers.dart", KIT["lib/answers.dart"])] : []),
      ...(cart || sheets.size || answers || accounts ? [file("lib/money.dart", KIT["lib/money.dart"])] : []),
      ...(sheets.size ? [file("lib/article.dart", (opened ? withLines : String)(!catalog ? KIT["lib/article.dart"] : accounts ? withOrders(KIT["lib/article.online.dart"]) : KIT["lib/article.online.dart"])), ...(opened ? [file("lib/added_article.dart", KIT["lib/added_article.dart"])] : []), file("lib/articles.dart", articlesFile([...all.values()], catalog))] : []),
      ...(cart ? [file("lib/cart.dart", online ? emptyCart(catalog ? onlineCart(KIT["lib/cart.dart"]) : KIT["lib/cart.dart"]) : KIT["lib/cart.dart"]), file("lib/cart_items.dart", cartFile(cart.lines, online ? cart.fees : undefined))] : []),
      ...(server ? [file("lib/server.dart", KIT["lib/server.dart"])] : []),
      ...(catalog ? [file("lib/catalog.dart", KIT["lib/catalog.dart"])] : []),
      ...(accounts ? [file("lib/account.dart", KIT["lib/account.dart"])] : []),
      ...(orders ? [file("lib/orders.dart", KIT["lib/orders.dart"])] : []),
      ...(used.has("search_results") ? [file("lib/search.dart", KIT["lib/search.dart"])] : []),
      ...[...used].sort().map((w) => file(`lib/widgets/${w}.dart`, KIT[`lib/widgets/${w}.dart`])),
      file("test/widget_test.dart", test),
      ...photoFiles(design),
      file("pubspec.yaml", pubspec),
      file("analysis_options.yaml", KIT["analysis_options.kit.yaml"]),
      file(".gitignore", KIT["gitignore"]),
      file("README.md", readme(design, run, server)),
    ],
  };
}

function readme(design: Design, run: string[], server: boolean): string {
  return `# ${comment(design.project)}

Application Flutter, écrite par WordMobile à partir du design.

## La lancer

\`\`\`sh
${run.join("\n")}
\`\`\`

La première commande ajoute les dossiers \`android\` et \`ios\` et ne touche pas
au code ; elle ne sert qu'une fois.
${server ? "\nPour travailler avec la base de données, donnez l'adresse du serveur :\n\n```sh\nflutter run --dart-define=API_URL=https://votre-serveur\n```\n\nSans elle, l'application marche seule, avec ce qui est dessiné. Le serveur et sa\nmise en ligne sont expliqués dans `server/README.md`.\n" : ""}
## Où est quoi

- \`lib/screens\` : un fichier par écran du design. La \`Key\` d'un élément est son
  identifiant dans WordMobile.
- \`lib/theme.dart\` : couleurs, espaces, arrondis, polices, rythmes.
- \`lib/widgets\` : bouton, champ, barre d'onglets, graphique...
- \`lib/navigation.dart\` : le passage d'un écran à l'autre.
- \`lib/saved.dart\` : ce qui reste sur le téléphone (favoris, messages, panier, formulaires).
${server ? "- `lib/server.dart` : les demandes au serveur. Les articles de la base sont dans\n  `lib/catalog.dart`, les clients dans `lib/account.dart`, les commandes et le\n  paiement dans `lib/orders.dart`.\n" : ""}- \`lib/search.dart\` : ce que font les barres de recherche et les filtres. Chaque
  écran leur donne ses textes ; remplacez-les par vos données.

Un écran qui a des états les montre avec \`status\`, par exemple
\`const AccueilScreen(status: ScreenStatus.loading)\` pendant que les données
arrivent.
`;
}
