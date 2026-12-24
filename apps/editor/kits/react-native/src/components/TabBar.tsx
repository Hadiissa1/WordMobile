import { useSyncExternalStore } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { font, useColors } from '../theme';
import { Icon } from './Icon';
import type { Entering } from './motion';

type Tab = { label: string; icon: string; onPress?: () => void };
type Props = { tabs: Tab[]; active?: number; testID?: string; entering?: Entering; style?: StyleProp<ViewStyle> };

// Pendant la frappe, la barre laisse sa place aux résultats, comme dans les applications du téléphone.
const isTyping = () => Keyboard.isVisible();
function onKeyboard(changed: () => void) {
  const subs = [Keyboard.addListener('keyboardDidShow', changed), Keyboard.addListener('keyboardDidHide', changed)];
  return () => subs.forEach((s) => s.remove());
}

export function TabBar({ tabs, active = 0, testID, entering, style }: Props) {
  const c = useColors();
  const typing = useSyncExternalStore(onKeyboard, isTyping, () => false);
  return (
    <Animated.View testID={testID} entering={entering} accessibilityRole="tablist" style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.border }, style, typing && styles.away]}>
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
  away: { display: 'none' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
