// Tokens du design ShopyLine (examples/shopyline.wordmobile.json), traduits
// selon le profil cible React Native (crates/profiles/targets/react-native.json).
// Un test (__tests__/tokens.test.ts) vérifie qu'ils restent identiques au design.
import { Easing, type EasingFunction } from 'react-native-reanimated';

export const colors = {
  primary: '#FF6B00',
  onPrimary: '#FFFFFF',
  surface: '#FFFFFF',
  background: '#F5F5F7',
  text: '#111827',
  muted: '#6B7280',
  border: '#E5E7EB',
} as const;

// Mode sombre : seules les couleurs changent.
export const darkColors = {
  ...colors,
  surface: '#1F2937',
  background: '#111827',
  text: '#F9FAFB',
} as const;

export type Palette = { [K in keyof typeof colors]: string };

// space.N du design = space[N].
export const space = [0, 4, 8, 12, 16, 24, 32] as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 20,
  full: 999,
} as const;

export const fontFamily = 'Inter';

// Sur Android, chaque graisse d'une police personnalisée est un fichier à part
// (limite notée dans le profil) : fontFamily nomme la graisse, chargée par
// @expo-google-fonts/inter dans App.tsx.
// fontWeight en chaîne, lineHeight en valeur absolue (comme le design).
export const typography = {
  title: { fontFamily: 'Inter_700Bold', fontSize: 24, fontWeight: '700', lineHeight: 32 },
  subtitle: { fontFamily: 'Inter_600SemiBold', fontSize: 17, fontWeight: '600' },
  body: { fontFamily: 'Inter_400Regular', fontSize: 15, fontWeight: '400', lineHeight: 22 },
  caption: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
} as const;

export type MotionToken = {
  duration: number;
  easing: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'spring';
};

export const motion = {
  fast: { duration: 150, easing: 'ease-out' },
  normal: { duration: 250, easing: 'ease-out' },
  slow: { duration: 400, easing: 'ease-in-out' },
  bouncy: { duration: 350, easing: 'spring' },
} as const satisfies Record<string, MotionToken>;

// Correspondance des courbes (profil React Native, section motion.easings).
// spring n'a pas de courbe : il passe par springify() / withSpring.
export function easingOf(token: MotionToken): EasingFunction | undefined {
  switch (token.easing) {
    case 'linear':
      return Easing.linear;
    case 'ease-in':
      return Easing.in(Easing.ease);
    case 'ease-out':
      return Easing.out(Easing.ease);
    case 'ease-in-out':
      return Easing.inOut(Easing.ease);
    case 'spring':
      return undefined;
  }
}

// Ombre shadow.sm du profil (boxShadow, nouvelle architecture).
export const shadow = {
  sm: '0 1px 2px rgba(0,0,0,0.08)',
} as const;
