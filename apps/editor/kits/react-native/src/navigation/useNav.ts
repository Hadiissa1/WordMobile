import { StackActions, useNavigation, type NavigationProp } from '@react-navigation/native';

import type { Routes, ScreenId } from './routes';

/** Comment l'écran arrive. */
export type Transition = 'push' | 'modal' | 'fade' | 'none';

/** Animation du navigateur pour chaque transition. */
export const ANIMATIONS = {
  push: 'default',
  modal: 'slide_from_bottom',
  fade: 'fade',
  none: 'none',
} as const;

export function useNav() {
  const navigation = useNavigation<NavigationProp<Routes>>();
  return {
    /** Ouvre un écran par-dessus celui-ci ; `article` : celui dont la fiche s'ouvre. */
    go: (name: ScreenId, transition: Transition = 'push', article?: string) =>
      navigation.dispatch(StackActions.push(name, { transition, article })),
    back: () => {
      if (navigation.canGoBack()) navigation.goBack();
    },
    /** Un onglet change de section : il remplace la pile d'écrans. */
    tab: (name: ScreenId) => navigation.reset({ index: 0, routes: [{ name, params: { transition: 'none' } }] }),
  };
}
