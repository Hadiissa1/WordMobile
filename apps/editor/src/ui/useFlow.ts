/** Navigation simulée de l'onglet « Parcours » (étape 10). */
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { goBack, keepExisting, openScreen, openTab, placeFlow, startFlow, type Flow, type Link } from "../model/links";
import type { Design, Screen } from "../model/types";

/** Durée d'une transition de l'aperçu, en ms (même valeur dans editor.css). */
export const FLOW_MS = 300;

export interface FlowState {
  flow: Flow;
  /** Écran affiché. */
  current: Screen;
  follow: (to: string | null, how: { transition?: Link["transition"]; tab?: boolean; article?: string }) => void;
  restart: () => void;
  /** Pose le parcours à un moment d'un scénario. */
  place: (stack: { screenId: string; transition: Link["transition"] }[]) => void;
  /** Vrai un instant après un toucher sans effet : les zones reliées s'éclairent. */
  hint: boolean;
  miss: () => void;
  /** Bouton touché qui n'ouvre rien. */
  inert: (label: string) => void;
  /** Ce que l'application garde d'un écran à l'autre : favoris, messages, panier. */
  saved: Readonly<Record<string, unknown>>;
  save: <T>(name: string, first: T, next: (now: T) => T) => void;
  /** Dit pourquoi un toucher n'a rien fait. */
  message: string | null;
}

export function useFlow(design: Design, screen: Screen | undefined, active: boolean): FlowState {
  const first = screen?.id ?? design.screens[0].id;
  const [raw, setFlow] = useState<Flow>(() => startFlow(first));
  const [saved, setSaved] = useState<Readonly<Record<string, unknown>>>({});
  const [hint, setHint] = useState(0);
  const [said, setSaid] = useState<{ text: string } | null>(null);
  const setMessage = useCallback((text: string | null) => setSaid(text === null ? null : { text }), []);
  const flow = useMemo(() => keepExisting(raw, design), [raw, design]);

  // On part de l'écran ouvert dans l'éditeur, à chaque ouverture de l'onglet.
  const restart = useCallback(() => {
    setFlow((f) => startFlow(first, f.next));
    setSaved({});
    setMessage(null);
  }, [first, setMessage]);
  // Avant l'affichage : un toucher immédiat ne doit pas être effacé par ce départ.
  useLayoutEffect(() => {
    if (active) restart();
  }, [active, restart]);

  const leaving = flow.leaving?.key;
  useEffect(() => {
    if (leaving === undefined) return;
    const t = setTimeout(() => setFlow((f) => (f.leaving?.key === leaving ? { ...f, leaving: null } : f)), FLOW_MS);
    return () => clearTimeout(t);
  }, [leaving]);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 6000);
    return () => clearTimeout(t);
  }, [said]);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(0), 700);
    return () => clearTimeout(t);
  }, [hint]);

  return {
    flow,
    current: design.screens.find((s) => s.id === flow.stack.at(-1)!.screenId) ?? design.screens[0],
    follow: (to, { transition = "push", tab, article }) => {
      setMessage(to === null && flow.stack.length < 2 ? "Rien avant cet écran : c'est le départ du parcours." : null);
      setFlow(to === null ? goBack(flow) : tab ? openTab(flow, to) : openScreen(flow, to, transition, article));
    },
    restart,
    place: (stack) => {
      setMessage(null);
      setFlow((f) => placeFlow(f, stack));
    },
    hint: hint > 0,
    miss: () => setHint((n) => n + 1),
    inert: (label) => {
      setMessage(`« ${label} » n'a pas encore de page.`);
      setHint((n) => n + 1);
    },
    saved,
    save: (name, start, next) => setSaved((s) => ({ ...s, [name]: next(Object.hasOwn(s, name) ? (s[name] as typeof start) : start) })),
    message: said?.text ?? null,
  };
}
