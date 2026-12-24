import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeScope, useColors, useScheme } from '../theme';

/** Le cadre d'un écran : à l'abri de l'encoche et du clavier, clair ou sombre si le design l'impose. */
export function Frame({ scheme, children }: { scheme?: 'light' | 'dark'; children: ReactNode }) {
  const inside = <Safe>{children}</Safe>;
  return scheme ? <ThemeScope scheme={scheme}>{inside}</ThemeScope> : inside;
}

function Safe({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <StatusBar style={useScheme() === 'dark' ? 'light' : 'dark'} />
      {/* Dans la zone sûre : la place du bas n'est pas comptée deux fois. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
