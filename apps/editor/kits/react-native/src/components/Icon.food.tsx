import Feather from '@expo/vector-icons/Feather';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps } from 'react';

type Name = ComponentProps<typeof Feather>['name'];

/** Icône Feather (https://feathericons.com), et les couverts de Material, que Feather n'a pas ; un nom inconnu devient un cercle. */
export function Icon({ name, size = 24, color, testID }: { name: string; size?: number; color: string; testID?: string }) {
  if (name === 'utensils') return <MaterialIcons testID={testID} name="restaurant" size={size} color={color} />;
  const known = Object.hasOwn(Feather.glyphMap, name) ? (name as Name) : 'circle';
  return <Feather testID={testID} name={known} size={size} color={color} />;
}
