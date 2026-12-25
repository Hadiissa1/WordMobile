import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';

import { useSaved } from '../saved';
import { useColors } from '../theme';
import { Icon } from './Icon';
import { Press, type PressProps } from './motion';

type Props = Omit<PressProps, 'children'> & {
  /** Cœur et signet se remplissent ; lecture et pause s'échangent. */
  icon: 'heart' | 'bookmark' | 'play' | 'pause';
  label: string;
  color: string;
  size?: number;
  /** Nom sous lequel le choix reste sur le téléphone. Sans lui, il s'oublie avec l'écran. */
  saved?: string;
};

/** Icône qui bascule au toucher. */
export function Toggle({ icon, label, color, size = 24, saved, ...rest }: Props) {
  const c = useColors();
  const [own, setOwn] = useState(false);
  const [kept, keep] = useSaved(saved ?? '', false);
  const active = saved ? kept : own;
  const flip = () => (saved ? keep(!active) : setOwn(!active));
  return (
    <Press accessibilityLabel={label} aria-selected={active} hitSlop={10} {...rest} onPress={flip}>
      {icon === 'play' || icon === 'pause' ? (
        <Icon name={active ? (icon === 'play' ? 'pause' : 'play') : icon} size={size} color={color} />
      ) : active ? (
        <Ionicons name={icon} size={size} color={c.primary} />
      ) : (
        <Icon name={icon} size={size} color={color} />
      )}
    </Press>
  );
}
