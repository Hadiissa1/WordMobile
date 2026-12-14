import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { space, typography } from '../theme/tokens';
import { usePalette } from '../theme/usePalette';

const tabIcons = {
  home: 'home-outline',
  grid: 'grid-outline',
  cart: 'cart-outline',
  user: 'person-outline',
} as const;

export type Tab = { label: string; icon: keyof typeof tabIcons };

type Props = {
  testID: string;
  tabs: Tab[];
  active: number;
  onChange: (index: number) => void;
  bottomInset?: number;
};

// tabbar du design : le projet n'a pas de navigateur à onglets, donc une View
// en ligne de Pressable (profil, elements.tabbar).
export function TabBar({ testID, tabs, active, onChange, bottomInset = 0 }: Props) {
  const palette = usePalette();
  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { backgroundColor: palette.surface, borderTopColor: palette.border, paddingBottom: bottomInset + space[2] },
      ]}
    >
      {tabs.map((tab, index) => {
        const selected = index === active;
        const color = selected ? palette.primary : palette.muted;
        return (
          <Pressable
            key={tab.label}
            testID={`${testID}-${index}`}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={tab.label}
            onPress={() => onChange(index)}
            style={styles.tab}
          >
            <Ionicons name={tabIcons[tab.icon]} size={24} color={color} />
            <Text style={[typography.caption, { color }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space[2],
  },
  tab: { flex: 1, alignItems: 'center', gap: space[1], minHeight: 48, justifyContent: 'center' },
});
