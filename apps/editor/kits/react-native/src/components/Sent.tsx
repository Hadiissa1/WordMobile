import { StyleSheet, Text, View } from 'react-native';

import { font, useColors } from '../theme';

/** Les messages envoyés depuis cet écran, à droite. */
export function Sent({ messages }: { messages: string[] }) {
  const c = useColors();
  if (!messages.length) return null;
  return (
    <View style={styles.box}>
      {messages.map((m, i) => (
        <View key={i} style={[styles.bubble, { backgroundColor: c.primary }]}>
          <Text style={[font.body, { color: c.onPrimary }]}>{m}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'flex-end', gap: 8 },
  bubble: { maxWidth: '82%', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18 },
});
