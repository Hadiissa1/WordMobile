// Le thème du design : changez-le dans WordMobile, onglet Thème.

export const lightColors = {
  primary: '#C2410C',
  onPrimary: '#FFFFFF',
  surface: '#FFFFFF',
  background: '#FFF9F5',
  text: '#24211F',
  muted: '#69635E',
  border: '#E8DED7',
  leaf: '#438958',
  rice: '#FFF4DA',
  soft: '#FDE9D8',
  plate: '#D6A36B',
  tomato: '#D95040',
  protein: '#B85F32',
  vegetable: '#63A966',
};
export type Colors = typeof lightColors;

/** Thème sombre : seules ces couleurs changent. */
export const darkColors: Colors = {
  ...lightColors,
};

export const space = [0, 4, 8, 12, 16, 24, 32, 48] as const;

export const radius = {
  md: 12,
  lg: 16,
  sm: 8,
  full: 999,
};

// Chaque graisse est un fichier de police : son nom remplace fontWeight.
export const font = {
  subtitle: { fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 22 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22 },
  caption: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 26, lineHeight: 33 },
  button: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 22 },
} as const;

export type MotionToken = { duration: number; easing: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'spring' };
/** Rythmes des animations, en millisecondes. */
export const motion = {
  fast: { duration: 150, easing: 'ease-out' },
  normal: { duration: 250, easing: 'ease-out' },
} satisfies Record<string, MotionToken>;
