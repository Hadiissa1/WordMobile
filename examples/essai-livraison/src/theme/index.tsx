import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { darkColors, lightColors, type Colors } from './tokens';

export * from './tokens';

type Scheme = 'light' | 'dark';
const Forced = createContext<Scheme | null>(null);

/** Impose le thème clair ou sombre à un écran ; sinon il suit le téléphone. */
export function ThemeScope({ scheme, children }: { scheme: Scheme; children: ReactNode }) {
  return <Forced.Provider value={scheme}>{children}</Forced.Provider>;
}

export function useScheme(): Scheme {
  const system = useColorScheme();
  return useContext(Forced) ?? (system === 'dark' ? 'dark' : 'light');
}

export function useColors(): Colors {
  return useScheme() === 'dark' ? darkColors : lightColors;
}

/** Les styles d'un écran, refaits seulement quand le thème change. */
export function useStyles<T>(make: (c: Colors) => T): { c: Colors; styles: T } {
  const c = useColors();
  return { c, styles: useMemo(() => make(c), [make, c]) };
}
