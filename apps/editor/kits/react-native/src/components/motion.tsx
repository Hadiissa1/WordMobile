import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeInUp,
  FlipInEasyX,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  ZoomIn,
  type EntryOrExitLayoutType,
} from 'react-native-reanimated';

import type { MotionToken } from '../theme';

const CURVES = {
  linear: Easing.linear,
  'ease-in': Easing.in(Easing.ease),
  'ease-out': Easing.out(Easing.ease),
  'ease-in-out': Easing.inOut(Easing.ease),
  spring: Easing.out(Easing.ease),
};
const EFFECTS = {
  fade: FadeIn,
  fadeUp: FadeInDown,
  slideUp: SlideInDown,
  scaleIn: ZoomIn,
  slideLeft: FadeInRight,
  slideRight: FadeInLeft,
  dropIn: FadeInUp,
  flipIn: FlipInEasyX,
};

/** Animation d'apparition, coupée si le téléphone demande moins d'animations. */
export function enter(effect: keyof typeof EFFECTS, timing: MotionToken, delay = 0) {
  const base = EFFECTS[effect].delay(delay);
  return timing.easing === 'spring' ? base.springify() : base.duration(timing.duration).easing(CURVES[timing.easing]);
}

export type Entering = EntryOrExitLayoutType;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressProps = Omit<PressableProps, 'style' | 'children'> & {
  /** Rythme de l'effet au toucher ; absent : pas d'effet. */
  press?: MotionToken;
  entering?: Entering;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/** Place dans le parent : à part du reste, pour animer l'arrivée sans gêner le toucher. */
const PLACE = /^(margin|flex(Grow|Shrink|Basis)?$|alignSelf|width|minWidth|maxWidth|height)/;

/** Zone à toucher, qui rétrécit un peu sous le doigt. */
export function Press({ entering, ...props }: PressProps) {
  if (!entering) return <Touch {...props} />;
  const style = Object.entries(StyleSheet.flatten(props.style) ?? {});
  const [place, look] = [true, false].map((outside) => Object.fromEntries(style.filter(([name]) => PLACE.test(name) === outside)));
  return (
    <Animated.View entering={entering} style={place}>
      <Touch {...props} style={[look, { flexGrow: 1 }]} />
    </Animated.View>
  );
}

function Touch({ press, style, children, ...rest }: PressProps) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const to = (value: number) => {
    if (!press) return;
    scale.value =
      press.easing === 'spring' ? withSpring(value) : withTiming(value, { duration: press.duration, easing: CURVES[press.easing] });
  };
  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...rest}
      onPressIn={() => to(0.97)}
      onPressOut={() => to(1)}
      style={[style, press ? animated : null]}
    >
      {children}
    </AnimatedPressable>
  );
}

type LoopProps = { timing: MotionToken; entering?: Entering; testID?: string; style?: StyleProp<ViewStyle>; children?: ReactNode };

/** Une valeur qui va de 0 à 1 et revient, tant que l'élément est affiché. */
function useBackAndForth(timing: MotionToken) {
  const at = useSharedValue(0);
  useEffect(() => {
    at.value = withRepeat(withTiming(1, { duration: timing.duration, easing: CURVES[timing.easing] }), -1, true);
    return () => cancelAnimation(at);
  }, [at, timing]);
  return at;
}

/** Monte et descend doucement. */
export function Floating({ timing, style, children, ...rest }: LoopProps) {
  const at = useBackAndForth(timing);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: -8 * at.value }] }));
  return (
    <Animated.View {...rest} style={[style, animated]}>
      {children}
    </Animated.View>
  );
}

/** Bloc de chargement : l'opacité va et vient. */
export function Pulse({ timing, style, children, ...rest }: LoopProps) {
  const at = useBackAndForth(timing);
  const animated = useAnimatedStyle(() => ({ opacity: 1 - 0.55 * at.value }));
  return (
    <Animated.View {...rest} style={[style, animated]}>
      {children}
    </Animated.View>
  );
}
