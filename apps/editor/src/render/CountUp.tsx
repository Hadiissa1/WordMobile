/** Un nombre qui défile de zéro à sa valeur, dans l'aperçu animé (`countUp`). */
import { useEffect, useState } from "react";

const NUMBER = /\d(?:[\d\s.,]*\d)?/;

/** Le texte, son premier nombre à la part `p` (0 à 1) de sa valeur ; espaces, virgule et unité restent. */
export function countAt(text: string, p: number): string {
  const found = NUMBER.exec(text)?.[0];
  if (!found || p >= 1) return text;
  const digits = found.replace(/\D/g, "");
  if (digits.length > 15) return text;
  // « 59,90 » : deux décimales ; « 1 280 » ou « 1.280 » : aucune.
  const decimals = /[.,](\d{1,2})$/.exec(found)?.[1].length ?? 0;
  let left = String(Math.round(Number(digits) * p)).padStart(decimals + 1, "0");
  let out = "";
  for (let i = found.length - 1; i >= 0 && left; i--) {
    if (/\d/.test(found[i])) {
      out = left.slice(-1) + out;
      left = left.slice(0, -1);
    } else out = found[i] + out;
  }
  return text.replace(found, () => out);
}

export function CountUp({ text, duration, delay }: { text: string; duration: number; delay: number }) {
  const still = !globalThis.matchMedia || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [p, setP] = useState(still ? 1 : 0);
  useEffect(() => {
    if (still) return;
    const from = performance.now() + delay;
    let frame = requestAnimationFrame(function step(now) {
      const t = duration ? Math.min(1, Math.max(0, (now - from) / duration)) : 1;
      // Vite au début, puis ralentit : le dernier chiffre se pose en douceur.
      setP(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [still, duration, delay]);
  return <span style={{ fontVariantNumeric: "tabular-nums" }}>{countAt(text, p)}</span>;
}
