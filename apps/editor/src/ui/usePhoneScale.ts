import { useLayoutEffect, useRef, useState } from "react";

/** Cadre du téléphone : deux bords de 10 points (voir `.phone` dans editor.css). */
export const FRAME = 20;

/** Échelle qui fait tenir le téléphone, cadre compris, dans la zone centrale. */
export function usePhoneScale(device: { width: number; height: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      const s = Math.min(1, (el.clientHeight - 48) / (device.height + 24), (el.clientWidth - 48) / (device.width + 24));
      setScale(Math.max(0.3, s));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [device.height, device.width]);
  return { box, scale };
}
