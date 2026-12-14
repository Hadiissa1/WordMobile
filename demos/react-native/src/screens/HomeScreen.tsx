import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Header } from '../components/Header';
import { ProductCard, type Product } from '../components/ProductCard';
import { PromoCard } from '../components/PromoCard';
import { TabBar, type Tab } from '../components/TabBar';
import { radius, space, typography } from '../theme/tokens';
import { usePalette } from '../theme/usePalette';

// Écran « home » (Accueil) de examples/shopyline.wordmobile.json.
// Chaque testID reprend l'id de l'élément du design, pour que les tests puissent
// vérifier que rien n'a été oublié.

const products: Product[] = [
  { id: 'product-1', name: 'Sneakers Urban', price: '59,90 €', alt: 'Photo du produit' },
  { id: 'product-2', name: 'Sac Weekend', price: '89,00 €', alt: 'Photo du produit' },
];

const tabs: Tab[] = [
  { label: 'Accueil', icon: 'home' },
  { label: 'Catégories', icon: 'grid' },
  { label: 'Panier', icon: 'cart' },
  { label: 'Profil', icon: 'user' },
];

const PRODUCTS_STAGGER = 80;

export function HomeScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState(0);

  return (
    <View testID="page" style={[styles.page, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <Header testID="top" title="ShopyLine" actions={['search', 'cart']} />

      {/* column scroll : padding et gap vont dans contentContainerStyle. */}
      <ScrollView testID="content" style={styles.content} contentContainerStyle={styles.contentInner}>
        <Text testID="hello" style={[typography.title, { color: palette.text }]}>
          Bonjour Hadi
        </Text>

        {/* input kind search : loupe à gauche dans une View en ligne. */}
        <View testID="search" style={[styles.search, { backgroundColor: palette.surface }]}>
          <Ionicons name="search-outline" size={20} color={palette.muted} />
          <TextInput
            placeholder="Rechercher un produit"
            placeholderTextColor={palette.muted}
            accessibilityLabel="Rechercher un produit"
            returnKeyType="search"
            clearButtonMode="while-editing"
            style={[typography.body, styles.searchInput, { color: palette.text }]}
          />
        </View>

        <PromoCard title="-30 % ce week-end" cta="Voir les offres" />

        <Text testID="section-title" style={[typography.subtitle, { color: palette.text }]}>
          Nouveautés
        </Text>

        <ScrollView
          testID="products"
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.products}
        >
          {products.map((product, index) => (
            <ProductCard key={product.id} product={product} index={index} stagger={PRODUCTS_STAGGER} />
          ))}
        </ScrollView>
      </ScrollView>

      <TabBar testID="tabs" tabs={tabs} active={activeTab} onChange={setActiveTab} bottomInset={insets.bottom} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { flex: 1 },
  contentInner: { padding: space[4], gap: space[4] },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[4],
    borderRadius: radius.full,
    minHeight: 48,
  },
  searchInput: { flex: 1, paddingVertical: space[3] },
  // Les ombres des cartes ne doivent pas être coupées par le carrousel.
  products: { gap: space[3], paddingVertical: space[1] },
});
