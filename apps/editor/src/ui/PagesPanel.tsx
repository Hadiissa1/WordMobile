/** Les pages de l'application en images, à gauche du studio. */
import { memo, useDeferredValue, useEffect, useRef, useState } from "react";
import { DEVICES, type Screen, type Tokens } from "../model/types";
import type { Theme } from "../model/tokens";
import { ScreenView } from "../render/Renderer";

const WIDTH = 92;
const HEIGHT = 148;

/** Dessinée seulement quand elle est visible : une application a facilement vingt pages. */
export const PageThumb = memo(function PageThumb({ screen, tokens, theme, width = WIDTH, height = HEIGHT }: { screen: Screen; tokens: Tokens; theme: Theme; width?: number; height?: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === "undefined") return;
    const seen = new IntersectionObserver((all) => setNear(all.some((x) => x.isIntersecting)), { rootMargin: "200px" });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);
  const device = DEVICES[screen.device] ?? DEVICES["iphone-15"];
  return (
    <span className="page-thumb" ref={box} aria-hidden="true" style={{ width, height }}>
      {near ? (
        <span className="page-thumb-screen" style={{ width: device.width, height: device.height, transform: `scale(${width / device.width})` }}>
          <ScreenView root={screen.root} tokens={tokens} theme={theme} />
        </span>
      ) : null}
    </span>
  );
});

export function PagesPanel({ label, screens, tokens, theme, current, onOpen, onAdd }: { label: string; /** Avec leur rang dans le design. */ screens: { screen: Screen; index: number }[]; tokens: Tokens; theme: Theme; current: number; onOpen: (index: number) => void; onAdd: () => void }) {
  // La page qu'on dessine garde la priorité sur sa vignette.
  const late = useDeferredValue(screens);
  const lateTokens = useDeferredValue(tokens);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Des accolades : un navigateur récent répond une promesse, que React prendrait pour un nettoyage.
    active.current?.scrollIntoView?.({ block: "nearest" });
  }, [current]);
  return (
    <>
      <h3 className="panel-title">Les pages</h3>
      <nav className="pages" aria-label={label}>
        {screens.map(({ screen, index }) => (
          <button key={`${screen.id}-${index}`} ref={index === current ? active : undefined} type="button" aria-current={index === current ? "true" : undefined} onClick={() => onOpen(index)}>
            <PageThumb screen={late.find((x) => x.index === index)?.screen ?? screen} tokens={lateTokens} theme={theme} />
            <span>{screen.name}</span>
          </button>
        ))}
      </nav>
      <button type="button" className="add-page" onClick={onAdd}>
        + Nouvelle page
      </button>
    </>
  );
}
