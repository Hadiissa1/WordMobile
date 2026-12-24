import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { font, useColors } from '../theme';
import { Icon } from './Icon';
import type { Entering } from './motion';

type Tab = { label: string; icon: string; onPress?: () => void };
type Props = { tabs: Tab[]; active?: number; testID?: string; entering?: Entering; style?: StyleProp<ViewStyle> };

export function TabBar({ tabs, active = 0, testID, entering, style }: Props) {
  const c = useColors();
  return (
    <Animated.View testID={testID} entering={entering} accessibilityRole="tablist" style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.border }, style]}>
      {tabs.map((t, i) => {
        const color = i === active ? c.primary : c.muted;
        return (
          <Pressable key={i} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: i === active }} onPress={t.onPress} style={styles.tab}>
            <Icon name={t.icon} size={22} color={color} />
            <Text numberOfLines={1} style={[font.caption, { color }]}>
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { minHeight: 64, flexDirection: 'row', borderTopWidth: 1 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
