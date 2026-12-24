import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { AddedLine } from '../added';
import { font, useColors } from '../theme';
import { Icon } from './Icon';

/** Les lignes ajoutées par un formulaire, sous celles du design. */
export function AddedLines({ lines, onRemove }: { lines: AddedLine[]; onRemove: (i: number) => void }) {
  const c = useColors();
  return lines.map((l) => (
    <View key={l.i} style={[styles.row, { borderTopColor: c.border }]}>
      <View style={styles.texts}>
        <Text style={[font.body, { color: c.text }]}>{l.title}</Text>
        {l.detail ? <Text style={[font.caption, { color: c.muted }]}>{l.detail}</Text> : null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Retirer ${l.title}`} hitSlop={12} onPress={() => onRemove(l.i)}>
        <Icon name="trash-2" size={20} color={c.muted} />
      </Pressable>
    </View>
  ));
}

const styles = StyleSheet.create({
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: 1 },
  texts: { flex: 1, minWidth: 0 },
});
