import { useColorScheme } from 'react-native';

import { colors, darkColors, type Palette } from './tokens';

// Deux palettes : useColorScheme() choisit la bonne (profil, tokens.groups.dark).
export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? darkColors : colors;
}
