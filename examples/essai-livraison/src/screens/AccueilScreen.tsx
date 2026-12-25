import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Input } from '../components/Input';
import { SearchResults } from '../components/SearchResults';
import { Press } from '../components/motion';
import { useNav } from '../navigation/useNav';
import { useCart } from '../cart';
import { search } from '../search';
import { type Colors, font, motion, radius, space, useStyles } from '../theme';

/** Écran « Restaurants », dessiné dans WordMobile. */
export function AccueilScreen() {
  const nav = useNav();
  const { c, styles } = useStyles(makeStyles);
  const cart = useCart();
  const [query, setQuery] = useState('');
  // Où chercher : les textes de chaque élément.
  const found = search([query], {
    'resto-1': 'Green Bowl Kitchen ⭐ 4,8 · 20–30 min · Livraison 1,99 € Bowls, poulet grillé et légumes frais',
    'resto-2': 'Bella Pizza ⭐ 4,6 · 25–40 min · Livraison 1,99 € Pizzas artisanales et recettes italiennes',
    'resto-3': 'Umami Street ⭐ 4,7 · 30–40 min · Livraison 1,99 € Cuisine asiatique et plats réconfortants',
  });
  return (
    <ScrollView
      testID="home-root"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={styles.homeRoot}
      contentContainerStyle={styles.homeRootContent}
    >
      <View testID="brand" style={styles.brand}>
        <Text testID="brand-title" style={styles.brandTitle}>Miam Express</Text>
        <Icon testID="brand-icon" name="map-pin" size={22} color={c.text} />
      </View>
      <Text testID="location" style={styles.location}>Livraison à votre adresse · 20–35 min</Text>
      <Input
        testID="search"
        kind="search"
        placeholder="Restaurant, plat, cuisine…"
        value={query}
        onChangeText={setQuery}
      />
      <View testID="hero" style={styles.hero}>
        <Text testID="welcome" style={styles.welcome}>Votre pause gourmande 🍽️</Text>
        <Text testID="welcome-description" style={styles.welcomeDescription}>
          Des plats savoureux, livrés chez vous.
        </Text>
        <Button
          testID="hero-cta"
          label="Découvrir notre best-seller"
          onPress={() => nav.go('plat')}
          press={motion.fast}
        />
      </View>
      <Text testID="heading-restos" style={styles.headingRestos}>Restaurants populaires</Text>
      <SearchResults
        query={query}
        none={found.none}
        others={[
          { title: 'Bowl poulet signature', page: 'Panier', text: 'Bowl poulet signature Sauce maison · Portion classique 14,90 € Quantité : 1 Modifier mon plat', onPress: () => nav.go('panier') },
        ]}
      />
      {found.shows('resto-1') && (
        <Press testID="resto-1" onPress={() => nav.go('plat')} style={styles.resto1}>
          <View testID="resto-1-row" style={styles.resto1Row}>
            <Icon testID="resto-1-icon" name="utensils" size={28} color={c.text} />
            <View testID="resto-1-copy" style={styles.resto1Copy}>
              <Text testID="resto-1-name" style={styles.resto1Name}>Green Bowl Kitchen</Text>
              <Text testID="resto-1-meta" style={styles.resto1Meta}>
                {'⭐ 4,8  ·  20–30 min  ·  Livraison 1,99 €'}
              </Text>
            </View>
          </View>
          <Text testID="resto-1-description" style={styles.resto1Description}>
            Bowls, poulet grillé et légumes frais
          </Text>
        </Press>
      )}
      {found.shows('resto-2') && (
        <Press testID="resto-2" onPress={() => nav.go('plat-pizza')} style={styles.resto2}>
          <View testID="resto-2-row" style={styles.resto2Row}>
            <Icon testID="resto-2-icon" name="utensils" size={28} color={c.text} />
            <View testID="resto-2-copy" style={styles.resto2Copy}>
              <Text testID="resto-2-name" style={styles.resto2Name}>Bella Pizza</Text>
              <Text testID="resto-2-meta" style={styles.resto2Meta}>
                {'⭐ 4,6  ·  25–40 min  ·  Livraison 1,99 €'}
              </Text>
            </View>
          </View>
          <Text testID="resto-2-description" style={styles.resto2Description}>
            Pizzas artisanales et recettes italiennes
          </Text>
        </Press>
      )}
      {found.shows('resto-3') && (
        <Press testID="resto-3" onPress={() => nav.go('plat-ramen')} style={styles.resto3}>
          <View testID="resto-3-row" style={styles.resto3Row}>
            <Icon testID="resto-3-icon" name="utensils" size={28} color={c.text} />
            <View testID="resto-3-copy" style={styles.resto3Copy}>
              <Text testID="resto-3-name" style={styles.resto3Name}>Umami Street</Text>
              <Text testID="resto-3-meta" style={styles.resto3Meta}>
                {'⭐ 4,7  ·  30–40 min  ·  Livraison 1,99 €'}
              </Text>
            </View>
          </View>
          <Text testID="resto-3-description" style={styles.resto3Description}>
            Cuisine asiatique et plats réconfortants
          </Text>
        </Press>
      )}
      <Button
        testID="home-basket"
        label={cart.total('Voir mon panier · 14,90 €')}
        onPress={() => nav.go('panier')}
        press={motion.fast}
      />
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    homeRootContent: { gap: 16, padding: space[4] },
    homeRoot: { backgroundColor: c.background, flex: 1 },
    brand: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    brandTitle: { ...font.title, color: c.text, flexShrink: 1 },
    location: { ...font.caption, color: c.muted },
    hero: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    welcome: { ...font.subtitle, color: c.text },
    welcomeDescription: { ...font.body, color: c.text },
    headingRestos: { ...font.subtitle, color: c.text },
    resto1: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    resto1Row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    resto1Copy: { gap: 4, flexShrink: 1 },
    resto1Name: { ...font.subtitle, color: c.text },
    resto1Meta: { ...font.caption, color: c.muted },
    resto1Description: { ...font.body, color: c.text },
    resto2: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    resto2Row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    resto2Copy: { gap: 4, flexShrink: 1 },
    resto2Name: { ...font.subtitle, color: c.text },
    resto2Meta: { ...font.caption, color: c.muted },
    resto2Description: { ...font.body, color: c.text },
    resto3: {
      gap: 10,
      padding: space[4],
      backgroundColor: c.surface,
      borderRadius: radius.lg,
      boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    },
    resto3Row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    resto3Copy: { gap: 4, flexShrink: 1 },
    resto3Name: { ...font.subtitle, color: c.text },
    resto3Meta: { ...font.caption, color: c.muted },
    resto3Description: { ...font.body, color: c.text },
  });
