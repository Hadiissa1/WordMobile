import { StyleSheet, Text, View } from 'react-native';

import { motion, radius, shadow, space, typography } from '../theme/tokens';
import { usePalette } from '../theme/usePalette';
import { Enter, PressScale } from './motion';

export type Product = { id: string; name: string; price: string; alt: string };

type Props = { product: Product; index: number; stagger: number };

// card « carte produit » : entrée fadeUp (motion.normal) décalée de index × stagger,
// et pressScale (motion.fast) à l'appui.
export function ProductCard({ product, index, stagger }: Props) {
  const palette = usePalette();
  return (
    <Enter effect="fadeUp" timing={motion.normal} delay={index * stagger}>
      <PressScale
        testID={product.id}
        timing={motion.fast}
        accessibilityRole="button"
        accessibilityLabel={`${product.name}, ${product.price}`}
        style={[styles.card, { backgroundColor: palette.surface }]}
      >
        {/* Pas de src dans le design : emplacement coloré à la taille demandée. */}
        <View
          testID={`${product.id}-img`}
          accessible
          accessibilityRole="image"
          accessibilityLabel={product.alt}
          style={[styles.image, { backgroundColor: palette.border }]}
        />
        <Text testID={`${product.id}-name`} style={[typography.body, { color: palette.text }]}>
          {product.name}
        </Text>
        <Text testID={`${product.id}-price`} style={[typography.subtitle, { color: palette.primary }]}>
          {product.price}
        </Text>
      </PressScale>
    </Enter>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 160,
    padding: space[3],
    gap: space[2],
    borderRadius: radius.md,
    boxShadow: shadow.sm,
  },
  image: { height: 120, borderRadius: radius.sm },
});
