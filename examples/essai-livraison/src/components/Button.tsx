import { StyleSheet, Text } from 'react-native';

import { font, radius, useColors } from '../theme';
import { Icon } from './Icon';
import { Press, type PressProps } from './motion';

type Props = Omit<PressProps, 'children'> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  icon?: string;
  /** Couleur du texte et de l'icône, à la place de celle de la variante. */
  color?: string;
};

export function Button({ label, variant = 'primary', icon, color, style, ...rest }: Props) {
  const c = useColors();
  const look = {
    primary: { ink: c.onPrimary, box: { backgroundColor: c.primary } },
    secondary: { ink: c.text, box: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border } },
    ghost: { ink: c.primary, box: {} },
  }[variant];
  const ink = color ?? look.ink;
  return (
    <Press accessibilityLabel={label} {...rest} style={[styles.box, look.box, style]}>
      {icon ? <Icon name={icon} size={18} color={ink} /> : null}
      <Text style={[font.button, styles.label, { color: ink }]}>{label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: 44,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radius.md,
  },
  label: { flexShrink: 1, textAlign: 'center' },
});
