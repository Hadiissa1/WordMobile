import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { font, radius, useColors, useScheme } from '../theme';
import { Icon } from './Icon';
import type { Entering } from './motion';

const KINDS = {
  text: {},
  email: { keyboardType: 'email-address', autoCapitalize: 'none', autoComplete: 'email' },
  password: { secureTextEntry: true, autoCapitalize: 'none', autoComplete: 'password' },
  number: { keyboardType: 'numeric' },
  search: { returnKeyType: 'search', clearButtonMode: 'while-editing' },
} satisfies Record<string, TextInputProps>;

// Une hauteur de ligne fixe coupe le texte d'un champ sur iOS. Elle est retirée, pas mise à
// `undefined` : Android la lirait comme zéro et le texte tapé serait invisible.
const { lineHeight: _, ...typing } = font.body;

type Props = Pick<TextInputProps, 'value' | 'onChangeText' | 'onSubmitEditing' | 'placeholder'> & {
  kind?: keyof typeof KINDS;
  label?: string;
  testID?: string;
  entering?: Entering;
  style?: StyleProp<ViewStyle>;
};

/** Champ de saisie. Sans `value`, il garde lui-même le texte tapé. */
export function Input({ kind = 'text', label, placeholder, value, onChangeText, onSubmitEditing, testID, entering, style }: Props) {
  const c = useColors();
  const scheme = useScheme();
  const [typed, setTyped] = useState('');
  const box = StyleSheet.flatten([{ borderRadius: radius.md, backgroundColor: c.surface }, style]) ?? {};
  return (
    <Animated.View testID={testID} entering={entering} style={[styles.field, box]}>
      {label ? <Text style={[font.caption, { color: c.text }]}>{label}</Text> : null}
      <View style={[styles.box, { borderColor: c.border, borderRadius: box.borderRadius, backgroundColor: box.backgroundColor }]}>
        {kind === 'search' ? <Icon name="search" size={18} color={c.muted} /> : null}
        <TextInput
          {...KINDS[kind]}
          accessibilityLabel={label ?? placeholder}
          keyboardAppearance={scheme}
          placeholder={placeholder}
          placeholderTextColor={c.muted}
          value={value ?? typed}
          onChangeText={onChangeText ?? setTyped}
          onSubmitEditing={onSubmitEditing}
          style={[typing, styles.input, { color: c.text }]}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  box: { minHeight: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1 },
  input: { flex: 1, minWidth: 0, paddingVertical: 10 },
});
