import { describe, expect, it } from "vitest";
import type { AiProposal } from "../src/api/client";
import { same } from "../src/model/history";
import { initialState, reducer } from "../src/model/store";
import { countUnits, decide, itemAt, reviewItems, reviewViews, startReview, take, unitsOf, type Review } from "../src/model/review";
import { allIds, countElements, findById, findParent, insertElement, removeElement, updateElement, updateStyle, walk } from "../src/model/tree";
import { isContainer, type Design, type Element } from "../src/model/types";
import { shopyline } from "./helpers";

const text = (id: string, content = id): Element => ({ id, type: "text", content });
const box = (id: string, children: Element[], more: object = {}): Element => ({ id, type: "column", children, ...more }) as Element;
const card = (id: string, children: Element[]): Element => ({ id, type: "card", children }) as Element;

function designOf(root: Element): Design {
  const d = shopyline();
  return { ...d, screens: [{ ...d.screens[0], root }, ...d.screens.slice(1)] };
}
function review(design: Design, element: Element, more: Partial<AiProposal> = {}): Review {
  const r = startReview(design, { tokens: {}, screen_id: design.screens[0].id, element, changes: [], ...more });
  if (!r.ok || !r.review) throw new Error("pas de relecture");
  return r.review;
}
const root = (d: Design) => d.screens[0].root;
const kinds = (r: Review, at: Element) => reviewItems(r, at).map((i) => `${i.kind} ${i.id}`);
const pick = (r: Review, at: Element, id: string) => reviewItems(r, at).find((i) => i.id === id)!.units.map((u) => u.unit);

/** Tirage reproductible (mulberry32). */
function dice(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (n: number) => Math.floor(next() * n);
}
/** Un arbre au hasard : ids tirés dans `ids`, chacun une fois au plus. */
function tree(roll: (n: number) => number, ids: string[]): Element {
  let out = box("root", []);
  for (const id of ids) {
    if (!roll(4)) continue;
    const boxes: string[] = [];
    walk(out, (e) => isContainer(e) && boxes.push(e.id));
    const el = roll(2) ? text(id, `${id}${roll(2)}`) : box(id, [], roll(2) ? { type: "card" } : {});
    if (!roll(3)) el.style = { opacity: roll(3) / 2 };
    const parentId = boxes[roll(boxes.length)];
    const parent = findById(out, parentId)!;
    out = insertElement(out, parentId, el, roll((isContainer(parent) ? parent.children.length : 0) + 1));
  }
  return out;
}
const unique = (el: Element) => allIds(el).size === countElements(el);

describe("changements un par un", () => {
  it("quel que soit l'ordre, tout accepter donne la proposition et tout refuser rend l'original", () => {
    const names = [..."abcdefghij"];
    for (let seed = 1; seed <= 1500; seed++) {
      const roll = dice(seed);
      const shuffled = [...names].sort(() => roll(3) - 1);
      const [a, b] = [tree(roll, names), tree(roll, shuffled)];
      for (const mode of ["accepter", "refuser", "mélanger"]) {
        let [x, y] = [a, b];
        let turns = 0;
        for (let units = unitsOf(x, y); units.length; units = unitsOf(x, y)) {
          const u = units[roll(units.length)];
          const [px, py] = [x, y];
          if (mode === "accepter" || (mode === "mélanger" && roll(2))) x = take(x, y, u);
          else y = take(y, x, u);
          if ((x === px && y === py) || !unique(x) || !unique(y) || ++turns > 60) throw new Error(`essai ${seed}, ${mode} : ${JSON.stringify(u)}\n${JSON.stringify(px)}\n${JSON.stringify(py)}`);
        }
        const want = mode === "accepter" ? b : mode === "refuser" ? a : y;
        if (!same(x, want)) throw new Error(`essai ${seed}, ${mode} : résultat différent`);
      }
    }
  });

  it("des retouches à la main pendant la relecture n'y changent rien : arbre toujours correct, relecture qui se termine", () => {
    const names = [..."abcdefgh"];
    for (let seed = 1; seed <= 600; seed++) {
      const roll = dice(seed);
      const [a, b] = [tree(roll, names), tree(roll, [...names].reverse())];
      const start = designOf(a);
      let reviews: Review[] = [{ id: "r", screenId: start.screens[0].id, before: a, after: b, tokens: {}, why: [] }];
      let d = start;
      for (let turn = 0; reviews.length; turn++) {
        const ids = [...allIds(root(d))].filter((id) => id !== "root");
        const id = ids[roll(ids.length)];
        let now = root(d);
        if (id && !roll(3)) now = roll(2) ? removeElement(now, id) : updateStyle(now, id, { flex: turn });
        // Un id que la proposition voulait prendre.
        const free = names.find((n) => !allIds(now).has(n));
        if (free && !roll(4)) now = insertElement(now, "root", text(free, "à moi"));
        d = { ...d, screens: d.screens.map((s, i) => (i ? s : { ...s, root: now })) };
        const items = reviewItems(reviews[0], now);
        reviewViews(d, reviews[0], items);
        if (!items.length) break;
        const units = items[roll(items.length)].units.map((u) => u.unit);
        const r = decide(d, reviews, reviews[0], units, !!roll(2));
        if (!unique(root(r.design)) || turn > 80) throw new Error(`essai ${seed}, tour ${turn}`);
        [d, reviews] = [r.design, r.reviews];
      }
    }
  });
});

describe("relire une proposition", () => {
  const base = () => designOf(box("page", [text("title", "Bonjour"), text("sub", "Ancien"), box("zone", [text("a"), text("b")])]));

  it("nomme chaque changement, avec la raison donnée par l'IA", () => {
    const d = base();
    const r = review(d, box("page", [text("title", "Salut"), card("promo", [text("new")]), box("zone", [text("b"), text("a")], { gap: "space.2" })]), { changes: [{ id: "title", why: "Plus chaleureux" }, { why: "Général" }] });
    // Dans l'ordre de l'écran ; « a, b » devenu « b, a » : un seul des deux a bougé.
    expect(kinds(r, root(d)).filter((k) => !k.startsWith("moved"))).toEqual(["changed title", "removed sub", "added promo", "changed zone"]);
    expect(kinds(r, root(d)).filter((k) => k.startsWith("moved"))).toHaveLength(1);
    const title = reviewItems(r, root(d)).find((i) => i.id === "title")!;
    expect(title.units[0].text).toContain("Bonjour");
    expect(title.units[0].text).toContain("Salut");
    expect(title.why).toEqual(["Plus chaleureux"]);
    // Le design n'a pas bougé.
    expect(root(d)).toEqual(root(base()));
  });

  it("accepter l'un et refuser l'autre", () => {
    const d = base();
    const r = review(d, box("page", [text("title", "Salut"), box("zone", [text("a"), text("b")])]));
    const one = decide(d, [r], r, pick(r, root(d), "title"), true);
    expect(findById(root(one.design), "title")).toEqual(text("title", "Salut"));
    expect(findById(root(one.design), "sub")).toBeTruthy();
    const left = one.reviews[0];
    expect(kinds(left, root(one.design))).toEqual(["removed sub"]);
    const two = decide(one.design, one.reviews, left, pick(left, root(one.design), "sub"), false);
    expect(two.reviews).toEqual([]);
    expect(two.design).toBe(one.design);
  });

  it("accepter un élément déplacé dans une carte proposée accepte la carte", () => {
    const d = base();
    const r = review(d, box("page", [text("title", "Bonjour"), card("promo", [text("sub", "Ancien"), text("new")]), box("zone", [text("a"), text("b")])]));
    expect(kinds(r, root(d)).sort()).toEqual(["added promo", "moved sub"]);
    const moved = decide(d, [r], r, pick(r, root(d), "sub"), true);
    expect(findParent(root(moved.design), "sub")!.parent.id).toBe("promo");
    expect(moved.reviews).toEqual([]);
    // La carte seule : « sub » reste où il est.
    const alone = decide(d, [r], r, pick(r, root(d), "promo"), true);
    expect(findParent(root(alone.design), "sub")!.parent.id).toBe("page");
    expect(countElements(findById(root(alone.design), "promo")!)).toBe(2);
    // Refuser la carte refuse aussi ce qui devait y entrer.
    const no = decide(d, [r], r, pick(r, root(d), "promo"), false);
    expect(no.reviews).toEqual([]);
    expect(no.design).toBe(d);
  });

  it("retirer un conteneur sort d'abord ce que la proposition garde", () => {
    const d = base();
    const r = review(d, box("page", [text("title", "Bonjour"), text("sub", "Ancien"), text("a")]));
    const out = decide(d, [r], r, pick(r, root(d), "zone"), true);
    expect([...allIds(root(out.design))]).toEqual(["page", "title", "sub", "a"]);
  });

  it("garde les retouches faites à la main pendant la relecture", () => {
    const d = base();
    const r = review(d, box("page", [text("title", "Salut"), text("sub", "Nouveau"), box("zone", [text("a"), text("b")])]));
    let mine = updateStyle(root(d), "title", { opacity: 0.5 });
    mine = updateElement(mine, "a", { content: "retouché" });
    mine = removeElement(mine, "sub");
    const now = designOf(mine);
    // La retouche n'est pas un changement à relire ; un élément supprimé ne revient pas.
    expect(kinds(r, mine)).toEqual(["changed title"]);
    const out = decide(now, [r], r, "all", true);
    expect(findById(root(out.design), "title")).toEqual({ ...text("title", "Salut"), style: { opacity: 0.5 } });
    expect(findById(root(out.design), "a")).toEqual(text("a", "retouché"));
    expect(findById(root(out.design), "sub")).toBeNull();
  });

  it("garde une note posée pendant la relecture, et annonce celles qui partiraient", () => {
    const d = base();
    const r = review(d, box("page", [text("title", "Salut"), box("zone", [text("a"), text("b")])]));
    const mine = updateElement(updateElement(root(d), "title", { notes: [{ text: "Une ligne" }] }), "sub", { notes: [{ text: "Garder" }] });
    expect(reviewItems(r, mine).find((i) => i.id === "sub")!.units[0].text).toContain("sa note");
    const out = decide(designOf(mine), [r], r, pick(r, mine, "title"), true);
    expect(findById(root(out.design), "title")!.notes).toEqual([{ text: "Une ligne" }]);
  });

  it("n'ajoute que les tokens dont un changement accepté se sert", () => {
    const d = base();
    const el = box("page", [{ ...text("title", "Bonjour"), style: { color: "color.mint" } } as Element, text("sub", "Ancien"), box("zone", [text("a"), text("b")], { style: { bg: "color.rose" } })]);
    const r = review(d, el, { tokens: { color: { mint: "#10B981", rose: "#FB7185", unused: "#000000" }, dark: { color: { mint: "#34D399" } } } });
    const out = decide(d, [r], r, pick(r, root(d), "title"), true).design;
    expect(out.tokens.color.mint).toBe("#10B981");
    expect(out.tokens.dark?.color.mint).toBe("#34D399");
    expect(out.tokens.color.rose).toBeUndefined();
    expect(decide(d, [r], r, "all", true).design.tokens.color.unused).toBeUndefined();
    expect(decide(d, [r], r, "all", false).design).toBe(d);
  });

  it("traite ensemble les colonnes et les lignes d'un tableau", () => {
    const table = (columns: string[], rows: string[][]) => ({ id: "t", type: "table", columns, rows }) as Element;
    const d = designOf(box("page", [table(["A"], [["1"]])]));
    const r = review(d, box("page", [table(["A", "B"], [["1", "2"]])]));
    expect(countUnits(reviewItems(r, root(d)))).toBe(1);
  });

  it("change un conteneur en élément simple, et l'inverse", () => {
    const d = base();
    const r = review(d, box("page", [box("title", [text("deep")]), text("sub", "Ancien"), text("zone", "plat")]));
    const all = decide(d, [r], r, "all", true);
    expect(all.reviews).toEqual([]);
    expect(root(all.design)).toEqual(r.after);
    const deep = decide(d, [r], r, pick(r, root(d), "deep"), true);
    expect(findParent(root(deep.design), "deep")!.parent.id).toBe("title");
  });

  it("une proposition identique n'a rien à relire", () => {
    const d = base();
    expect(startReview(d, { tokens: {}, screen_id: d.screens[0].id, element: root(d), changes: [] })).toMatchObject({ ok: true, review: null });
  });

  it("montre ce qui part à côté de ce qui arrive", () => {
    const d = base();
    const r = review(d, box("page", [text("title", "Salut"), box("zone", [text("a"), text("b")])]));
    const items = reviewItems(r, root(d));
    const { marked, after } = reviewViews(d, r, items)!;
    expect(isContainer(marked.root) && marked.root.children.map((c) => c.id)).toEqual(["title~", "title", "sub", "zone"]);
    expect(marked.marks.get("title~")).toBe("removed");
    expect(marked.marks.get("sub")).toBe("removed");
    expect(after.root).toEqual(r.after);
    expect(itemAt(marked.root, items, "title~")).toBe("title");
    expect(itemAt(marked.root, items, "a")).toBeNull();
  });
});

describe("annuler pendant la relecture", () => {
  it("défait une décision, puis la proposition elle-même", () => {
    const d = designOf(box("page", [text("title", "Bonjour"), text("sub")]));
    const r = review(d, box("page", [text("title", "Salut"), text("sub", "Autre")]));
    let s = reducer(initialState(d), { type: "edit", design: d, reviews: [r] });
    expect(s.design).toBe(d);
    const next = decide(s.design, s.reviews, r, pick(r, root(d), "title"), true);
    s = reducer(s, { type: "edit", ...next });
    s = reducer(s, { type: "undo" });
    expect(s.reviews).toEqual([r]);
    expect(s.design).toBe(d);
    s = reducer(s, { type: "undo" });
    expect(s.reviews).toEqual([]);
    s = reducer(s, { type: "redo" });
    expect(s.reviews).toEqual([r]);
  });

  it("un écran supprimé emporte sa relecture, et la retrouve en annulant", () => {
    const d = shopyline();
    const two: Design = { ...d, screens: [...d.screens, { ...d.screens[0], id: "autre" }] };
    const r: Review = { id: "r", screenId: "autre", before: text("x"), after: text("x", "y"), tokens: {}, why: [] };
    let s = initialState(two, [r]);
    s = reducer(s, { type: "edit", design: d });
    expect(s.reviews).toEqual([]);
    expect(reducer(s, { type: "undo" }).reviews).toEqual([r]);
  });
});
