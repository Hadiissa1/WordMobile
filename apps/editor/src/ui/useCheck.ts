/**
 * Vérifications (étape 12). Chaque écran est affiché hors de la vue, à chaque
 * taille et dans chaque thème, puis mesuré. Un écran qui n'a pas changé n'est
 * pas mesuré de nouveau. Rien ne tourne tant que l'onglet est fermé.
 */
import { createElement, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { inspect } from "../check/inspect";
import { checkScreen, checkTheme, enlarged, setupsOf, SIZES, type Finding } from "../check/rules";
import type { Design, Screen, Tokens } from "../model/types";
import { ScreenView } from "../render/Renderer";

/** Attente après le dernier changement. */
const QUIET_MS = 200;

export interface CheckState {
  /** Constats sur le thème. */
  theme: Finding[];
  /** Constats par écran ; absent : pas encore vérifié. */
  screens: ReadonlyMap<Screen, Finding[]>;
  running: boolean;
}

const pause = () => new Promise((done) => setTimeout(done));

/** Affiche et mesure un écran ; laisse souffler la page entre deux affichages. */
export async function measureScreen(screen: Screen, tokens: Tokens, stopped: () => boolean): Promise<Finding[] | null> {
  const host = document.createElement("div");
  host.className = "check-source";
  host.setAttribute("aria-hidden", "true");
  document.body.append(host);
  const root = createRoot(host);
  try {
    const big = enlarged(tokens);
    const probes = [];
    for (const setup of setupsOf(screen, tokens)) {
      await pause();
      if (stopped()) return null;
      const size = SIZES.find((s) => s.id === setup.size)!;
      host.style.width = `${size.width}px`;
      host.style.height = `${size.height}px`;
      flushSync(() => root.render(createElement(ScreenView, { root: screen.root, tokens: setup.large ? big : tokens, theme: setup.theme })));
      probes.push({ setup, probe: inspect(host.querySelector<HTMLElement>(".wm-screen")!) });
    }
    return checkScreen(screen, tokens, probes);
  } finally {
    root.unmount();
    host.remove();
  }
}

export function useCheck(design: Design, screenIndex: number, active: boolean): CheckState {
  const { tokens, screens } = design;
  const [held, setHeld] = useState<{ tokens: Tokens; done: ReadonlyMap<Screen, Finding[]> }>({ tokens, done: new Map() });
  const current = held.tokens === tokens ? held.done : null;
  const missing = active && screens.some((s) => !current?.has(s));

  useEffect(() => {
    if (!missing) return;
    let stopped = false;
    const t = setTimeout(async () => {
      // L'écran ouvert d'abord.
      const todo = [screens[screenIndex], ...screens.filter((_, i) => i !== screenIndex)].filter((s) => s && !current?.has(s));
      const found = await measureScreen(todo[0], tokens, () => stopped);
      if (!found || stopped) return;
      setHeld((h) => ({ tokens, done: new Map([...(h.tokens === tokens ? h.done : []), [todo[0], found]]) }));
    }, current?.size ? 0 : QUIET_MS);
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [missing, screens, screenIndex, tokens, current]);

  const theme = useMemo(() => (active ? checkTheme(tokens) : []), [active, tokens]);
  return { theme, screens: current ?? new Map(), running: missing };
}
