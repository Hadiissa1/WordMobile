/** Un écran qu'on essaie : il garde ce qui est tapé, choisi et allumé tant qu'il est ouvert. */
import { useMemo, useState } from "react";
import { behaviorOf, elsewhere, marksOf, matches, withMarks, type Behavior } from "../model/behavior";
import { articlesIn, openArticle, sheetFor } from "../model/article";
import { addArticle, cartIn, cartText, changeLine, emptyCart, linesIn, NEW_CART, savedName, type CartState } from "../model/cart";
import { formsIn, lineOf, NO_FORMS, sayAnswer, type Source } from "../model/form";
import type { Theme } from "../model/tokens";
import { findById, walk } from "../model/tree";
import type { Design, Screen } from "../model/types";
import type { Live } from "../render/live";
import { ScreenView } from "../render/Renderer";
import type { FlowState } from "./useFlow";

/** Ce que la recherche et les filtres cachent. */
function hiddenBy(b: Behavior, queries: string[]): { hidden: Set<string>; none: boolean } {
  const hidden = new Set<string>();
  const asked = queries.filter((q) => q.trim());
  if (!b.finder || !asked.length) return { hidden, none: false };
  for (const item of b.finder.items) if (!asked.every((q) => matches(item.text, q))) hidden.add(item.id);
  const none = hidden.size === b.finder.items.length;
  for (const [zone, items] of b.finder.zones) if (items.every((id) => hidden.has(id))) hidden.add(zone);
  return { hidden, none };
}

const NONE: string[] = [];
const NO_LINKS: ReadonlyMap<string, string> = new Map();
const flip = (list: Iterable<string>, key: string): string[] => {
  const next = new Set(list);
  if (!next.delete(key)) next.add(key);
  return [...next];
};

export function LiveScreen({ screen: page, article, design, theme, state, spot, active }: { screen: Screen; article?: string; design: Design; theme: Theme; state: FlowState; spot?: string | null; active: boolean }) {
  const screen = useMemo(() => sheetFor(design, page, article), [design, page, article]);
  const articles = articlesIn(design);
  const sheet = articles.sheets.get(page.id);
  const open = (article !== undefined && sheet && openArticle(articles.all, article)) || sheet?.drawn;
  const behavior = useMemo(() => behaviorOf(screen), [screen]);
  const others = useMemo(() => (behavior.finder?.inputs.length ? elsewhere(design, screen) : []), [behavior, design, screen]);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [playing, setPlaying] = useState<ReadonlySet<string>>(new Set());
  const { saved, save } = state;
  const own = (name: string) => savedName(screen, open && open !== sheet?.drawn ? `${name}/${open.id}` : name);
  const inbox = own("messages");
  const sent = (saved[inbox] as string[] | undefined) ?? NONE;
  const liked = (saved[own("favoris")] as string[] | undefined) ?? NONE;
  const cart = cartIn(design);
  const here = cart?.screens.get(screen.id);

  const forms = formsIn(design).get(page.id) ?? NO_FORMS;

  const { finder, composer } = behavior;
  // Tous les champs de recherche d'un écran partagent leur texte.
  const field = (id: string) => (finder?.inputs.includes(id) ? finder.inputs[0] : id);
  const read = (id: string) => (Object.hasOwn(typed, field(id)) ? typed[field(id)] : "");
  const picked: Live["picked"] = (c) => (Object.hasOwn(picks, c.id) ? picks[c.id] : c.initial);
  const query = finder?.inputs.length ? read(finder.inputs[0]) : "";
  const filters = behavior.choices.map((c) => c.words?.[picked(c)] ?? "");

  const now = (saved.cart as CartState | undefined) ?? NEW_CART;
  const lines = cart ? linesIn(cart, now) : [];
  const hidden = hiddenBy(behavior, [query, ...filters]);
  // Les lignes ajoutées se cherchent et se filtrent comme les autres ; la liste reste tant qu'il en reste une.
  const receivers = forms.receivers.map((r) => {
    const all = ((saved[`added/${r.form}`] as string[] | undefined) ?? NONE).map((text, i) => ({ i, text }));
    const asked = finder ? [query, ...filters].filter((q) => q.trim()) : NONE;
    return { ...r, lines: all.filter((l) => asked.every((q) => matches(l.text, q))) };
  });
  for (const r of receivers)
    if (r.lines.length) {
      hidden.none = false;
      walk(screen.root, (e) => void (finder?.zones.has(e.id) && findById(e, r.into) && hidden.hidden.delete(e.id)));
    }
  for (const l of lines) if (!l.quantity && here?.lines.has(l.id)) hidden.hidden.add(l.id);

  for (const [id, { choice, i }] of marksOf(behavior.choices)) if (picked(choice) !== i) hidden.hidden.add(id);
  const root = useMemo(() => withMarks(screen.root, behavior.choices), [screen, behavior]);
  const links = articles.links.get(page.id) ?? NO_LINKS;

  /** Ce que dit un choix, un champ ou la fiche au moment de valider. */
  const answer = (from: Source): string => {
    if ("input" in from) return read(from.input);
    if ("article" in from) return open?.[from.article] ?? "";
    return from.choice.labels[picked(from.choice)] ?? "";
  };
  const answers = (saved.answers as Record<string, string> | undefined) ?? {};

  const live: Live = {
    behavior,
    typed: read,
    type: (id, text) => setTyped((t) => ({ ...t, [field(id)]: text })),
    picked,
    pick: (c, i) => setPicks((p) => ({ ...p, [c.id]: c.initial < 0 && picked(c) === i ? -1 : i })),
    on: new Set([...playing, ...liked]),
    toggle: (key) => {
      const kind = behavior.toggles.get(key);
      // Un cœur reste allumé d'un écran à l'autre ; une lecture s'arrête avec le sien.
      if (kind === "play" || kind === "pause") setPlaying((s) => new Set(flip(s, key)));
      else save(own("favoris"), NONE, (l) => flip(l, key));
    },
    query,
    ...hidden,
    elsewhere: others,
    sent,
    send: () => {
      const text = composer ? read(composer.input).trim() : "";
      if (!text) return;
      save(inbox, NONE, (m) => [...m, text]);
      setTyped((t) => ({ ...t, [composer!.input]: "" }));
    },
    cart:
      cart && here
        ? {
            on: here,
            added: now.added,
            empty: lines.every((l) => !l.quantity),
            text: (id, text) => cartText(cart, now, here, id, text),
            add: (id) => save<CartState>("cart", NEW_CART, (s) => addArticle(cart, s, open && here.adds.get(id)!.title === sheet?.drawn.title ? open : here.adds.get(id)!, here.options.map((c) => c.labels[picked(c)]).join(", "))),
            change: (line, by) => save<CartState>("cart", NEW_CART, (s) => changeLine(cart, s, line, by)),
            clear: () => save<CartState>("cart", NEW_CART, (s) => emptyCart(cart, s)),
          }
        : null,
    say: (id, text) => (forms.quotes.get(id) ?? []).reduce((t, q) => sayAnswer(t, q.drawn, answers[q.name]), text),
    submit: (id) => {
      const kept = forms.keeps.get(id);
      if (kept) save<Record<string, string>>("answers", {}, (now) => ({ ...now, ...Object.fromEntries(kept.map((a) => [a.name, answer(a.source)])) }));
      const line = lineOf((forms.adds.get(id) ?? []).map(answer));
      if (line) save(`added/${page.id}`, NONE, (l) => [...l, line]);
    },
    receiver: (after) => receivers.find((r) => r.after === after),
    removeLine: (form, i) => save(`added/${form}`, NONE, (l) => l.filter((_, n) => n !== i)),
    opens: sheet && open ? new Map([...links, ...[...sheet.carries].map((id): [string, string] => [id, open.id])]) : links,
    articleOf: (e) => articles.links.get(e.screenId)?.get(e.id),
    inert: state.inert,
  };
  return <ScreenView root={root} tokens={design.tokens} theme={screen.theme ?? theme} onLink={state.follow} spot={active ? spot : null} animate live={live} />;
}
