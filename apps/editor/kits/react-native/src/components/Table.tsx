import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { font, useColors } from '../theme';
import type { Entering } from './motion';

type Props = { columns: string[]; rows: string[][]; color?: string; testID?: string; entering?: Entering; style?: StyleProp<ViewStyle> };

export function Table({ columns, rows, color, testID, entering, style }: Props) {
  const c = useColors();
  return (
    <Animated.View testID={testID} entering={entering} style={style}>
      <View style={styles.row}>
        {columns.map((name, i) => (
          <Text key={i} style={[font.caption, styles.cell, { color: c.muted }]}>
            {name}
          </Text>
        ))}
      </View>
      {rows.map((cells, r) => (
        <View key={r} style={[styles.row, { borderTopWidth: 1, borderTopColor: c.border }]}>
          {cells.map((cell, i) => (
            <Text key={i} style={[font.body, styles.cell, { color: color ?? c.text }]}>
              {cell}
            </Text>
          ))}
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  cell: { flex: 1, minWidth: 0, paddingVertical: 9, paddingHorizontal: 10 },
});
