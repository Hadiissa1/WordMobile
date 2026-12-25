import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { sendOrder } from '../api';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { Input } from '../components/Input';
import { useNav } from '../navigation/useNav';
import { useCart } from '../cart';
import { type Colors, font, motion, radius, space, useStyles } from '../theme';

/** Écran « Paiement », dessiné dans WordMobile. */
export function PaiementScreen() {
  const nav = useNav();
  const { styles } = useStyles(makeStyles);
  const cart = useCart();
  const [payName, setPayName] = useState('');
  const [payAddress, setPayAddress] = useState('');
  const [payPhone, setPayPhone] = useState('');
  return (
    <ScrollView
      testID="pay-root"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={styles.payRoot}
      contentContainerStyle={styles.payRootContent}
    >
      <Header testID="pay-header" title="Paiement" onBack={() => nav.back()} />
      <Text testID="pay-title" style={styles.payTitle}>Votre livraison</Text>
      <Input
        testID="pay-name"
        label="Nom"
        placeholder="Ex. Lina Martin"
        value={payName}
        onChangeText={setPayName}
      />
      <Input
        testID="pay-address"
        label="Adresse de livraison"
        placeholder="12 rue des Lilas, 75011 Paris"
        value={payAddress}
        onChangeText={setPayAddress}
      />
      <Input
        testID="pay-phone"
        label="Téléphone"
        placeholder="06 12 34 56 78"
        value={payPhone}
        onChangeText={setPayPhone}
      />
      <View testID="pay-summary" style={styles.paySummary}>
        <View testID="pay-total-row" style={styles.payTotalRow}>
          <Text testID="pay-total-label" style={styles.payTotalLabel}>Total à payer</Text>
          <Text testID="pay-total-price" style={styles.payTotalPrice}>{cart.total('16,89 €')}</Text>
        </View>
      </View>
      <Button
        testID="pay-button"
        label={cart.total('Payer 16,89 €')}
        onPress={() =>
          void sendOrder(cart.lines, () => {
            nav.go('merci');
            cart.clear();
          }, false, {
            'Nom': payName,
            'Adresse de livraison': payAddress,
            'Téléphone': payPhone,
          })
        }
        press={motion.fast}
      />
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    payRootContent: { gap: 16, padding: space[4] },
    payRoot: { backgroundColor: c.background, flex: 1 },
    payTitle: { ...font.subtitle, color: c.text },
    paySummary: {
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    payTotalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    payTotalLabel: { ...font.subtitle, color: c.text, flexShrink: 1 },
    payTotalPrice: { ...font.subtitle, color: c.primary, flexShrink: 1 },
  });
