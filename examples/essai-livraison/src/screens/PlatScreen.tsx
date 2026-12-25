import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Ellipse, Rect } from 'react-native-svg';

import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { useNav } from '../navigation/useNav';
import { useCart } from '../cart';
import { type Colors, font, motion, radius, space, useStyles } from '../theme';

/** Écran « Détail du plat », dessiné dans WordMobile. */
export function PlatScreen() {
  const nav = useNav();
  const { c, styles } = useStyles(makeStyles);
  const cart = useCart();
  return (
    <ScrollView
      testID="dish-root"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={styles.dishRoot}
      contentContainerStyle={styles.dishRootContent}
    >
      <Header testID="dish-header" title="Détail du plat" onBack={() => nav.back()} />
      <View
        testID="plat-image"
        accessible
        accessibilityRole="image"
        accessibilityLabel="Illustration d'un bowl gourmand avec riz, légumes et poulet"
      >
        <Svg viewBox="0 0 320 190" style={{ width: '100%', aspectRatio: 1.68 }}>
          <Rect x={0} y={0} width={320} height={190} rx={20} fill={c.soft} />
          <Ellipse cx={160} cy={102} rx={104} ry={68} fill={c.plate} />
          <Ellipse cx={160} cy={94} rx={91} ry={57} fill={c.rice} />
          <Ellipse cx={122} cy={78} rx={38} ry={25} fill={c.vegetable} />
          <Ellipse cx={195} cy={103} rx={43} ry={30} fill={c.protein} />
          <Ellipse cx={141} cy={126} rx={32} ry={17} fill={c.tomato} />
          <Ellipse cx={205} cy={64} rx={22} ry={14} fill={c.leaf} />
        </Svg>
      </View>
      <Text testID="dish-restaurant" style={styles.dishRestaurant}>Green Bowl Kitchen · ⭐ 4,8</Text>
      <Text testID="dish-title" style={styles.dishTitle}>Bowl poulet signature</Text>
      <View testID="dish-price-row" style={styles.dishPriceRow}>
        <Text testID="dish-price" style={styles.dishPrice}>14,90 €</Text>
        <Text testID="dish-time" style={styles.dishTime}>20–30 min</Text>
      </View>
      <Text testID="dish-description" style={styles.dishDescription}>
        Poulet grillé tendre, riz parfumé, avocat, tomates cerises, légumes croquants et sauce maison. Préparé à la commande.
      </Text>
      <View testID="ingredients" style={styles.ingredients}>
        <Text testID="ingredients-title" style={styles.ingredientsTitle}>Dans votre bowl</Text>
        <Text testID="ingredients-text" style={styles.ingredientsText}>
          Riz • Poulet • Avocat • Tomates • Légumes • Sauce maison
        </Text>
      </View>
      <View testID="portion" style={styles.portion}>
        <Text testID="portion-title" style={styles.portionTitle}>Votre sélection</Text>
        <View testID="portion-row" style={styles.portionRow}>
          <Text testID="portion-quantity" style={styles.portionQuantity}>Quantité : 1</Text>
          <Text testID="portion-total" style={styles.portionTotal}>14,90 €</Text>
        </View>
      </View>
      <Button
        testID="dish-add"
        label="Ajouter au panier · 14,90 €"
        onPress={() => {
          cart.add({ title: 'Bowl poulet signature', price: '14,90 €' });
          nav.go('panier');
        }}
        press={motion.fast}
      />
      <Button
        testID="dish-home"
        label="← Retour aux restaurants"
        variant="secondary"
        onPress={() => nav.go('accueil')}
        press={motion.fast}
      />
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    dishRootContent: { gap: 16, padding: space[4] },
    dishRoot: { backgroundColor: c.background, flex: 1 },
    dishRestaurant: { ...font.caption, color: c.muted },
    dishTitle: { ...font.title, color: c.text },
    dishPriceRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    dishPrice: { ...font.subtitle, color: c.primary, flexShrink: 1 },
    dishTime: { ...font.caption, color: c.muted, flexShrink: 1 },
    dishDescription: { ...font.body, color: c.text },
    ingredients: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    ingredientsTitle: { ...font.subtitle, color: c.text },
    ingredientsText: { ...font.body, color: c.text },
    portion: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    portionTitle: { ...font.subtitle, color: c.text },
    portionRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    portionQuantity: { ...font.body, color: c.text, flexShrink: 1 },
    portionTotal: { ...font.subtitle, color: c.text, flexShrink: 1 },
  });
