import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';

import { useColors } from '../theme';
import { Icon } from './Icon';
import { Press, type PressProps } from './motion';

type Props = Omit<PressProps, 'children'> & {
  /** Cœur et signet se remplissent ; lecture et pause s'échangent. */
  icon: 'heart' | 'bookmark' | 'play' | 'pause';
  label: string;
  color: string;
  size?: number;
  /** Pour garder le choix : `on` dit s'il est allumé, `onChange` quand il change. */
  on?: boolean;
  onChange?: (on: boolean) => void;
};

/** Icône qui bascule au toucher. Sans `on`, elle garde elle-même son état. */
export function Toggle({ icon, label, color, size = 24, on, onChange, ...rest }: Props) {
  const c = useColors();
  const [own, setOwn] = useState(false);
  const active = on ?? own;
  const flip = () => {
    setOwn(!active);
    onChange?.(!active);
  };
  return (
    <Press accessibilityLabel={label} accessibilityState={{ selected: active }} hitSlop={10} {...rest} onPress={flip}>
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
