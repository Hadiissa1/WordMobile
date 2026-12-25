import Feather from '@expo/vector-icons/Feather';
import type { ComponentProps } from 'react';

type Name = ComponentProps<typeof Feather>['name'];

/** Icône Feather (https://feathericons.com) ; un nom inconnu devient un cercle. */
export function Icon({ name, size = 24, color, testID }: { name: string; size?: number; color: string; testID?: string }) {
  const known = Object.hasOwn(Feather.glyphMap, name) ? (name as Name) : 'circle';
  return <Feather testID={testID} name={known} size={size} color={color} />;
}
