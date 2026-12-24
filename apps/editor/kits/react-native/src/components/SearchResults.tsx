import { Pressable, StyleSheet, Text, View } from 'react-native';

import { matches } from '../search';
import { font, useColors } from '../theme';
import { Icon } from './Icon';

/** Un élément d'une autre page, que la recherche trouve aussi. */
type Other = { title: string; page: string; text: string; onPress: () => void };
type Props = { query?: string; none: boolean; others?: Other[] };

/** Sous la recherche : dit que rien n'est trouvé ici, et ce qui l'est dans les autres pages. */
export function SearchResults({ query = '', none, others = [] }: Props) {
  const c = useColors();
  const asked = query.trim();
  const found = asked ? others.filter((o) => matches(o.text, asked)).slice(0, 5) : [];
  if (!none && !found.length) return null;
  return (
    <View style={styles.box} accessibilityLiveRegion="polite">
      {none ? <Text style={[font.body, { color: c.muted }]}>{asked ? `Aucun résultat ici pour « ${asked} ».` : 'Aucun résultat.'}</Text> : null}
      {found.length ? <Text style={[font.caption, { color: c.muted }]}>Dans les autres pages</Text> : null}
      {found.map((o, i) => (
        <Pressable key={i} accessibilityRole="link" onPress={o.onPress} style={[styles.row, { borderTopColor: c.border }]}>
          <View style={styles.texts}>
            <Text style={[font.body, { color: c.text }]}>{o.title}</Text>
            <Text style={[font.caption, { color: c.muted }]}>{o.page}</Text>
          </View>
          <Icon name="chevron-right" size={20} color={c.muted} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1 },
  texts: { flex: 1, minWidth: 0 },
});
