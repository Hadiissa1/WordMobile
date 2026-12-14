import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { space, typography } from '../theme/tokens';
import { usePalette } from '../theme/usePalette';

// Noms d'icônes du design → Ionicons (inclus avec Expo).
const actionIcons = {
  search: { name: 'search-outline', label: 'Rechercher' },
  cart: { name: 'cart-outline', label: 'Panier' },
} as const;

type Props = {
  testID: string;
  title: string;
  actions: (keyof typeof actionIcons)[];
};

// header du design : pas de navigateur dans la démo, donc une View en ligne.
export function Header({ testID, title, actions }: Props) {
  const palette = usePalette();
  return (
    <View
      testID={testID}
      style={[styles.bar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}
    >
      <Text accessibilityRole="header" style={[typography.subtitle, { color: palette.text }]}>
        {title}
      </Text>
      <View style={styles.actions}>
        {actions.map((action) => (
          <Pressable
            key={action}
            testID={`${testID}-${action}`}
            accessibilityRole="button"
            accessibilityLabel={actionIcons[action].label}
            hitSlop={space[2]}
            style={styles.action}
          >
            <Ionicons name={actionIcons[action].name} size={24} color={palette.text} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: 'row', gap: space[2] },
  action: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
