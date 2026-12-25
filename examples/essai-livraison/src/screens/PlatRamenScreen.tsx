import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Ellipse, Rect } from 'react-native-svg';

import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { useNav } from '../navigation/useNav';
import { useCart } from '../cart';
import { type Colors, font, motion, radius, space, useStyles } from '../theme';

/** Écran « Détail du ramen », dessiné dans WordMobile. */
export function PlatRamenScreen() {
  const nav = useNav();
  const { c, styles } = useStyles(makeStyles);
  const cart = useCart();
  return (
    <ScrollView
      testID="dish-root-ramen"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={styles.dishRootRamen}
      contentContainerStyle={styles.dishRootRamenContent}
    >
      <Header testID="dish-header-ramen" title="Détail du plat" onBack={() => nav.back()} />
      <View
        testID="plat-image-ramen"
        accessible
        accessibilityRole="image"
        accessibilityLabel="Illustration d'un ramen avec nouilles, poulet et œuf"
      >
        <Svg viewBox="0 0 320 190" style={{ width: '100%', aspectRatio: 1.68 }}>
          <Rect x={0} y={0} width={320} height={190} rx={20} fill={c.soft} />
          <Ellipse cx={160} cy={102} rx={104} ry={68} fill={c.protein} />
          <Ellipse cx={160} cy={94} rx={91} ry={57} fill={c.plate} />
          <Ellipse cx={140} cy={98} rx={48} ry={28} fill={c.rice} />
          <Ellipse cx={202} cy={82} rx={30} ry={19} fill={c.protein} />
          <Ellipse cx={196} cy={118} rx={20} ry={14} fill={c.surface} />
          <Ellipse cx={196} cy={118} rx={9} ry={7} fill={c.tomato} />
          <Ellipse cx={118} cy={70} rx={14} ry={8} fill={c.leaf} />
          <Ellipse cx={142} cy={64} rx={14} ry={8} fill={c.vegetable} />
          <Ellipse cx={166} cy={68} rx={14} ry={8} fill={c.leaf} />
        </Svg>
      </View>
      <Text testID="dish-restaurant-ramen" style={styles.dishRestaurantRamen}>Umami Street · ⭐ 4,7</Text>
      <Text testID="dish-title-ramen" style={styles.dishTitleRamen}>Ramen poulet miso</Text>
      <View testID="dish-price-row-ramen" style={styles.dishPriceRowRamen}>
        <Text testID="dish-price-ramen" style={styles.dishPriceRamen}>13,90 €</Text>
        <Text testID="dish-time-ramen" style={styles.dishTimeRamen}>30–40 min</Text>
      </View>
      <Text testID="dish-description-ramen" style={styles.dishDescriptionRamen}>
        Bouillon miso mijoté, nouilles de blé, poulet rôti, œuf mollet et oignons verts. Servi bien chaud.
      </Text>
      <View testID="ingredients-ramen" style={styles.ingredientsRamen}>
        <Text testID="ingredients-title-ramen" style={styles.ingredientsTitleRamen}>Dans votre ramen</Text>
        <Text testID="ingredients-text-ramen" style={styles.ingredientsTextRamen}>
          Nouilles • Poulet • Œuf • Miso • Oignons verts
        </Text>
      </View>
      <View testID="portion-ramen" style={styles.portionRamen}>
        <Text testID="portion-title-ramen" style={styles.portionTitleRamen}>Votre sélection</Text>
        <View testID="portion-row-ramen" style={styles.portionRowRamen}>
          <Text testID="portion-quantity-ramen" style={styles.portionQuantityRamen}>Quantité : 1</Text>
          <Text testID="portion-total-ramen" style={styles.portionTotalRamen}>13,90 €</Text>
        </View>
      </View>
      <Button
        testID="dish-add-ramen"
        label="Ajouter au panier · 13,90 €"
        onPress={() => {
          cart.add({ title: 'Ramen poulet miso', price: '13,90 €' });
          nav.go('panier');
        }}
        press={motion.fast}
      />
      <Button
        testID="dish-home-ramen"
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
    dishRootRamenContent: { gap: 16, padding: space[4] },
    dishRootRamen: { backgroundColor: c.background, flex: 1 },
    dishRestaurantRamen: { ...font.caption, color: c.muted },
    dishTitleRamen: { ...font.title, color: c.text },
    dishPriceRowRamen: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    dishPriceRamen: { ...font.subtitle, color: c.primary, flexShrink: 1 },
    dishTimeRamen: { ...font.caption, color: c.muted, flexShrink: 1 },
    dishDescriptionRamen: { ...font.body, color: c.text },
    ingredientsRamen: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    ingredientsTitleRamen: { ...font.subtitle, color: c.text },
    ingredientsTextRamen: { ...font.body, color: c.text },
    portionRamen: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    portionTitleRamen: { ...font.subtitle, color: c.text },
    portionRowRamen: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    portionQuantityRamen: { ...font.body, color: c.text, flexShrink: 1 },
    portionTotalRamen: { ...font.subtitle, color: c.text, flexShrink: 1 },
  });
