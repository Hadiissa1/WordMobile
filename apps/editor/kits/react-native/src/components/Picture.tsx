import { Image, StyleSheet, Text } from 'react-native';

import { font, useColors } from '../theme';
import { Icon } from './Icon';
import { Press, type PressProps } from './motion';
import { PHOTO_FILES } from '../photos';
import { drawingFor, PhotoDrawing } from './PhotoDrawing';

type Props = Omit<PressProps, 'children'> & {
  /** Adresse https de l'image, ou votre photo (`photos/pizza.jpg`) ; sans elle, un dessin d'exemple ou un emplacement coloré. */
  src?: string;
  alt: string;
  fit?: 'cover' | 'contain';
  color?: string;
};

export function Picture({ src, alt, fit = 'cover', color, style, onPress, ...rest }: Props) {
  const c = useColors();
  const ink = color ?? c.muted;
  const { width } = StyleSheet.flatten([style]) ?? {};
  const drawing = src ? undefined : drawingFor(alt);
  const small = typeof width === 'number' && width < 100;
  return (
    <Press accessibilityRole={onPress ? 'imagebutton' : 'image'} accessibilityLabel={alt} disabled={!onPress} onPress={onPress} {...rest} style={[styles.box, style]}>
      {src ? (
        <Image source={PHOTO_FILES[src] ?? { uri: src }} resizeMode={fit} style={StyleSheet.absoluteFill} />
      ) : drawing ? (
        <PhotoDrawing drawing={drawing} />
      ) : (
        <>
          <Icon name="image" size={28} color={ink} />
          {small ? null : <Text style={[font.caption, styles.alt, { color: ink }]}>{alt}</Text>}
        </>
      )}
    </Press>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 4, overflow: 'hidden', backgroundColor: 'rgba(128, 128, 128, 0.16)' },
  alt: { textAlign: 'center', paddingHorizontal: 6 },
});
