import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCart } from '../cart';
import { amountOf, withAmount } from '../money';
import { font, useColors } from '../theme';
import { Icon } from './Icon';

/** Les articles ajoutés depuis l'application, sous ceux du design. */
export function CartLines() {
  const c = useColors();
  const cart = useCart();
  if (cart.empty) return <Text style={[font.body, { color: c.muted }]}>Votre panier est vide.</Text>;
  return cart.added.map((l) => (
    <View key={l.id} style={[styles.row, { borderTopColor: c.border }]}>
      <View style={styles.texts}>
        <Text style={[font.body, { color: c.text }]}>{l.title}</Text>
        <Text style={[font.caption, { color: c.muted }]}>{l.option ? `${l.option}, quantité ${l.quantity}` : `Quantité ${l.quantity}`}</Text>
      </View>
      <Text style={[font.body, { color: c.text }]}>{withAmount(l.price, amountOf(l.price) * l.quantity)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Retirer ${l.title}`} hitSlop={12} onPress={() => cart.change(l.id, 0)}>
        <Icon name="trash-2" size={20} color={c.muted} />
      </Pressable>
    </View>
  ));
}

const styles = StyleSheet.create({
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: 1 },
  texts: { flex: 1, minWidth: 0 },
});
