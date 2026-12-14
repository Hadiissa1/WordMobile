import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { easingOf, type MotionToken } from '../theme/tokens';

export type EnterEffect = 'fade' | 'fadeUp' | 'slideUp' | 'scaleIn';

// Effets d'entrée du design → animations d'entrée Reanimated (profil, motion.effects).
// fadeUp = FadeInDown : l'élément part un peu plus bas et monte.
const builders = {
  fade: FadeIn,
  fadeUp: FadeInDown,
  slideUp: SlideInDown,
  scaleIn: ZoomIn,
} as const;

export function enterAnimation(effect: EnterEffect, timing: MotionToken, delay = 0) {
  const base = builders[effect].delay(delay);
  if (timing.easing === 'spring') {
    // La durée du token n'est qu'un ordre de grandeur avec springify().
    return base.springify();
  }
  const easing = easingOf(timing);
  return easing ? base.duration(timing.duration).easing(easing) : base.duration(timing.duration);
}

type EnterProps = {
  effect: EnterEffect;
  timing: MotionToken;
  delay?: number;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

export function Enter({ effect, timing, delay = 0, testID, style, children }: EnterProps) {
  return (
    <Animated.View testID={testID} entering={enterAnimation(effect, timing, delay)} style={style}>
      {children}
    </Animated.View>
  );
}

type PressScaleProps = Omit<PressableProps, 'style' | 'children'> & {
  timing: MotionToken;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

const PRESSED_SCALE = 0.97;

// pressScale : l'élément se réduit légèrement tant qu'on appuie dessus.
export function PressScale({ timing, style, children, onPressIn, onPressOut, ...rest }: PressScaleProps) {
  const scale = useSharedValue(1);
  const animate = (to: number) => {
    const easing = easingOf(timing);
    scale.value =
      timing.easing === 'spring'
        ? withSpring(to)
        : withTiming(to, easing ? { duration: timing.duration, easing } : { duration: timing.duration });
  };
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      {...rest}
      onPressIn={(e) => {
        animate(PRESSED_SCALE);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animate(1);
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}
