import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { font, useColors } from '../theme';
import { Icon } from './Icon';
import type { Entering } from './motion';

type Action = { icon: string; label: string; onPress?: () => void };
type Props = {
  title: string;
  onBack?: () => void;
  actions?: Action[];
  color?: string;
  testID?: string;
  entering?: Entering;
  style?: StyleProp<ViewStyle>;
};

export function Header({ title, onBack, actions = [], color, testID, entering, style }: Props) {
  const c = useColors();
  const ink = color ?? c.text;
  return (
    <Animated.View testID={testID} entering={entering} style={[styles.bar, { backgroundColor: c.surface, borderBottomColor: c.border }, style]}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Retour" hitSlop={10} onPress={onBack}>
          <Icon name="chevron-left" color={ink} />
        </Pressable>
      ) : null}
      <Text accessibilityRole="header" numberOfLines={1} style={[font.subtitle, styles.title, { color: ink }]}>
        {title}
      </Text>
      {actions.map((a, i) => (
        <Pressable key={i} accessibilityRole="button" accessibilityLabel={a.label} hitSlop={10} onPress={a.onPress}>
          <Icon name={a.icon} color={ink} />
        </Pressable>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { minHeight: 56, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1 },
  title: { flex: 1 },
});
