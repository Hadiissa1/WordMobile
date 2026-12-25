import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Ellipse, Rect } from 'react-native-svg';

import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { useNav } from '../navigation/useNav';
import { useCart } from '../cart';
import { type Colors, font, motion, radius, space, useStyles } from '../theme';

/** Écran « Détail de la pizza », dessiné dans WordMobile. */
export function PlatPizzaScreen() {
  const nav = useNav();
  const { c, styles } = useStyles(makeStyles);
  const cart = useCart();
  return (
    <ScrollView
      testID="dish-root-pizza"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={styles.dishRootPizza}
      contentContainerStyle={styles.dishRootPizzaContent}
    >
      <Header testID="dish-header-pizza" title="Détail du plat" onBack={() => nav.back()} />
      <View
        testID="plat-image-pizza"
        accessible
        accessibilityRole="image"
        accessibilityLabel="Illustration d'une pizza avec tomate, mozzarella et basilic"
      >
        <Svg viewBox="0 0 320 190" style={{ width: '100%', aspectRatio: 1.68 }}>
          <Rect x={0} y={0} width={320} height={190} rx={20} fill={c.soft} />
          <Ellipse cx={160} cy={95} rx={92} ry={76} fill={c.plate} />
          <Ellipse cx={160} cy={95} rx={80} ry={65} fill={c.tomato} />
          <Ellipse cx={130} cy={72} rx={22} ry={14} fill={c.rice} />
          <Ellipse cx={192} cy={76} rx={20} ry={13} fill={c.rice} />
          <Ellipse cx={160} cy={104} rx={24} ry={15} fill={c.rice} />
          <Ellipse cx={122} cy={118} rx={18} ry={12} fill={c.rice} />
          <Ellipse cx={200} cy={120} rx={20} ry={13} fill={c.rice} />
          <Ellipse cx={160} cy={72} rx={9} ry={6} fill={c.leaf} />
          <Ellipse cx={142} cy={96} rx={9} ry={6} fill={c.leaf} />
          <Ellipse cx={184} cy={99} rx={9} ry={6} fill={c.leaf} />
          <Ellipse cx={160} cy={132} rx={9} ry={6} fill={c.leaf} />
        </Svg>
      </View>
      <Text testID="dish-restaurant-pizza" style={styles.dishRestaurantPizza}>Bella Pizza · ⭐ 4,6</Text>
      <Text testID="dish-title-pizza" style={styles.dishTitlePizza}>Pizza Margherita</Text>
      <View testID="dish-price-row-pizza" style={styles.dishPriceRowPizza}>
        <Text testID="dish-price-pizza" style={styles.dishPricePizza}>12,50 €</Text>
        <Text testID="dish-time-pizza" style={styles.dishTimePizza}>25–40 min</Text>
      </View>
      <Text testID="dish-description-pizza" style={styles.dishDescriptionPizza}>
        Pâte fine levée 24 heures, sauce tomate, mozzarella fondante et basilic frais. Cuite au four à pierre.
      </Text>
      <View testID="ingredients-pizza" style={styles.ingredientsPizza}>
        <Text testID="ingredients-title-pizza" style={styles.ingredientsTitlePizza}>Sur votre pizza</Text>
        <Text testID="ingredients-text-pizza" style={styles.ingredientsTextPizza}>
          Tomate • Mozzarella • Basilic • Huile d'olive
        </Text>
      </View>
      <View testID="portion-pizza" style={styles.portionPizza}>
        <Text testID="portion-title-pizza" style={styles.portionTitlePizza}>Votre sélection</Text>
        <View testID="portion-row-pizza" style={styles.portionRowPizza}>
          <Text testID="portion-quantity-pizza" style={styles.portionQuantityPizza}>Quantité : 1</Text>
          <Text testID="portion-total-pizza" style={styles.portionTotalPizza}>12,50 €</Text>
        </View>
      </View>
      <Button
        testID="dish-add-pizza"
        label="Ajouter au panier · 12,50 €"
        onPress={() => {
          cart.add({ title: 'Pizza Margherita', price: '12,50 €' });
          nav.go('panier');
        }}
        press={motion.fast}
      />
      <Button
        testID="dish-home-pizza"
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
    dishRootPizzaContent: { gap: 16, padding: space[4] },
    dishRootPizza: { backgroundColor: c.background, flex: 1 },
    dishRestaurantPizza: { ...font.caption, color: c.muted },
    dishTitlePizza: { ...font.title, color: c.text },
    dishPriceRowPizza: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    dishPricePizza: { ...font.subtitle, color: c.primary, flexShrink: 1 },
    dishTimePizza: { ...font.caption, color: c.muted, flexShrink: 1 },
    dishDescriptionPizza: { ...font.body, color: c.text },
    ingredientsPizza: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    ingredientsTitlePizza: { ...font.subtitle, color: c.text },
    ingredientsTextPizza: { ...font.body, color: c.text },
    portionPizza: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    portionTitlePizza: { ...font.subtitle, color: c.text },
    portionRowPizza: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    portionQuantityPizza: { ...font.body, color: c.text, flexShrink: 1 },
    portionTotalPizza: { ...font.subtitle, color: c.text, flexShrink: 1 },
  });
