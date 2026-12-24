import { useEffect, useState } from 'react';
import { AccessibilityInfo, Text, type TextProps } from 'react-native';

import type { MotionToken } from '../theme';

/** Le premier nombre du texte à la part `p` de sa valeur ; espaces, virgule et unité restent. */
function countAt(text: string, p: number): string {
  const found = /\d(?:[\d\s.,]*\d)?/.exec(text)?.[0];
  if (!found || p >= 1) return text;
  const digits = found.replace(/\D/g, '');
  if (digits.length > 15) return text;
  const decimals = /[.,](\d{1,2})$/.exec(found)?.[1].length ?? 0;
  let left = String(Math.round(Number(digits) * p)).padStart(decimals + 1, '0');
  let out = '';
  for (let i = found.length - 1; i >= 0 && left; i--) {
    if (/\d/.test(found[i])) {
      out = left.slice(-1) + out;
      left = left.slice(0, -1);
    } else out = found[i] + out;
  }
  return text.replace(found, () => out);
}

/** Texte dont le nombre défile de zéro à sa valeur. */
export function CountUp({ text, timing, delay = 0, style, ...rest }: TextProps & { text: string; timing: MotionToken; delay?: number }) {
  const [p, setP] = useState(0);
  const { duration } = timing;
  useEffect(() => {
    let frame = 0;
    let stopped = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (stopped) return;
      if (reduce) return setP(1);
      const from = performance.now() + delay;
      const step = () => {
        const t = duration ? Math.min(1, Math.max(0, (performance.now() - from) / duration)) : 1;
        setP(1 - (1 - t) ** 3);
        if (t < 1) frame = requestAnimationFrame(step);
      };
      step();
    });
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
    };
  }, [duration, delay]);
  return (
    <Text {...rest} accessibilityLabel={text} style={[style, { fontVariant: ['tabular-nums'] }]}>
      {countAt(text, p)}
    </Text>
  );
}
