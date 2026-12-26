/** Design → projet React Native (Expo) complet. Voir docs/41-code-en-direct.md. */
import type { Action, Shape } from "@wordmobile/schema";
import { headerToggle, type Choice, withMarks } from "../model/behavior";
import { articlesIn, type Article } from "../model/article";
import { cartIn, savedName, type CartLine } from "../model/cart";
import { readsKept, type Source } from "../model/form";
import { layoutDiagram, NODE_FONT } from "../model/diagram";
import { resolveColor, resolveFont, resolveSize } from "../model/tokens";
import { iconOf } from "../model/links";
import { loopOf, resolveMotion } from "../model/motion";
import { walk } from "../model/tree";
import { isContainer, type Container, type Design, type Element, type ElementOf, type Screen, type Tokens } from "../model/types";
import {
  camel, comment, fromLines, fullTheme, googleFont, indent, formUse, liveOf, Names, pascal, photoFiles, projectSlug, remarks, setsTop, sides, splitScreens, STATE_WORD, tsString, imageSrc,
  type CodeFile, type Dir, type GeneratedProject, type Line, type Live,
} from "./common";
import { accountsIn, type ScreenAccount } from "../model/account";
import { catalogOf, partOf, type Catalog, type More, type ScreenCatalog } from "./catalog";
import { reactNativeKit as KIT } from "./kits";
import { tsPhotos } from "./photos";
import { accountFields, laterOf } from "./online";
import { PAPER } from "./server";

/* ---------- Références aux tokens ---------- */

const plain = /^[A-Za-z_$][\w$]*$/;
const key = (k: string) => (plain.test(k) ? k : tsString(k));
const member = (o: string, k: string) => (plain.test(k) ? `${o}.${k}` : `${o}[${tsString(k)}]`);

/** Icônes du design → Feather, plus les couverts (`utensils`, voir Icon.food.tsx) ; les autres noms sont transmis tels quels. */
const FEATHER: Record<string, string> = {
  profile: "user", account: "user", cart: "shopping-cart", bag: "shopping-bag", favorite: "heart", notifications: "bell", gear: "settings",
  back: "chevron-left", add: "plus", close: "x", more: "more-horizontal", email: "mail", pin: "map-pin", chat: "message-circle", card: "credit-card",
  chart: "bar-chart-2", food: "utensils", restaurant: "utensils", pizza: "utensils", soup: "utensils", sparkle: "zap", refresh: "refresh-cw", share: "share-2",
};
const feather = (name: string) => (Object.hasOwn(FEATHER, name) ? FEATHER[name] : name);

const SHADOWS = { none: "none", sm: "0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)", md: "0 4px 10px rgba(0,0,0,0.10)", lg: "0 12px 28px rgba(0,0,0,0.16)" };
const ALIGN = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };
const JUSTIFY = { start: "flex-start", center: "center", end: "flex-end", between: "space-between", around: "space-around" };

/** Propriétés d'un style, dans l'ordre : nom → expression. */
type Props = Map<string, string>;

interface Ctx {
  /** Sens du parent ; `null` : racine de l'écran. */
  dir: Dir | null;
  /** La hauteur du parent est connue : `flex` peut la partager. */
  tall: boolean;
  /** Enfant d'une zone qui défile : il garde sa taille. */
  scrolled: boolean;
  /** Couleur héritée par les icônes. */
  ink: string;
  /** Départ de l'animation, dû à la cascade du parent. */
  start: number;
  /** Filet et espace au-dessus, dans une liste. */
  separator?: string;
}

/** Noms déjà pris dans un fichier d'écran. */
const TAKEN = "c el nav found query draft messages send scroll search cart answers article catalog added item row rowsOf account placed email password again name lastName font space radius motion enter status styles makeStyles useState useRef useNav useColors useStyles".split(" ").map((n) => n.toLowerCase());

/** Écrit un fichier d'écran. */
class ScreenWriter {
  private styles: { name: string; id: string; props: Props }[] = [];
  private names = new Names(camel, "el");
  private theme = new Set<string>();
  private rn = new Set<string>();
  private svg = new Set<string>();
  private motion = new Set<string>();
  private components = new Set<string>();
  private animated = false;
  private nav = false;
  /** `c` est lu hors de la feuille de style. */
  private inline = false;

  constructor(
    private tokens: Tokens,
    private routes: ReadonlySet<string>,
    private live: Live,
    private screen: Screen,
    /** L'application a un serveur : payer lui envoie la commande. */
    private online: boolean,
    /** Les articles de cet écran que la base peut changer. */
    private catalog: ScreenCatalog | null,
    /** Les articles dessinés que la base connaît. */
    private sold: ReadonlySet<string>,
    /** Ce qui parle du client connecté dans cet écran. */
    private account: ScreenAccount | null,
  ) {}
  /** Ce que l'écran prend dans `account.ts`. */
  private accountUses = new Set<string>();
  /** L'écran dit le numéro de la commande qui vient de partir. */
  private placed = false;
  /** `catalog` est lu dans l'écran. */
  private reads = false;
  /** On dessine la carte des articles ajoutés (`item`), et non un élément du design. */
  private item: More["article"] | null = null;
  /** Les cartes d'une grille, à poser sous leur rangée. */
  private extra: Line[] = [];
  /** La carte d'une vraie commande. */
  private past: Line[] = [];
  private picks = new Names(camel, "choix", TAKEN);
  private react = new Set<string>();

  /* Ce qui vit dans l'écran */

  private choice(id: string): { c: Choice; i: number; name: string; set: string } | null {
    const c = this.live.choices.find((x) => x.buttons.includes(id));
    if (!c) return null;
    const name = this.picks.of(c.id);
    return { c, i: c.buttons.indexOf(id), name, set: `set${name[0].toUpperCase()}${name.slice(1)}` };
  }
  /** Une ligne du panier : elle part quand on la retire ; les articles ajoutés suivent la dernière. */
  private inCart(id: string, lines: Line[]): Line[] {
    const { cart } = this.live;
    if (!cart?.lines.has(id)) return lines;
    const own = [{ text: `{cart.has(${tsString(id)}) && (`, id }, ...indent(lines), { text: ")}", id }];
    if (cart.after !== id) return own;
    this.components.add("CartLines");
    return [...own, { text: "<CartLines />", id }];
  }
  private picked(id: string, lines: Line[]): Line[] {
    const when = this.chosen(id);
    return when ? [{ text: `{${when} && (`, id }, ...indent(lines), { text: ")}", id }] : lines;
  }
  /** Un élément que la recherche peut cacher. */
  private findable(id: string, lines: Line[]): Line[] {
    const names = this.live.hides.get(id);
    const sold = this.catalog?.cards.get(id);
    const there = sold === undefined ? "" : `${this.read()}.has(${tsString(sold)}) && `;
    if (!names) return there ? [{ text: `{${there}(`, id }, ...indent(lines), { text: ")}", id }] : lines;
    const list = names.map(tsString);
    const line = (text: string): Line => ({ text, id });
    // Une liste reste tant qu'une ligne ajoutée s'y montre.
    const more = this.live.keepsList(id).map((form) => ` || ${this.lines(form)}.lines.length > 0`).join("");
    const [start, end] = more ? [`{${there}(`, `)${more}) && (`] : [`{${there}`, ") && ("];
    const flat = `${start}found.shows(${list.join(", ")}${end}`;
    const open = flat.length <= 100 ? [line(flat)] : [line(`${start}found.shows(`), ...list.map((n) => line(`  ${n},`)), line(end)];
    return [...open, ...indent(lines), line(")}")];
  }
  /** Le « Choisi » d'une ligne ne se montre que sur la ligne choisie. */
  private chosen(id: string): string | undefined {
    const mark = this.live.marks.get(id);
    return mark && `${this.picks.of(mark.choice.id)} === ${mark.i}`;
  }
  private read(): string {
    this.reads = true;
    return "catalog";
  }
  /** La carte d'un article ajouté dans la base : le même dessin, avec `item`. */
  private added(card: Element, ctx: Ctx, more: More): Line[] {
    const known = this.styles.length;
    this.item = more.article;
    const [first, ...rest] = this.draw(card, { ...ctx, start: 0 });
    this.item = null;
    // Le style est celui de la carte du design, déjà écrit.
    this.styles.length = known;
    this.read();
    const named = /^<[\w.]+$/.test(first.text) ? [first, { text: "  key={item.id}" }] : [{ text: first.text.replace(/^<[\w.]+/, "$& key={item.id}") }];
    return [...named, ...rest].map(({ text }) => ({ text }));
  }
  private addedRows(lines: Line[], { id, size }: NonNullable<More["row"]>): Line[] {
    this.rn.add("View");
    return [
      { text: `{rowsOf(added, ${size}).map((row) => (` },
      { text: `  <View key={row[0].id} style={styles.${this.names.of(id)}}>` },
      { text: "    {row.map((item) => (" },
      ...indent(lines, 6),
      { text: "    ))}" },
      ...(size > 1 ? [{ text: `    {row.length < ${size} && <View style={{ flex: ${size} - row.length }} />}` }] : []),
      { text: "  </View>" },
      { text: "))}" },
    ];
  }
  /** Un texte du design ; dans le panier, il suit les articles. */
  private words(id: string, text: string): string {
    if (this.item) {
      const part = partOf({ id, type: "text", content: text }, this.item);
      return part ? `item.${part}` : tsString(text);
    }
    const { follows, totals, fees, receipts } = this.live.cart ?? {};
    const line = follows?.get(id);
    if (line !== undefined) return `cart.line(${tsString(line)}, ${tsString(text)})`;
    if (receipts?.has(id)) return `cart.paid(${tsString(text)})`;
    if (totals?.has(id)) return `cart.total(${tsString(text)})`;
    if (fees?.has(id)) return `cart.fee(${tsString(text)})`;
    const own = this.account?.says.get(id);
    if (own) {
      this.accountUses.add("useAccount");
      return `account.${own}(${tsString(text)})`;
    }
    if (this.online && this.live.cart?.receipts.size && PAPER.test(text)) {
      this.placed = true;
      return `placed(${tsString(text)})`;
    }
    const said = this.catalog?.parts.get(id);
    if (said) return `${this.read()}.${said.part}(${tsString(said.id)}, ${tsString(text)})`;
    if (this.live.sheet?.follows.has(id)) return `article.show(${tsString(text)})`;
    return (this.live.forms.quotes.get(id) ?? []).reduce((said, q) => `answers.say(${said}, ${tsString(q.name)}, ${tsString(q.drawn)})`, tsString(text));
  }
  /** Nom d'un favori ; dans une fiche, chaque article a le sien. */
  private kept(id: string): string {
    const name = tsString(savedName(this.screen, id));
    if (this.item) return `${name} + '/' + item.id`;
    return this.live.sheet ? `article.saved(${name})` : name;
  }
  /** Le choix « Paiement à la livraison » de l'écran, s'il en a un. */
  private later(): string | undefined {
    const found = laterOf(this.live);
    return found?.at.map((i) => `${this.choice(found.choice.buttons[0])!.name} === ${i}`).join(" || ");
  }
  /** Connecter, inscrire, déconnecter ou effacer le compte, puis le lien. */
  private enter(id: string, action: Action | undefined): string | undefined {
    if (!this.account) return undefined;
    const { form, forgot, exits, removes } = this.account;
    const next = this.press(action, id);
    const use = (name: string) => (this.accountUses.add(name), name);
    if (form?.submit === id) {
      const name = form.names.length > 1 ? ", name: `${name} ${lastName}`" : form.names.length ? ", name" : "";
      return `onPress={() => void ${use(form.signUp ? "signUp" : "signIn")}({ email, password${form.again ? ", again" : ""}${form.signUp ? name : ""} }${next ? `, ${next}` : ""})}`;
    }
    if (forgot?.submit === id) return `onPress={() => void ${use("forgotPassword")}(email${next ? `, ${next}` : ""})}`;
    const run = exits.has(id) ? use("signOut") : removes.has(id) ? use("removeAccount") : undefined;
    return run && `onPress={() => void ${run}(${next ?? ""})}`;
  }
  /** Le champ du formulaire de connexion que tient l'écran. */
  private formField(id: string): string | undefined {
    return accountFields(this.account).get(id);
  }
  /** Le texte d'un champ que l'écran retient. */
  private entry(id: string): { name: string; set: string } {
    const name = this.formField(id) ?? this.picks.of(id);
    return { name, set: `set${name[0].toUpperCase()}${name.slice(1)}` };
  }
  /** Les lignes d'un formulaire. */
  private lines(form: string): string {
    return this.picks.of(`added-${form}`);
  }
  /** Ce que dit un champ, un choix ou la fiche. */
  private answer(from: Source): string {
    if ("input" in from) return this.entry(from.input).name;
    if ("article" in from) return `article.${from.article}`;
    return `[${from.choice.labels.map(tsString).join(", ")}][${this.picks.of(from.choice.id)}]`;
  }
  /** Ce que le client dit de sa commande : son nom, son adresse… */
  private details(id: string): string {
    const said = this.live.forms.details.get(id);
    if (!said) return "";
    return `{\n${said.map(({ label, from }) => `  ${tsString(label)}: ${"kept" in from ? `answers.read(${tsString(from.kept)})` : this.answer(from)},`).join("\n")}\n}`;
  }
  /** Ce qu'un bouton valide avant de suivre son lien. */
  private submit(id: string): string[] {
    const { keeps, adds } = this.live.forms;
    const kept = keeps.get(id);
    const line = adds.get(id);
    const list = (call: string, args: string[], close: string) => {
      const flat = `${call}${close === "})" ? " " : ""}${args.join(", ")}${close === "})" ? " " : ""}${close};`;
      return flat.length <= 90 ? flat : `${call}\n${args.map((a) => `  ${a},`).join("\n")}\n${close};`;
    };
    return [
      ...(kept ? [list("answers.keep({", kept.map((a) => `${tsString(a.name)}: ${this.answer(a.source)}`), "})")] : []),
      ...(line ? [list(`${this.lines(this.screen.id)}.add(`, line.map((s) => this.answer(s)), ")")] : []),
    ];
  }
  /** Ce qu'un bouton ou une icône fait au panier, puis son lien. */
  private shop(id: string, action: Action | undefined): string | undefined {
    const { adds, edits, pays } = this.live.cart ?? {};
    const article = adds?.get(id);
    const edit = edits?.get(id);
    const enters = this.enter(id, action);
    if (enters) return enters;
    if (edit) return `onPress={() => cart.change(${tsString(edit.line)}, ${edit.by})}`;
    const next = this.press(action, id)?.replace("() => ", "");
    const first = this.submit(id);
    const flow = (steps: string[]) => `onPress={() => {\n${steps.join("\n").replace(/^/gm, "  ")}\n}}`;
    const later = this.later();
    if (next && pays?.has(id) && this.online) {
      const details = this.details(id);
      const send = `void sendOrder(cart.lines, () => {
  ${next};
  cart.clear();
}${later || details ? `, ${later ?? "false"}` : ""}${details && `, ${details}`})`;
      return first.length ? flow([...first, `${send};`]) : `onPress={() =>\n${send.replace(/^/gm, "  ")}\n}`;
    }
    const steps = [...first, ...(next ? [`${next};`] : []), ...(next && pays?.has(id) ? ["cart.clear();"] : [])];
    if (!article) return first.length || (next && pays?.has(id)) ? flow(steps) : undefined;
    const picked = this.live.cart!.options.map((c) => `[${c.labels.map(tsString).join(", ")}][${this.choice(c.buttons[0])!.name}]`);
    const option = picked.length ? `, ${picked.join(" + ', ' + ")}` : "";
    const add = this.item && article.title === this.item.title ? `cart.add(item${option})` : article.title === this.live.sheet?.drawn.title ? `cart.add(article${option})` : `cart.add({ title: ${tsString(article.title)}, price: ${tsString(article.price)} }${option})`;
    return next ? `onPress={() => {\n  ${add};\n  ${next};\n}}` : `onPress={() => ${add}}`;
  }
  private results(): Line[] {
    const { finder, others, owner } = this.live;
    this.components.add("SearchResults");
    const list = others.map((o) => {
      const go = this.go(`go(${tsString(o.to && this.routes.has(o.to) ? o.to : o.screenId)}${o.article === undefined ? "" : `, 'push', ${tsString(o.article)}`})`);
      const say = (part: "title" | "text", text: string) => (o.article !== undefined && this.sold.has(o.article) ? `${this.read()}.${part}(${tsString(o.article)}, ${tsString(text)})` : tsString(text));
      return `  { title: ${say("title", o.title)}, page: ${tsString(o.screenName)}, text: ${say("text", o.text)}, onPress: ${go} },`;
    });
    return this.tag(owner!, "SearchResults", [finder!.inputs.length ? "query={query}" : undefined, `none={found.none${this.catalog?.more ? " && !added.length" : ""}${this.live.forms.receivers.map((r) => ` && !${this.lines(r.form)}.lines.length`).join("")}}`, list.length ? `others={[\n${list.join("\n")}\n]}` : undefined]);
  }
  /** L'état de l'écran, en tête de la fonction. */
  private state(): Line[] {
    const { finder, choices, composer, owner } = this.live;
    const out: Line[] = [];
    const line = (text: string, id?: string) => out.push({ text, id });
    const use = (name: string) => (this.react.add(name), name);
    if (this.live.sheet) line(`const article = useArticle(${tsString(this.live.sheet.drawn.id)});`);
    if (this.live.cart) line("const cart = useCart();");
    if (this.accountUses.has("useAccount")) line("const account = useAccount();");
    if (this.placed) line("const placed = usePlaced();");
    for (const [id, name] of accountFields(this.account)) line(`const [${name}, ${setter(name)}] = ${use("useState")}('');`, id);
    if (finder?.inputs.length) line(`const [query, setQuery] = ${use("useState")}('');`, finder.inputs[0]);
    for (const c of choices) {
      const { name, set } = this.choice(c.buttons[0])!;
      line(`const [${name}, ${set}] = ${use("useState")}(${c.initial});`, c.id);
    }
    if (finder) {
      const asked = [
        ...(finder.inputs.length ? ["query"] : []),
        ...choices.flatMap((c) => (c.words ? [`[${c.words.map(tsString).join(", ")}][${this.picks.of(c.id)}] ?? ''`] : [])),
      ];
      line("// Où chercher : les textes de chaque élément.", owner);
      line(`const found = search([${asked.join(", ")}], {`, owner);
      for (const i of finder.items) {
        const sold = this.catalog?.cards.get(i.id);
        line(`  ${key(i.id)}: ${sold === undefined ? tsString(i.text) : `${this.read()}.text(${tsString(sold)}, ${tsString(i.text)})`},`, i.id);
      }
      line("});", owner);
    }
    if (this.catalog?.more) {
      line("// Les articles mis dans la base après le dessin.");
      line(finder ? "const added = catalog.added.filter((item) => found.fits(item.text));" : "const { added } = catalog;");
    }
    if (this.reads) out.unshift({ text: "const catalog = useCatalog();" });
    const { keeps, adds, inputs, quotes, receivers } = this.live.forms;
    for (const id of inputs) {
      if (this.formField(id)) continue;
      const { name, set } = this.entry(id);
      line(`const [${name}, ${set}] = ${use("useState")}('');`, id);
    }
    if (keeps.size || quotes.size || readsKept(this.live.forms)) line("const answers = useAnswers();");
    if (adds.size) line(`const ${this.lines(this.screen.id)} = useAdded(${tsString(this.screen.id)});`);
    for (const r of receivers) line(`const ${this.lines(r.form)} = useAdded(${tsString(r.form)}${finder ? ", found.fits" : ""});`, r.into);
    if (composer) {
      const id = composer.input;
      line(`const [draft, setDraft] = ${use("useState")}('');`, id);
      line(`const [messages, setMessages] = useSaved<string[]>(${this.kept(composer.into)}, []);`, id);
      if (this.scrolls) line(`const scroll = ${(this.rn.add("type ScrollViewInstance"), use("useRef"))}<ScrollViewInstance>(null);`, id);
      line("const send = () => {", id);
      line("  if (!draft.trim()) return;", id);
      line("  setMessages([...messages, draft.trim()]);", id);
      line("  setDraft('');", id);
      line("};", id);
    }
    return out;
  }
  /** La zone des messages défile d'elle-même vers le dernier. */
  private scrolls = false;

  /* Valeurs. `inline` : l'expression sera dans le JSX. */

  private color(ref: string | undefined, inline = false): string | undefined {
    if (ref === undefined || resolveColor(this.tokens, ref, "light") === undefined) return undefined;
    if (ref.startsWith("#")) return tsString(ref);
    if (inline) this.inline = true;
    return member("c", ref.slice(6));
  }
  private size(ref: string | number | undefined): string | undefined {
    const v = resolveSize(this.tokens, ref);
    if (v === undefined) return undefined;
    if (typeof ref === "number") return String(ref);
    const [group, name] = [ref!.slice(0, ref!.indexOf(".")), ref!.slice(ref!.indexOf(".") + 1)];
    this.theme.add(group);
    return group === "space" ? `space[${name}]` : member("radius", name);
  }
  private font(ref: string | undefined): string {
    this.theme.add("font");
    return member("font", ref && resolveFont(this.tokens, ref) ? ref.slice(5) : "body");
  }
  private timing(ref: string | undefined): string | undefined {
    if (!resolveMotion(this.tokens, ref)) return undefined;
    this.theme.add("motion");
    return member("motion", ref!.slice(7));
  }

  /* Styles */

  /** Style de boîte, comme `boxStyle` de l'aperçu, avec les noms de React Native. */
  private box(el: Element, ctx: Ctx, base: [string, string | undefined][] = []): Props {
    const s = el.style ?? {};
    const p: Props = new Map();
    const set = (name: string, v: string | number | undefined) => {
      if (v !== undefined) p.set(name, String(v));
    };
    for (const [name, v] of base) set(name, v);
    if (ctx.separator) {
      if (s.borderWidth === undefined) {
        set("borderTopWidth", 1);
        set("borderTopColor", "c.border");
      }
      if (!setsTop(s.padding)) set("paddingTop", ctx.separator);
    }
    for (const prefix of ["padding", "margin"] as const) {
      const v = sides(s[prefix]);
      if (!v) continue;
      if ("all" in v) {
        set(prefix, this.size(v.all));
        continue;
      }
      const [l, t, r, b] = [v.left, v.top, v.right, v.bottom].map((x) => this.size(x));
      if (l === r) set(`${prefix}Horizontal`, l);
      else {
        set(`${prefix}Left`, l);
        set(`${prefix}Right`, r);
      }
      if (t === b) set(`${prefix}Vertical`, t);
      else {
        set(`${prefix}Top`, t);
        set(`${prefix}Bottom`, b);
      }
    }
    for (const axis of ["width", "height"] as const) {
      const v = s[axis];
      if (v === undefined) continue;
      if (v === "hug") {
        if (axis === "width" && ctx.dir === "column") set("alignSelf", "'flex-start'");
      } else if (v === "fill") {
        if (ctx.dir === null) continue;
        if ((ctx.dir === "row") !== (axis === "width")) set("alignSelf", "'stretch'");
        else if (axis === "width" || ctx.tall) {
          set("flex", 1);
          set(axis === "width" ? "minWidth" : "minHeight", 0);
        }
      } else set(axis, this.size(v));
    }
    set("backgroundColor", this.color(s.bg));
    set("borderRadius", this.size(s.radius));
    if (s.borderWidth !== undefined) {
      set("borderWidth", s.borderWidth);
      set("borderColor", this.color(s.borderColor) ?? "c.border");
    }
    // Sans hauteur connue, React Native écraserait un `flex` vertical à zéro.
    if (s.flex !== undefined && (ctx.dir !== "column" || ctx.tall)) set("flex", s.flex);
    if (ctx.dir === null) set("flex", 1);
    set("opacity", s.opacity);
    if (s.shadow && s.shadow !== "none") set("boxShadow", tsString(SHADOWS[s.shadow]));
    // Dans une ligne trop courte, un élément sans largeur se resserre au lieu de déborder.
    if (ctx.dir === "row" && !ctx.scrolled && !p.has("flex") && !p.has("width") && el.type !== "icon") set("flexShrink", 1);
    return p;
  }

  private style(el: Element, props: Props, suffix = ""): string | undefined {
    if (!props.size) return undefined;
    const name = this.names.of(el.id + suffix);
    this.styles.push({ name, id: el.id, props });
    return `style={styles.${name}}`;
  }

  /* Actions et animations */

  private press(a: Action | undefined, id?: string): string | undefined {
    if (!a) return undefined;
    if (a.back) return this.go("back()");
    if (a.navigate === undefined || !this.routes.has(a.navigate)) return undefined;
    const opens = id === undefined ? undefined : this.live.opens.get(id);
    const article = this.item && opens !== undefined ? "item.id" : id !== undefined && this.live.sheet?.carries.has(id) ? "article.id" : opens === undefined ? undefined : tsString(opens);
    const how = article !== undefined || (a.transition && a.transition !== "push") ? `, ${tsString(a.transition ?? "push")}${article === undefined ? "" : `, ${article}`}` : "";
    return this.go(`go(${tsString(a.navigate)}${how})`);
  }
  private go(call: string): string {
    this.nav = true;
    return `() => nav.${call}`;
  }
  private motionAttrs(el: Element, ctx: Ctx): { entering?: string; press?: string; loop?: string } {
    const m = el.motion;
    if (!m) return {};
    const out: { entering?: string; press?: string; loop?: string } = {};
    const timing = m.enter && this.timing(m.enter.timing);
    if (m.enter && timing && m.enter.effect !== "countUp") {
      this.motion.add("enter");
      const delay = ctx.start + (m.enter.delay ?? 0);
      out.entering = `entering={enter(${tsString(m.enter.effect)}, ${timing}${delay ? `, ${delay}` : ""})}`;
    }
    const press = "press" in m && m.press ? this.timing(m.press.timing) : undefined;
    if (press) out.press = `press={${press}}`;
    out.loop = "loop" in m && m.loop ? this.timing(m.loop.timing) : undefined;
    return out;
  }

  /* JSX */

  private tag(id: string, name: string, attrs: (string | undefined)[], children?: Line[]): Line[] {
    const list = attrs.filter((a) => a !== undefined);
    const line = (text: string): Line => ({ text, id });
    const flat = `<${[name, ...list].join(" ")}`;
    const fits = flat.length <= 100 && !flat.includes("\n");
    const end = children?.length ? ">" : " />";
    const open = fits ? [line(flat + end)] : [line(`<${name}`), ...list.flatMap((a) => a!.split("\n").map((t) => line(`  ${t}`))), line(children?.length ? ">" : "/>")];
    if (!children?.length) return open;
    // Un texte court tient sur la même ligne que sa balise.
    if (fits && children.length === 1 && children[0].id === id && flat.length + children[0].text.length + name.length < 100) return [line(`${flat}>${children[0].text}</${name}>`)];
    return [...open, ...indent(children), line(`</${name}>`)];
  }
  private attr(name: string, value: string | undefined): string | undefined {
    if (value === undefined || (name === "testID" && this.item)) return undefined;
    // Un texte simple s'écrit sans accolades, comme à la main.
    return /^(['"])[^"\\{}&<>]*\1$/.test(value.replace(/^"|"$/g, "'")) ? `${name}="${value.slice(1, -1)}"` : `${name}={${value}}`;
  }
  private text(s: string): string {
    return /^[^\s{}<>&\\'"](?:[^{}<>&\\\n\r\u2028\u2029]*[^\s{}<>&\\])?$/.test(s) && !/ {2}/.test(s) ? s : `{${tsString(s)}}`;
  }

  element(el: Element, ctx: Ctx): Line[] {
    const notes = remarks(el).map((r): Line => ({ text: ctx.dir === null ? `// ${r}` : `{/* ${r} */}`, id: el.id }));
    return [...notes, ...this.draw(el, ctx)];
  }

  private draw(el: Element, ctx: Ctx): Line[] {
    if (isContainer(el)) return this.container(el, ctx);
    const testID = this.attr("testID", tsString(el.id));
    const m = this.motionAttrs(el, ctx);
    const ink = () => this.color(el.style?.color, true);
    const onPress = this.shop(el.id, "action" in el ? el.action : undefined) ?? this.attr("onPress", "action" in el ? this.press(el.action, el.id) : undefined);
    const box = () => this.style(el, this.box(el, ctx));
    const use = (name: string) => (this.components.add(name), name);
    switch (el.type) {
      case "text": {
        // Une note ou un avis dessinés ne valent pas pour un autre article.
        if (this.item && !partOf(el, this.item)) return [];
        const props = this.box(el, ctx);
        if (el.content === "") return this.tag(el.id, this.view(!!m.entering), [testID, m.entering, this.style(el, props)]);
        const all: Props = new Map([["...", this.font(el.variant)], ["color", this.color(el.style?.color) ?? "c.text"], ...props]);
        // iOS n'arrondit le fond d'un texte que s'il est coupé.
        if (all.has("borderRadius")) all.set("overflow", "'hidden'");
        const style = this.style(el, all);
        const enter = el.motion?.enter;
        const timing = enter?.effect === "countUp" ? this.timing(enter.timing) : undefined;
        if (timing) {
          const delay = ctx.start + (enter!.delay ?? 0);
          return this.tag(el.id, use("CountUp"), [testID, this.attr("text", this.words(el.id, el.content)), `timing={${timing}}`, delay ? `delay={${delay}}` : undefined, style]);
        }
        if (m.entering) this.animated = true;
        else this.rn.add("Text");
        return this.tag(el.id, m.entering ? "Animated.Text" : "Text", [testID, m.entering, style], [{ text: this.words(el.id, el.content) === tsString(el.content) ? this.text(el.content) : `{${this.words(el.id, el.content)}}`, id: el.id }]);
      }
      case "button": {
        const pick = this.choice(el.id);
        const variant = pick ? `variant={${pick.name} === ${pick.i} ? 'primary' : '${pick.c.off}'}` : el.variant && el.variant !== "primary" ? `variant="${el.variant}"` : undefined;
        const tap = pick ? `onPress={() => ${pick.set}(${pick.c.initial < 0 ? `${pick.name} === ${pick.i} ? -1 : ` : ""}${pick.i})}` : this.live.composer?.send === el.id ? "onPress={send}" : onPress;
        return this.tag(el.id, use("Button"), [
          testID, this.attr("label", this.words(el.id, el.label)), variant, el.icon ? this.attr("icon", tsString(feather(el.icon))) : undefined,
          this.attr("color", ink()), tap, m.press, m.entering, box(),
        ]);
      }
      case "input": {
        const own = this.formField(el.id);
        const typed = this.live.finder?.inputs.includes(el.id) ? ["value={query}", "onChangeText={setQuery}"] : this.live.composer?.input === el.id ? ["value={draft}", "onChangeText={setDraft}", "onSubmitEditing={send}"] : own ? [`value={${own}}`, `onChangeText={${setter(own)}}`] : this.live.forms.inputs.has(el.id) ? [`value={${this.entry(el.id).name}}`, `onChangeText={${this.entry(el.id).set}}`] : [];
        return this.tag(el.id, use("Input"), [
          testID, el.kind && el.kind !== "text" ? `kind="${el.kind}"` : undefined, el.label ? this.attr("label", tsString(el.label)) : undefined, el.placeholder ? this.attr("placeholder", tsString(el.placeholder)) : undefined, ...typed, m.entering, box(),
        ]);
      }
      case "image": {
        const props = this.box(el, ctx, ctx.dir === "column" && !el.style?.width ? [["alignSelf", "'stretch'"]] : []);
        const src = imageSrc(el.src);
        const said = this.catalog?.parts.get(el.id);
        if (this.item || said)
          return this.tag(el.id, use("Picture"), [testID, this.item ? "src={item.src}" : `src={${this.read()}.src(${tsString(said!.id)}${src ? `, ${tsString(src)}` : ""})}`, this.item ? "alt={item.title}" : `alt={${this.read()}.alt(${tsString(said!.id)}, ${tsString(el.alt)})}`, el.fit === "contain" ? 'fit="contain"' : undefined, this.attr("color", ink()), onPress, m.press, m.entering, this.style(el, props)]);
        return this.tag(el.id, use("Picture"), [testID, this.live.sheet?.follows.has(el.id) ? `src={article.src(${src ? tsString(src) : ""})}` : src ? this.attr("src", tsString(src)) : undefined, this.live.sheet?.follows.has(el.id) ? `alt={article.alt(${tsString(el.alt)})}` : this.attr("alt", tsString(el.alt)), el.fit === "contain" ? 'fit="contain"' : undefined, this.attr("color", ink()), onPress, m.press, m.entering, this.style(el, props)]);
      }
      case "icon": {
        const size = resolveSize(this.tokens, el.size) ?? 24;
        const props = this.box(el, ctx);
        const color = ink() ?? this.inherit(ctx.ink);
        const icon = (id?: string) => this.tag(el.id, use("Icon"), [id, this.attr("name", tsString(feather(el.name))), size === 24 ? undefined : `size={${size}}`, this.attr("color", color)]);
        const toggle = this.live.toggles.get(el.id);
        if (toggle) return this.tag(el.id, use("Toggle"), [testID, `icon="${toggle}"`, this.attr("label", tsString(el.role ?? el.name)), toggle === "heart" || toggle === "bookmark" ? this.attr("saved", this.kept(el.id)) : undefined, size === 24 ? undefined : `size={${size}}`, this.attr("color", color), m.press, m.entering, this.style(el, props)]);
        const send = this.live.composer?.send === el.id;
        if (onPress || m.press || send) {
          this.motion.add("Press");
          return this.tag(el.id, "Press", [testID, send ? 'accessibilityLabel="Envoyer"' : this.live.cart?.edits.get(el.id)?.by === 0 ? 'accessibilityLabel="Retirer"' : this.attr("accessibilityLabel", tsString(el.role ?? el.name)), "hitSlop={10}", send ? "onPress={send}" : onPress, m.press, m.entering, this.style(el, props)], icon());
        }
        if (!props.size && !m.entering) return icon(testID);
        return this.tag(el.id, this.view(!!m.entering), [testID, m.entering, this.style(el, props)], icon());
      }
      case "header": {
        const actions = (el.actions ?? []).map((a, i) => {
          const toggle = headerToggle(el, i);
          if (toggle) return `{ toggle: '${toggle}', label: ${tsString(iconOf(a))}, saved: ${this.kept(`${el.id}-${i}`)} },`;
          const name = typeof a === "string" ? a : a.icon;
          const run = typeof a === "string" ? undefined : this.press(a.action);
          return `{ icon: ${tsString(feather(name))}, label: ${tsString(name)}${run ? `, onPress: ${run}` : ""} },`;
        });
        return this.tag(el.id, use("Header"), [
          testID, this.attr("title", this.words(el.id, el.title)), el.back ? `onBack={${this.go("back()")}}` : undefined, actions.length ? `actions={[\n${actions.map((a) => `  ${a}`).join("\n")}\n]}` : undefined,
          this.attr("color", ink() ?? (ctx.ink === "c.text" ? undefined : this.inherit(ctx.ink))), m.entering, box(),
        ]);
      }
      case "tabbar": {
        const tabs = el.tabs.map((t) => `  { label: ${tsString(t.label)}, icon: ${tsString(feather(t.icon))}${t.action && this.routes.has(t.action.navigate) ? `, onPress: ${this.go(`tab(${tsString(t.action.navigate)})`)}` : ""} },`);
        return this.tag(el.id, use("TabBar"), [testID, el.active ? `active={${el.active}}` : undefined, `tabs={[\n${tabs.join("\n")}\n]}`, m.entering, box()]);
      }
      case "chart": {
        const data = el.data.map((d) => `  { label: ${tsString(d.label)}, value: ${d.value}${this.field("color", d.color)} },`);
        return this.tag(el.id, use("Chart"), [testID, `kind="${el.kind}"`, this.attr("alt", tsString(el.alt)), this.attr("color", ink()), `data={[\n${data.join("\n")}\n]}`, m.entering, box()]);
      }
      case "table":
        return this.tag(el.id, use("Table"), [
          testID, `columns={[${el.columns.map(tsString).join(", ")}]}`, el.rows.length ? `rows={[\n${el.rows.map((r) => `  [${r.map(tsString).join(", ")}],`).join("\n")}\n]}` : "rows={[]}", this.attr("color", ink()), m.entering, box(),
        ]);
      case "scene": {
        const objects = el.objects.map((o) => {
          const color = this.color(o.color, true) ?? this.primary();
          return `  { shape: '${o.shape}', size: [${o.size.join(", ")}]${o.position ? `, position: [${o.position.join(", ")}]` : ""}${o.rotation ? `, rotation: [${o.rotation.join(", ")}]` : ""}, color: ${color} },`;
        });
        return this.tag(el.id, use("Scene"), [testID, this.attr("alt", tsString(el.alt)), el.camera ? `camera={{ yaw: ${el.camera.yaw}, pitch: ${el.camera.pitch} }}` : undefined, el.spin ? "spin" : undefined, `objects={[\n${objects.join("\n")}\n]}`, m.entering, box()]);
      }
      case "drawing":
        return this.vector(el, ctx, m.entering, el.alt, el.view, el.shapes.map((s) => this.shape(el.id, s)));
      case "diagram":
        return this.diagram(el, ctx, m.entering);
      default:
        return [];
    }
  }

  private inherit(ink: string): string {
    if (ink.startsWith("c.") || ink.startsWith("c[")) this.inline = true;
    return ink;
  }
  private primary(): string {
    this.inline = true;
    return "c.primary";
  }
  private field(name: string, ref: string | undefined): string {
    const v = this.color(ref, true);
    return v ? `, ${name}: ${v}` : "";
  }
  private view(animated: boolean): string {
    if (animated) {
      this.animated = true;
      return "Animated.View";
    }
    this.rn.add("View");
    return "View";
  }

  private container(el: Container, ctx: Ctx): Line[] {
    const dir: Dir = el.type === "row" ? "row" : "column";
    const m = this.motionAttrs(el, ctx);
    const pick = this.choice(el.id);
    const onPress = this.enter(el.id, el.action) ?? this.attr("onPress", pick ? `() => ${pick.set}(${pick.i})` : this.press(el.action, el.id));
    const touch = onPress !== undefined || m.press !== undefined;
    const scroll = !!el.scroll && !touch;
    const s = el.style ?? {};
    const gap = this.size(el.gap);
    const layout: [string, string | undefined][] = [
      ["flexDirection", dir === "row" && !scroll ? "'row'" : undefined],
      ["gap", gap],
      ["alignItems", el.align ? tsString(ALIGN[el.align]) : undefined],
      ["justifyContent", el.justify ? tsString(JUSTIFY[el.justify]) : undefined],
      ["backgroundColor", el.type === "card" && !s.bg ? "c.surface" : undefined],
    ];
    const props = this.box(el, ctx, layout);
    const tall = ctx.dir === null || typeof s.height === "number" || (s.height !== undefined && resolveSize(this.tokens, s.height) !== undefined) || (ctx.dir === "column" && ctx.tall && (props.has("flex") || s.height === "fill"));
    const inside: Ctx = {
      dir,
      tall: tall && !scroll,
      scrolled: scroll,
      ink: this.color(s.color) ?? ctx.ink,
      start: 0,
    };
    const stagger = el.motion?.stagger ?? 0;
    const separator = el.type === "list" ? (gap ?? "8") : undefined;
    const { finder, composer } = this.live;
    const children = el.children.flatMap((child, i) => {
      const notes = remarks(child).length;
      const lines = this.element(child, { ...inside, start: stagger * i, ...(i && separator ? { separator } : {}) });
      const drawn = [...lines.slice(0, notes), ...this.inCart(child.id, this.findable(child.id, this.picked(child.id, lines.slice(notes))))];
      const more = this.item ? null : this.catalog?.more;
      if (more?.card === child.id) {
        const lines = this.added(child, { ...inside, ...(i && separator ? { separator } : {}) }, more);
        if (more.row) this.extra = this.addedRows(lines, more.row);
        else drawn.push({ text: "{added.map((item) => (" }, ...indent(lines), { text: "))}" });
      } else if (more?.row?.id === child.id) drawn.push(...this.extra);
      const orders = this.item ? null : this.catalog?.orders;
      if (orders?.first.card === child.id) this.past = this.added(child, inside, orders.first);
      if (orders?.last === child.id) {
        this.accountUses.add("useAccount");
        this.components.add("NoOrders");
        drawn.push({ text: "{account.orders.map((item) => (" }, ...indent(this.past), { text: "))}" }, { text: "<NoOrders />" });
      }
      const own = this.live.forms.receivers.find((r) => r.after === child.id && r.into === el.id);
      if (own) {
        this.components.add("AddedLines");
        const name = this.lines(own.form);
        drawn.push(...this.tag(child.id, "AddedLines", [`lines={${name}.lines}`, own.opens && `onOpen={${this.go(`go(${tsString(own.opens.navigate!)}, ${tsString(own.opens.transition ?? "push")}, article)`).replace("()", "(article)")}}`, `onRemove={${name}.remove}`]));
      }
      if (finder?.before === child.id) return [...this.results(), ...drawn];
      return finder?.after === child.id ? [...drawn, ...this.results()] : drawn;
    });
    const talks = composer?.into === el.id;
    if (talks) {
      this.components.add("Sent");
      children.push(...this.tag(composer.input, "Sent", ["messages={messages}"]));
    }
    const testID = this.attr("testID", tsString(el.id));

    if (scroll) {
      // Ce qui touche au contenu va dans le contenu, le reste sur le cadre.
      const inner: Props = new Map();
      for (const [name, v] of [...props])
        if (/^(gap|alignItems|justifyContent|padding\w*)$/.test(name)) {
          inner.set(name, v);
          props.delete(name);
        }
      if (inner.has("justifyContent")) inner.set("flexGrow", "1");
      if (!props.has("flex")) {
        props.set("flexGrow", "0");
        // Une ScrollView accepte de se réduire à rien : dans un écran trop plein, ses cartes disparaîtraient.
        if (dir === "row" && ctx.dir !== "row") props.set("flexShrink", "0");
      }
      const name = m.entering ? "Animated.ScrollView" : "ScrollView";
      if (m.entering) this.animated = true;
      else this.rn.add("ScrollView");
      const content = this.style(el, inner, "-content")?.replace("style=", "contentContainerStyle=");
      this.scrolls ||= talks && !m.entering;
      const follow = talks && !m.entering ? ["ref={scroll}", "onContentSizeChange={() => messages.length > 0 && scroll.current?.scrollToEnd()}"] : [];
      return this.tag(el.id, name, [testID, ...follow, dir === "row" ? "horizontal" : undefined, dir === "row" ? "showsHorizontalScrollIndicator={false}" : 'keyboardShouldPersistTaps="handled"', dir === "row" ? undefined : 'keyboardDismissMode="on-drag"', m.entering, this.style(el, props), content], children);
    }
    const style = this.style(el, props);
    if (touch) {
      this.motion.add("Press");
      return this.tag(el.id, "Press", [testID, onPress, m.press, m.entering, style], children);
    }
    if (m.loop) {
      const loop = loopOf(el)?.effect === "float" ? "Floating" : "Pulse";
      this.motion.add(loop);
      return this.tag(el.id, loop, [testID, `timing={${m.loop}}`, m.entering, style], children);
    }
    const box = this.tag(el.id, this.view(!!m.entering), [testID, m.entering, style], children);
    if (!this.online || this.account?.photo !== el.id) return box;
    this.components.add("ProfilePhoto");
    return this.tag(el.id, "ProfilePhoto", [this.attr("radius", this.size(s.radius))], box);
  }

  /* Dessins */

  private vector(el: ElementOf<"drawing" | "diagram">, ctx: Ctx, entering: string | undefined, alt: string, view: { width: number; height: number }, shapes: Line[][], maxWidth?: number): Line[] {
    this.svg.add("Svg");
    const props = this.box(el, ctx);
    const fixed = props.has("height") || props.has("flex");
    const fit = fixed ? "flex: 1" : `width: '100%'${maxWidth ? `, maxWidth: ${num(maxWidth)}, alignSelf: 'center'` : ""}, aspectRatio: ${num(view.width / view.height)}`;
    const svg = this.tag(el.id, "Svg", [`viewBox="0 0 ${num(view.width)} ${num(view.height)}"`, this.svg.has("Text") && googleFont(this.tokens.font.family) ? `fontFamily={${this.font("font.body")}.fontFamily}` : undefined, `style={{ ${fit} }}`], shapes.flat());
    return this.tag(el.id, this.view(!!entering), [this.attr("testID", tsString(el.id)), "accessible", 'accessibilityRole="image"', this.attr("accessibilityLabel", tsString(alt)), entering, this.style(el, props)], svg);
  }

  private shape(id: string, s: Shape): Line[] {
    const line = s.shape === "line";
    const none = line || (s.fill === undefined && s.stroke !== undefined);
    const stroked = s.stroke !== undefined || line;
    const ink = this.color(s.fill, true);
    const paint = [
      s.shape === "text" ? this.attr("fill", ink ?? this.inherit("c.text")) : none ? 'fill="none"' : this.attr("fill", ink ?? "'#9CA3AF'"),
      stroked ? this.attr("stroke", this.color(s.stroke ?? s.fill, true) ?? "'#6B7280'") : undefined,
      stroked || s.strokeWidth !== undefined ? `strokeWidth={${s.strokeWidth ?? 2}}` : undefined,
      stroked ? 'strokeLinejoin="round" strokeLinecap="round"' : undefined,
      s.opacity === undefined ? undefined : `opacity={${s.opacity}}`,
    ];
    const n = (o: Record<string, number | undefined>) => Object.entries(o).flatMap(([k, v]) => (v === undefined ? [] : [`${k}={${num(v)}}`]));
    const make = (tag: string, attrs: string[], children?: Line[]) => (this.svg.add(tag), this.tag(id, tag === "Text" ? "SvgText" : tag, [...attrs, ...paint], children));
    switch (s.shape) {
      case "rect":
        return make("Rect", n({ x: s.x, y: s.y, width: s.width, height: s.height, rx: s.radius }));
      case "ellipse":
        return make("Ellipse", n({ cx: s.cx, cy: s.cy, rx: s.rx, ry: s.ry }));
      case "line":
        return make("Polyline", [`points="${s.points.map((p) => p.map(num).join(",")).join(" ")}"`]);
      case "polygon":
        return make("Polygon", [`points="${s.points.map((p) => p.map(num).join(",")).join(" ")}"`]);
      case "path":
        return make("Path", [this.attr("d", tsString(s.d))!]);
      case "text":
        return make("Text", [...n({ x: s.x, y: s.y, fontSize: s.size }), ...(s.anchor ? [`textAnchor="${s.anchor}"`] : [])], [{ text: this.text(s.text), id }]);
    }
  }

  private diagram(el: ElementOf<"diagram">, ctx: Ctx, entering: string | undefined): Line[] {
    const box = layoutDiagram(el);
    const [muted, surface, text] = ["c.muted", "c.surface", "c.text"].map((x) => this.inherit(x));
    const main = this.color(el.style?.color, true) ?? this.primary();
    const add = (tag: string, attrs: string[], children?: string) => (this.svg.add(tag), this.tag(el.id, tag === "Text" ? "SvgText" : tag, attrs, children === undefined ? undefined : [{ text: children, id: el.id }]));
    const pts = (list: [number, number][]) => `points="${list.map((p) => p.map(num).join(",")).join(" ")}"`;
    const shapes = [
      ...box.links.flatMap((l) => [add("Path", [`d="${l.d.replace(/-?\d+\.\d+/g, (x) => num(Number(x)))}"`, 'fill="none"', `stroke={${muted}}`, "strokeWidth={1.5}"]), add("Polygon", [pts(l.arrow), `fill={${muted}}`])]),
      ...box.nodes.flatMap(({ node, x, y, w, h, lines }) => {
        const look = [`fill={${surface}}`, `stroke={${this.color(node.color, true) ?? main}}`, "strokeWidth={1.5}"];
        return [
          node.shape === "diamond"
            ? add("Polygon", [pts([[x, y - h / 2], [x + w / 2, y], [x, y + h / 2], [x - w / 2, y]]), ...look])
            : add("Rect", [`x={${num(x - w / 2)}} y={${num(y - h / 2)}} width={${num(w)}} height={${num(h)}} rx={${num(node.shape === "pill" ? h / 2 : 8)}}`, ...look]),
          ...lines.map((t, i) => add("Text", [`x={${num(x)}} y={${num(y + (i - (lines.length - 1) / 2) * 17 + 4.5)}} fontSize={${NODE_FONT}} textAnchor="middle" fill={${text}}`], this.text(t))),
        ];
      }),
      // Le nom d'un lien, sur un fond qui coupe le trait.
      ...box.links.flatMap((l) =>
        l.label
          ? [`stroke={${surface}} strokeWidth={4}`, `fill={${muted}}`].map((look) => add("Text", [`x={${num(l.label!.x)}} y={${num(l.label!.y + 4)}} fontSize={11} textAnchor="middle" ${look}`], this.text(l.label!.text)))
          : [],
      ),
    ];
    return this.vector(el, ctx, entering, el.alt, box, shapes, box.width * 1.15);
  }

  /* Fichier */

  file(path: string, name: string, screen: Screen, states: { kind: "loading" | "empty" | "error"; name: string; file: string }[]): CodeFile {
    const body = this.element(withMarks(screen.root, this.live.choices), { dir: null, tall: true, scrolled: false, ink: "c.text", start: 0 });
    const state = this.state();
    const notes = body.filter((l) => l.text.startsWith("// "));
    const jsx = body.slice(notes.length);
    const used = this.styles.flatMap((s) => [...s.props.values()]);
    const sheet = this.styles.length > 0;
    const colored = used.some((v) => /^c[.[]/.test(v));
    const line = (text: string, id?: string): Line => ({ text, id });
    const list = (set: Set<string>) => [...set].sort().join(", ");
    if (sheet) this.rn.add("StyleSheet");
    // La feuille de style suit l'ordre de l'écran : un parent avant ses enfants.
    const order = new Map<string, number>();
    walk(withMarks(screen.root, this.live.choices), (el) => order.set(el.id, order.size));
    this.styles.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    const themed = new Set(this.theme);
    if (sheet && colored) {
      themed.add("useStyles");
      themed.add("type Colors");
    } else if (this.inline) themed.add("useColors");
    const svg = [...this.svg].filter((x) => x !== "Svg").map((x) => (x === "Text" ? "Text as SvgText" : x)).sort();
    const imports = [
      this.react.size ? `import { ${list(this.react)} } from 'react';` : "",
      this.rn.size ? `import { ${list(this.rn)} } from 'react-native';` : "",
      this.animated ? "import Animated from 'react-native-reanimated';" : "",
      this.svg.size ? `import Svg${svg.length ? `, { ${svg.join(", ")} }` : ""} from 'react-native-svg';` : "",
    ].filter(Boolean);
    const pays = this.online && this.live.cart?.pays.size;
    const local = [
      this.accountUses.size ? `import { ${list(this.accountUses)} } from '../account';` : "",
      pays || this.placed ? `import { ${[pays ? "sendOrder" : "", this.placed ? "usePlaced" : ""].filter(Boolean).join(", ")} } from '../api';` : "",
      ...[...this.components].sort().map((c) => `import { ${c} } from '../components/${c}';`),
      this.motion.size ? `import { ${list(this.motion)} } from '../components/motion';` : "",
      this.nav ? "import { useNav } from '../navigation/useNav';" : "",
      this.live.forms.adds.size || this.live.forms.receivers.length ? "import { useAdded } from '../added';" : "",
      this.live.forms.keeps.size || this.live.forms.quotes.size || readsKept(this.live.forms) ? "import { useAnswers } from '../answers';" : "",
      this.live.sheet ? "import { useArticle } from '../article';" : "",
      this.reads ? `import { ${this.extra.length ? "rowsOf, " : ""}useCatalog } from '../catalog';` : "",
      this.live.cart ? "import { useCart } from '../cart';" : "",
      this.live.composer ? "import { useSaved } from '../saved';" : "",
      this.live.finder ? "import { search } from '../search';" : "",
      themed.size ? `import { ${[...themed].sort((a, b) => a.replace("type ", "").localeCompare(b.replace("type ", ""))).join(", ")} } from '../theme';` : "",
      ...states.map((s) => `import { ${s.name} } from './${s.file}';`),
    ].filter(Boolean);
    const type = ["ready", ...states.map((s) => s.kind)].map((k) => `'${k}'`).join(" | ");
    const args = states.length ? `{ status = 'ready' }: { status?: ${type} }` : "";
    const lines: Line[] = [
      ...imports.map((t) => line(t)),
      line(""),
      ...local.map((t) => line(t)),
      ...(local.length ? [line("")] : []),
      line(`/** Écran « ${comment(screen.name)} », dessiné dans WordMobile. */`),
      line(`export function ${name}(${args}) {`),
      ...(this.nav ? [line("  const nav = useNav();")] : []),
      ...(sheet && colored ? [line(`  const { ${this.inline ? "c, " : ""}styles } = useStyles(makeStyles);`)] : this.inline ? [line("  const c = useColors();")] : []),
      ...indent(state),
      ...states.map((s) => line(`  if (status === '${s.kind}') return <${s.name} />;`)),
      ...indent(notes),
      line("  return ("),
      ...indent(jsx, 4),
      line("  );"),
      line("}"),
    ];
    if (sheet) {
      const pad = colored ? "    " : "  ";
      lines.push(line(""), ...(colored ? [line("const makeStyles = (c: Colors) =>"), line("  StyleSheet.create({")] : [line("const styles = StyleSheet.create({")]));
      for (const s of this.styles) {
        const entries = [...s.props].map(([k, v]) => (k === "..." ? `...${v}` : `${k}: ${v}`));
        const flat = `${pad}${s.name}: { ${entries.join(", ")} },`;
        if (flat.length <= 100) lines.push(line(flat, s.id));
        else lines.push(line(`${pad}${s.name}: {`, s.id), ...entries.map((e) => line(`${pad}  ${e},`, s.id)), line(`${pad}},`, s.id));
      }
      lines.push(line(colored ? "  });" : "});"));
    }
    return fromLines(path, lines, screen.id);
  }

  uses(): Set<string> {
    return this.components;
  }
}

const setter = (name: string): string => `set${name[0].toUpperCase()}${name.slice(1)}`;
const num = (n: number): string => String(Math.round(n * 100) / 100);

/* ---------- Thème ---------- */

const WEIGHT_NAMES: Record<number, string> = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };

function fontFiles(tokens: Tokens) {
  const t = fullTheme(tokens);
  const google = googleFont(t.family);
  const face = (w: number) => {
    const real = google!.weight(w);
    return { path: `${real}${WEIGHT_NAMES[real]}`, name: `${google!.family.replace(/ /g, "")}_${real}${WEIGHT_NAMES[real]}` };
  };
  const pack = google ? `@expo-google-fonts/${google.family.toLowerCase().replace(/ /g, "-")}` : null;
  const weights = [...new Set([600, ...t.fonts.map(([, f]) => f.weight)])].sort((a, b) => a - b);
  const faces = google ? [...new Map(weights.map((w) => [face(w).name, face(w)])).values()] : [];
  return { google, pack, face, faces };
}

function tokensFile(tokens: Tokens): string {
  const t = fullTheme(tokens);
  const { google, face } = fontFiles(tokens);
  const dark = t.dark.filter(([k]) => t.light.some(([x]) => x === k));
  const font = (name: string, f: { size: number; weight: number; lineHeight: number }) =>
    `  ${key(name)}: { ${google ? `fontFamily: '${face(f.weight).name}', ` : ""}fontSize: ${f.size}, ${google ? "" : `fontWeight: '${f.weight}', `}lineHeight: ${f.lineHeight} },`;
  const body = t.fonts.find(([n]) => n === "body")![1];
  const lines = [
    "// Le thème du design : changez-le dans WordMobile, onglet Thème.",
    "",
    "export const lightColors = {",
    ...t.light.map(([k, v]) => `  ${key(k)}: '${v}',`),
    "};",
    "export type Colors = typeof lightColors;",
    "",
    "/** Thème sombre : seules ces couleurs changent. */",
    `export const darkColors: Colors = {`,
    "  ...lightColors,",
    ...dark.map(([k, v]) => `  ${key(k)}: '${v}',`),
    "};",
    "",
    `export const space = [${t.space.join(", ")}] as const;`,
    "",
    "export const radius = {",
    ...t.radius.map(([k, v]) => `  ${key(k)}: ${v},`),
    "};",
    "",
    ...(google ? ["// Chaque graisse est un fichier de police : son nom remplace fontWeight."] : [`// La police « ${comment(t.family)} » n'est pas fournie : celle du téléphone est utilisée.`]),
    "export const font = {",
    ...t.fonts.filter(([n]) => n !== "button").map(([n, f]) => font(n, f)),
    font("button", { ...body, weight: 600 }),
    "} as const;",
    "",
    "export type MotionToken = { duration: number; easing: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'spring' };",
    "/** Rythmes des animations, en millisecondes. */",
    "export const motion = {",
    ...t.motion.map(([k, v]) => `  ${key(k)}: { duration: ${v.duration}, easing: '${v.easing}' },`),
    "} satisfies Record<string, MotionToken>;",
    "",
  ];
  return lines.join("\n");
}

/* ---------- Articles et panier ---------- */

/** Les fiches, celles des lignes ajoutées par un formulaire comprises. */
const withLines = (kit: string): string => kit.replace("articles[id as ArticleId] : undefined", "articles[id as ArticleId] : addedArticle(id)").replace("catalog.article(asked)", "(catalog.article(asked) ?? addedArticle(asked))").replace("import { articles,", "import { addedArticle } from './addedArticle';\n$&");

const articlesFile = (list: Article[], catalog: Catalog | null): string =>
  [
    `export type Article = { title: string; price: string; initials?: string; detail?: string; image?: { src?: string; alt: string }${catalog ? "; row?: string; order?: true" : ""} };`,
    "",
    catalog ? "/** Les articles dessinés, en attendant ceux de la base. `row` : leur identifiant dans la table `articles` ; `order` : une commande d'exemple. */" : "/** Les articles que les écrans montrent. Remplacez-les par vos données. */",
    "export const articles = {",
    ...list.flatMap((a) => {
      const src = imageSrc(a.image?.src);
      return [
        `  ${tsString(a.id)}: {`,
        `    title: ${tsString(a.title)},`,
        `    price: ${tsString(a.price)},`,
        ...(a.initials ? [`    initials: ${tsString(a.initials)},`] : []),
        ...(a.detail ? [`    detail: ${tsString(a.detail)},`] : []),
        ...(a.image ? [`    image: { ${src ? `src: ${tsString(src)}, ` : ""}alt: ${tsString(a.image.alt)} },`] : []),
        ...(catalog?.rows.has(a.id) ? [`    row: ${tsString(catalog.rows.get(a.id)!)},`] : []),
        ...(catalog?.papers.has(a.id) ? ["    order: true,"] : []),
        "  },",
      ];
    }),
    "} satisfies Record<string, Article>;",
    "export type ArticleId = keyof typeof articles;",
    "",
  ].join("\n");

const cartFile = (lines: CartLine[], fees?: number): string =>
  [
    "import type { CartLine } from './cart';",
    "",
    fees === undefined ? "/** Le panier dessiné, à la première ouverture. */" : "/** Le panier dessiné. Avec un serveur, il commence vide ; ces lignes ne servent qu'à compter les totaux. */",
    "export const drawn: CartLine[] = [",
    ...lines.map((l) => `  { id: ${tsString(l.id)}, title: ${tsString(l.title)}, price: ${tsString(l.price)}, quantity: ${l.quantity}${l.option ? `, option: ${tsString(l.option)}` : ""} },`),
    "];",
    ...(fees === undefined ? [] : ["", "/** Ce que le total compte en plus des articles (livraison, service). Le serveur a le même montant, table `fees`. */", `export const fees = ${fees};`]),
    "",
  ].join("\n");

/** Le même panier, au prix de la base. */
const onlineCart = (kit: string): string =>
  kit
    .replace("import { drawn } from './cartItems';", "$&\nimport { useCatalog } from './catalog';")
    .replace("  const { quantities, added } = changes;", "  const { line } = useCatalog();\n  const { quantities } = changes;\n  const added = changes.added.map(line);")
    .replace("drawn.map((l) => ({ ...l, quantity: quantities[l.id] ?? l.quantity }))", "drawn.map((l) => line({ ...l, quantity: quantities[l.id] ?? l.quantity }))");

/** Avec un serveur, un vrai client commence avec un panier vide. */
const emptyCart = (kit: string): string =>
  kit
    .replace("quantities[l.id] ?? l.quantity", "quantities[l.id] ?? (ONLINE ? 0 : l.quantity)")
    .replace("const sum = ", "/** Avec un serveur, un vrai client commence avec un panier vide. */\nconst ONLINE = !!process.env.EXPO_PUBLIC_API_URL;\n\n$&");

/** La même commande, au nom du client connecté. */
const signedApi = (kit: string): string =>
  kit
    .replace("import type { CartLine }", "import { forget, refreshAccount, signedHeaders } from './account';\n$&")
    .replace("headers: { 'Content-Type': 'application/json' }", "headers: { 'Content-Type': 'application/json', ...(await signedHeaders()) }")
    .replace("    if (!answer.ok) {", "    if (answer.status === 401) await forget();\n$&")
    .replace("    done();\n  } catch", "    void refreshAccount();\n$&");

/* ---------- Projet ---------- */

export function reactNativeProject(design: Design, only?: string): GeneratedProject {
  const { pages, statesOf } = splitScreens(design);
  const catalog = catalogOf(design);
  const accounts = design.services ? accountsIn(design) : null;
  const routes = new Set(pages.map((s) => s.id));
  const slug = projectSlug(design);
  const names = new Names(pascal, "Page");
  const fileOf = new Map(pages.map((s) => [s.id, `${names.of(s.id)}Screen`]));
  const used = new Set<string>();
  const screens = pages.flatMap((page): CodeFile[] => {
    const name = fileOf.get(page.id)!;
    const seen = new Set<string>();
    const states = statesOf(page.id).flatMap((s) => {
      // Un seul écran par état : le premier.
      const kind = s.state!.kind;
      if (seen.has(kind)) return [];
      seen.add(kind);
      return [{ kind, name: `${name}${STATE_WORD[kind]}`, file: `${name}.${kind}`, screen: s }];
    });
    const write = (file: string, fn: string, screen: Screen, own: typeof states): CodeFile => {
      if (only !== undefined && screen.id !== only) return { path: "", content: "" };
      const w = new ScreenWriter(design.tokens, routes, liveOf(design, screen), screen, !!design.services, catalog?.screens.get(screen.id) ?? null, new Set([...(catalog?.rows.keys() ?? []), ...(catalog?.papers ?? [])]), accounts?.get(screen.id) ?? null);
      const out = w.file(`src/screens/${file}.tsx`, fn, screen, own);
      w.uses().forEach((u) => used.add(u));
      return out;
    };
    return [write(name, name, page, states), ...states.map((s) => write(s.file, s.name, s.screen, []))];
  });
  // Ce que les composants utilisent entre eux.
  if (used.has("Header")) used.add("Toggle");
  if (used.has("Picture")) used.add("PhotoDrawing");
  if (["Button", "Input", "Picture", "Header", "TabBar", "SearchResults", "Toggle", "CartLines", "AddedLines"].some((c) => used.has(c))) used.add("Icon");
  const cart = cartIn(design);
  const { all, sheets } = articlesIn(design);
  const { adds, answers, opened } = formUse(design);
  const saves = !!accounts || !!catalog || !!cart || used.has("Toggle") || used.has("Sent") || adds || answers;

  const { google, pack, faces } = fontFiles(design.tokens);
  const pkg = JSON.parse(KIT["package.json"]) as { name: string; dependencies: Record<string, string> };
  pkg.name = slug;
  if (!saves) delete pkg.dependencies["@react-native-async-storage/async-storage"];
  const pays = !!design.services && !!cart;
  if (!pays) for (const name of ["expo-linking", "expo-web-browser"]) delete pkg.dependencies[name];
  if (!accounts) delete pkg.dependencies["expo-secure-store"];
  if (!used.has("ProfilePhoto")) for (const name of ["expo-image-manipulator", "expo-image-picker"]) delete pkg.dependencies[name];
  if (!used.has("Scene")) delete pkg.dependencies["expo-gl"];
  if (pack) pkg.dependencies[pack] = "^0.4.1";
  pkg.dependencies = Object.fromEntries(Object.entries(pkg.dependencies).sort(([a], [b]) => (a < b ? -1 : 1)));

  const app = [
    ...(pack ? faces.map((f) => `import { ${f.name} } from '${pack}/${f.path}';`) : []),
    "import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';",
    "import { createNativeStackNavigator } from '@react-navigation/native-stack';",
    ...(google ? ["import { useFonts } from 'expo-font';"] : []),
    "import { SafeAreaProvider } from 'react-native-safe-area-context';",
    "",
    "import { Frame } from './src/components/Frame';",
    "import type { Routes } from './src/navigation/routes';",
    "import { ANIMATIONS } from './src/navigation/useNav';",
    ...pages.map((s) => `import { ${fileOf.get(s.id)} } from './src/screens/${fileOf.get(s.id)}';`),
    ...(pays ? ["import { usePaying } from './src/api';"] : []),
    ...(accounts ? ["import { useAccountRefresh } from './src/account';"] : []),
    ...(catalog ? ["import { useRefresh } from './src/catalog';"] : []),
    ...(saves ? ["import { useRestored } from './src/saved';"] : []),
    "import { useColors, useScheme } from './src/theme';",
    "",
    "const Stack = createNativeStackNavigator<Routes>();",
    "",
    "export default function App() {",
    ...(google ? [`  const [ready, failed] = useFonts({ ${faces.map((f) => f.name).join(", ")} });`] : []),
    ...(saves ? ["  const restored = useRestored();"] : []),
    ...(catalog ? ["  useRefresh(restored);"] : []),
    ...(accounts ? ["  useAccountRefresh(restored);"] : []),
    ...(pays ? ["  usePaying(restored);"] : []),
    "  const c = useColors();",
    "  const base = useScheme() === 'dark' ? DarkTheme : DefaultTheme;",
    ...(google ? ["  if (!ready && !failed) return null;"] : []),
    ...(saves ? ["  if (!restored) return null;"] : []),
    "  return (",
    "    <SafeAreaProvider>",
    "      <NavigationContainer theme={{ ...base, colors: { ...base.colors, background: c.background, primary: c.primary, text: c.text } }}>",
    "        <Stack.Navigator screenOptions={({ route }) => ({ headerShown: false, animation: ANIMATIONS[route.params?.transition ?? 'push'] })}>",
    ...pages.flatMap((s) => [
      `          <Stack.Screen name="${s.id}">`,
      "            {() => (",
      `              <Frame${s.theme ? ` scheme="${s.theme}"` : ""}>`,
      `                <${fileOf.get(s.id)} />`,
      "              </Frame>",
      "            )}",
      "          </Stack.Screen>",
    ]),
    "        </Stack.Navigator>",
    "      </NavigationContainer>",
    "    </SafeAreaProvider>",
    "  );",
    "}",
    "",
  ].join("\n");
  const routesFile = [
    "/** Les écrans de l'application. */",
    "export type ScreenId =",
    ...pages.map((s, i) => `  | ${tsString(s.id)}${i === pages.length - 1 ? ";" : ""}`),
    "",
    "export type Routes = Record<ScreenId, { transition?: 'push' | 'modal' | 'fade' | 'none'; article?: string } | undefined>;",
    "",
  ].join("\n");
  const appJson = { expo: { name: design.project, slug, version: "1.0.0", ...(pays ? { scheme: slug } : {}), orientation: "portrait", userInterfaceStyle: "automatic", ios: { supportsTablet: true }, web: { bundler: "metro" }, plugins: ["expo-font", ...(accounts ? ["expo-secure-store"] : []), ...(pays ? ["expo-web-browser"] : []), ...(used.has("ProfilePhoto") ? [["expo-image-picker", { photosPermission: "Pour choisir votre photo de profil.", cameraPermission: false, microphonePermission: false }]] : [])] } };
  const file = (path: string, content: string): CodeFile => ({ path, content });
  const run = ["npm install", "npx expo start"];
  const food = screens.some((f) => /(['"])utensils\1/.test(f.content));
  return {
    target: "react-native",
    slug,
    run,
    files: [
      ...screens,
      file("App.tsx", app),
      file("src/theme/tokens.ts", tokensFile(design.tokens)),
      file("src/theme/index.tsx", KIT["src/theme/index.tsx"]),
      file("src/navigation/routes.ts", routesFile),
      file("src/navigation/useNav.ts", KIT["src/navigation/useNav.ts"]),
      file("src/components/Frame.tsx", KIT["src/components/Frame.tsx"]),
      file("src/components/motion.tsx", KIT["src/components/motion.tsx"]),
      ...[...used].sort().map((c) => file(`src/components/${c}.tsx`, KIT[`src/components/${c === "Icon" && food ? "Icon.food" : c}.tsx`])),
      ...(used.has("Picture") ? [file("src/photos.ts", tsPhotos(design))] : []),
      ...(saves ? [file("src/saved.ts", KIT["src/saved.ts"])] : []),
      ...(adds ? [file("src/added.ts", KIT["src/added.ts"])] : []),
      ...(answers ? [file("src/answers.ts", KIT["src/answers.ts"])] : []),
      ...(cart || sheets.size || answers ? [file("src/money.ts", KIT["src/money.ts"])] : []),
      ...(sheets.size ? [file("src/article.ts", (opened ? withLines : String)(KIT[catalog ? "src/article.online.ts" : "src/article.ts"])), ...(opened ? [file("src/addedArticle.ts", KIT["src/addedArticle.ts"])] : []), file("src/articles.ts", articlesFile([...all.values()], catalog))] : []),
      ...(accounts ? [file("src/account.ts", KIT["src/account.ts"])] : []),
      ...(catalog ? [file("src/catalog.ts", KIT["src/catalog.ts"])] : []),
      ...(cart ? [file("src/cart.ts", design.services ? emptyCart(catalog ? onlineCart(KIT["src/cart.ts"]) : KIT["src/cart.ts"]) : KIT["src/cart.ts"]), file("src/cartItems.ts", cartFile(cart.lines, design.services && cart.fees)), ...(design.services ? [file("src/api.ts", accounts ? signedApi(KIT["src/api.ts"]) : KIT["src/api.ts"])] : [])] : []),
      ...(used.has("SearchResults") ? [file("src/search.ts", KIT["src/search.ts"])] : []),
      ...photoFiles(design),
      file("index.ts", KIT["index.ts"]),
      file("package.json", `${JSON.stringify(pkg, null, 2)}\n`),
      file("app.json", `${JSON.stringify(appJson, null, 2)}\n`),
      file("tsconfig.json", design.services ? KIT["tsconfig.kit.json"].replace(/\n}\s*$/, ',\n  "exclude": ["node_modules", "server"]\n}\n') : KIT["tsconfig.kit.json"]),
      file(".gitignore", KIT["gitignore"]),
      file("README.md", readme(design, run)),
    ],
  };
}

function readme(design: Design, run: string[]): string {
  return `# ${comment(design.project)}

Application React Native (Expo), écrite par WordMobile à partir du design.

## La lancer

\`\`\`sh
${run.join("\n")}
\`\`\`

Installez l'application gratuite **Expo Go** sur votre téléphone, puis mettez-le
sur le même Wi-Fi que l'ordinateur. Scannez le QR code avec Expo Go (Android) ou
l'appareil photo (iPhone), et acceptez l'accès au réseau local.

## Où est quoi

- \`src/screens\` : un fichier par écran du design. Le \`testID\` d'un élément est
  son identifiant dans WordMobile.
- \`src/theme/tokens.ts\` : couleurs, espaces, arrondis, polices, rythmes.
- \`src/components\` : bouton, champ, barre d'onglets, graphique...
- \`src/search.ts\` : ce que font les barres de recherche et les filtres. Chaque
  écran leur donne ses textes ; remplacez-les par vos données.
- \`src/saved.ts\` : ce qui reste sur le téléphone (favoris, messages, panier, formulaires).
- \`App.tsx\` et \`src/navigation\` : les écrans et le passage de l'un à l'autre.

Un écran qui a des états les montre avec \`status\`, par exemple
\`<AccueilScreen status="loading" />\` pendant que les données arrivent.
`;
}
