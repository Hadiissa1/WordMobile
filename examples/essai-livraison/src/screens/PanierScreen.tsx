import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/Button';
import { CartLines } from '../components/CartLines';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Press } from '../components/motion';
import { useNav } from '../navigation/useNav';
import { useCart } from '../cart';
import { type Colors, font, motion, radius, space, useStyles } from '../theme';

/** Écran « Panier », dessiné dans WordMobile. */
export function PanierScreen() {
  const nav = useNav();
  const { c, styles } = useStyles(makeStyles);
  const cart = useCart();
  return (
    <ScrollView
      testID="cart-root"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={styles.cartRoot}
      contentContainerStyle={styles.cartRootContent}
    >
      <Header testID="cart-header" title="Mon panier" onBack={() => nav.back()} />
      <Text testID="cart-subtitle" style={styles.cartSubtitle}>Votre commande chez Green Bowl Kitchen</Text>
      {cart.has('cart-item') && (
        <View testID="cart-item" style={styles.cartItem}>
          <View testID="cart-product" style={styles.cartProduct}>
            <View testID="cart-product-details" style={styles.cartProductDetails}>
              <Text testID="cart-name" style={styles.cartName}>Bowl poulet signature</Text>
              <Text testID="cart-options" style={styles.cartOptions}>Sauce maison · Portion classique</Text>
            </View>
            <Text testID="cart-item-price" style={styles.cartItemPrice}>{cart.line('cart-item', '14,90 €')}</Text>
          </View>
          <View testID="cart-quantity-row" style={styles.cartQuantityRow}>
            <Press
              testID="cart-minus"
              accessibilityLabel="un de moins"
              hitSlop={10}
              onPress={() => cart.change('cart-item', -1)}
            >
              <Icon name="minus" size={22} color={c.text} />
            </Press>
            <Text testID="cart-item-quantity" style={styles.cartItemQuantity}>
              {cart.line('cart-item', 'Quantité : 1')}
            </Text>
            <Press
              testID="cart-plus"
              accessibilityLabel="un de plus"
              hitSlop={10}
              onPress={() => cart.change('cart-item', 1)}
            >
              <Icon name="plus" size={22} color={c.text} />
            </Press>
            <Press
              testID="cart-remove"
              accessibilityLabel="Retirer"
              hitSlop={10}
              onPress={() => cart.change('cart-item', 0)}
            >
              <Icon name="trash" size={22} color={c.text} />
            </Press>
          </View>
          <Button
            testID="edit-dish"
            label="Modifier mon plat"
            variant="secondary"
            onPress={() => nav.go('plat')}
            press={motion.fast}
          />
        </View>
      )}
      <CartLines />
      <View testID="delivery" style={styles.delivery}>
        <Text testID="delivery-heading" style={styles.deliveryHeading}>Livraison</Text>
        <Text testID="delivery-estimate" style={styles.deliveryEstimate}>Estimée dans 20–30 min</Text>
        <Text testID="delivery-note" style={styles.deliveryNote}>
          Adresse à renseigner lors de la commande
        </Text>
      </View>
      <View testID="summary" style={styles.summary}>
        <Text testID="summary-heading" style={styles.summaryHeading}>Récapitulatif</Text>
        <View testID="subtotal-row" style={styles.subtotalRow}>
          <Text testID="subtotal-label" style={styles.subtotalLabel}>Sous-total</Text>
          <Text testID="subtotal-price" style={styles.subtotalPrice}>{cart.total('14,90 €')}</Text>
        </View>
        <View testID="delivery-row" style={styles.deliveryRow}>
          <Text testID="delivery-label" style={styles.deliveryLabel}>Frais de livraison</Text>
          <Text testID="delivery-price" style={styles.deliveryPrice}>{cart.fee('1,99 €')}</Text>
        </View>
        <View testID="total-row" style={styles.totalRow}>
          <Text testID="total-label" style={styles.totalLabel}>Total</Text>
          <Text testID="total-price" style={styles.totalPrice}>{cart.total('16,89 €')}</Text>
        </View>
      </View>
      <Text testID="checkout-notice" style={styles.checkoutNotice}>
        Adresse et paiement à l'étape suivante.
      </Text>
      <Button testID="cart-order" label="Commander" onPress={() => nav.go('paiement')} press={motion.fast} />
      <Button
        testID="cart-continue"
        label="Continuer mes achats"
        variant="secondary"
        onPress={() => nav.go('accueil')}
        press={motion.fast}
      />
      <Button
        testID="cart-back-dish"
        label="← Voir le plat"
        variant="secondary"
        onPress={() => nav.go('plat')}
        press={motion.fast}
      />
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    cartRootContent: { gap: 16, padding: space[4] },
    cartRoot: { backgroundColor: c.background, flex: 1 },
    cartSubtitle: { ...font.body, color: c.muted },
    cartItem: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    cartProduct: {
      flexDirection: 'row',
      gap: 12,
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    cartProductDetails: { gap: 6, flex: 1 },
    cartName: { ...font.subtitle, color: c.text },
    cartOptions: { ...font.caption, color: c.muted },
    cartItemPrice: { ...font.subtitle, color: c.text, flexShrink: 1 },
    cartQuantityRow: { flexDirection: 'row', gap: 16, alignItems: 'center' },
    cartItemQuantity: { ...font.body, color: c.text, flexShrink: 1 },
    delivery: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    deliveryHeading: { ...font.subtitle, color: c.text },
    deliveryEstimate: { ...font.body, color: c.text },
    deliveryNote: { ...font.caption, color: c.muted },
    summary: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    summaryHeading: { ...font.subtitle, color: c.text },
    subtotalRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    subtotalLabel: { ...font.body, color: c.text, flexShrink: 1 },
    subtotalPrice: { ...font.body, color: c.text, flexShrink: 1 },
    deliveryRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    deliveryLabel: { ...font.body, color: c.text, flexShrink: 1 },
    deliveryPrice: { ...font.body, color: c.text, flexShrink: 1 },
    totalRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    totalLabel: { ...font.subtitle, color: c.text, flexShrink: 1 },
    totalPrice: { ...font.subtitle, color: c.primary, flexShrink: 1 },
    checkoutNotice: { ...font.caption, color: c.muted },
  });
