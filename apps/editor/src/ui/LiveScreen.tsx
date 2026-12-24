/** Un écran qu'on essaie : il garde ce qui est tapé, choisi et allumé tant qu'il est ouvert. */
import { useMemo, useState } from "react";
import { behaviorOf, elsewhere, matches, type Behavior } from "../model/behavior";
import type { Theme } from "../model/tokens";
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

export function LiveScreen({ screen, design, theme, state, spot, active }: { screen: Screen; design: Design; theme: Theme; state: FlowState; spot?: string | null; active: boolean }) {
  const behavior = useMemo(() => behaviorOf(screen), [screen]);
  const others = useMemo(() => (behavior.finder?.inputs.length ? elsewhere(design, screen) : []), [behavior, design, screen]);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const [sent, setSent] = useState<string[]>([]);

  const { finder, composer } = behavior;
  // Tous les champs de recherche d'un écran partagent leur texte.
  const field = (id: string) => (finder?.inputs.includes(id) ? finder.inputs[0] : id);
  const read = (id: string) => (Object.hasOwn(typed, field(id)) ? typed[field(id)] : "");
  const picked: Live["picked"] = (c) => (Object.hasOwn(picks, c.id) ? picks[c.id] : c.initial);
  const query = finder?.inputs.length ? read(finder.inputs[0]) : "";
  const filters = behavior.choices.map((c) => c.words?.[picked(c)] ?? "");

  const live: Live = {
    behavior,
    typed: read,
    type: (id, text) => setTyped((t) => ({ ...t, [field(id)]: text })),
    picked,
    pick: (c, i) => setPicks((p) => ({ ...p, [c.id]: c.initial < 0 && picked(c) === i ? -1 : i })),
    on,
    toggle: (key) =>
      setOn((s) => {
        const next = new Set(s);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    query,
    ...hiddenBy(behavior, [query, ...filters]),
    elsewhere: others,
    sent,
    send: () => {
      const text = composer ? read(composer.input).trim() : "";
      if (!text) return;
      setSent((m) => [...m, text]);
      setTyped((t) => ({ ...t, [composer!.input]: "" }));
    },
    inert: state.inert,
  };
  return <ScreenView root={screen.root} tokens={design.tokens} theme={screen.theme ?? theme} onLink={state.follow} spot={active ? spot : null} animate live={live} />;
}
