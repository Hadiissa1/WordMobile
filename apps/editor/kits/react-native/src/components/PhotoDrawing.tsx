import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { PHOTOS } from '../photos';

export type PhotoDrawingData = {
  /** Mots qui l'appellent, sans accents ni majuscules. */
  words: RegExp;
  /** Dégradé du fond. */
  sky: [string, string];
  /** Le dessin remplit le cadre ; sinon il y tient en entier. */
  scene?: boolean;
  shapes: { path: string; fill?: string; stroke?: string; width?: number; opacity?: number }[];
};

/** Le dessin d'exemple qui correspond à la description d'une photo. */
export function drawingFor(alt: string): PhotoDrawingData | undefined {
  const words = alt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return PHOTOS.find((p) => p.words.test(words));
}

/** Dessin d'exemple, tant que la vraie photo manque. */
export function PhotoDrawing({ drawing }: { drawing: PhotoDrawingData }) {
  const { sky, scene, shapes } = drawing;
  const id = `ciel-${sky[0].slice(1)}-${sky[1].slice(1)}`;
  return (
    <>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0.25" y1="0" x2="0.75" y2="1">
            <Stop offset="0" stopColor={sky[0]} />
            <Stop offset="1" stopColor={sky[1]} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} viewBox={scene ? '0 0 100 100' : '-8 -8 116 116'} preserveAspectRatio={scene ? 'xMidYMid slice' : 'xMidYMid meet'}>
        {shapes.map((s, i) => (
          <Path key={i} d={s.path} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" opacity={s.opacity} />
        ))}
      </Svg>
    </>
  );
}
