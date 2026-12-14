import { Pressable, StyleSheet, Text } from 'react-native';

import { motion, radius, space, typography } from '../theme/tokens';
import { usePalette } from '../theme/usePalette';
import { Enter } from './motion';

type Props = { title: string; cta: string; onPress?: () => void };

// card « bannière promotionnelle » : fond primaire, entrée scaleIn (motion.slow).
export function PromoCard({ title, cta, onPress }: Props) {
  const palette = usePalette();
  return (
    <Enter
      testID="promo"
      effect="scaleIn"
      timing={motion.slow}
      style={[styles.card, { backgroundColor: palette.primary }]}
    >
      <Text testID="promo-title" style={[typography.subtitle, { color: palette.onPrimary }]}>
        {title}
      </Text>
      {/* button variant secondary (profil) : fond surface, bordure et texte primaires. */}
      <Pressable
        testID="promo-cta"
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          styles.cta,
          { backgroundColor: palette.surface, borderColor: palette.primary, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Text style={[typography.body, styles.ctaLabel, { color: palette.primary }]}>{cta}</Text>
      </Pressable>
    </Enter>
  );
}

const styles = StyleSheet.create({
  card: { padding: space[5], gap: space[2], borderRadius: radius.lg },
  cta: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space[4],
    minHeight: 44,
    justifyContent: 'center',
  },
  ctaLabel: { fontFamily: typography.subtitle.fontFamily, fontWeight: typography.subtitle.fontWeight },
});
