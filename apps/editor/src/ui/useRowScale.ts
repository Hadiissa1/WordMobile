import { useEffect, useRef, useState } from "react";

/** Échelle pour que des téléphones côte à côte tiennent dans le centre du studio (`width`, `height` : en points). */
export function useRowScale(width: number, height: number, count: number) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setScale(Math.max(0.25, Math.min(1, (el.clientHeight - 76) / height, (el.clientWidth - 32 - count * 16) / width)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height, count]);
  return { box, scale };
}
