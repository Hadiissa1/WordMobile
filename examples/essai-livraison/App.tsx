import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Frame } from './src/components/Frame';
import type { Routes } from './src/navigation/routes';
import { ANIMATIONS } from './src/navigation/useNav';
import { AccueilScreen } from './src/screens/AccueilScreen';
import { PlatScreen } from './src/screens/PlatScreen';
import { PlatPizzaScreen } from './src/screens/PlatPizzaScreen';
import { PlatRamenScreen } from './src/screens/PlatRamenScreen';
import { PanierScreen } from './src/screens/PanierScreen';
import { MerciScreen } from './src/screens/MerciScreen';
import { PaiementScreen } from './src/screens/PaiementScreen';
import { usePaying } from './src/api';
import { useRestored } from './src/saved';
import { useColors, useScheme } from './src/theme';

const Stack = createNativeStackNavigator<Routes>();

export default function App() {
  const [ready, failed] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const restored = useRestored();
  usePaying(restored);
  const c = useColors();
  const base = useScheme() === 'dark' ? DarkTheme : DefaultTheme;
  if (!ready && !failed) return null;
  if (!restored) return null;
  return (
    <SafeAreaProvider>
      <NavigationContainer theme={{ ...base, colors: { ...base.colors, background: c.background, primary: c.primary, text: c.text } }}>
        <Stack.Navigator screenOptions={({ route }) => ({ headerShown: false, animation: ANIMATIONS[route.params?.transition ?? 'push'] })}>
          <Stack.Screen name="accueil">
            {() => (
              <Frame scheme="light">
                <AccueilScreen />
              </Frame>
            )}
          </Stack.Screen>
          <Stack.Screen name="plat">
            {() => (
              <Frame scheme="light">
                <PlatScreen />
              </Frame>
            )}
          </Stack.Screen>
          <Stack.Screen name="plat-pizza">
            {() => (
              <Frame scheme="light">
                <PlatPizzaScreen />
              </Frame>
            )}
          </Stack.Screen>
          <Stack.Screen name="plat-ramen">
            {() => (
              <Frame scheme="light">
                <PlatRamenScreen />
              </Frame>
            )}
          </Stack.Screen>
          <Stack.Screen name="panier">
            {() => (
              <Frame scheme="light">
                <PanierScreen />
              </Frame>
            )}
          </Stack.Screen>
          <Stack.Screen name="merci">
            {() => (
              <Frame scheme="light">
                <MerciScreen />
              </Frame>
            )}
          </Stack.Screen>
          <Stack.Screen name="paiement">
            {() => (
              <Frame scheme="light">
                <PaiementScreen />
              </Frame>
            )}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
