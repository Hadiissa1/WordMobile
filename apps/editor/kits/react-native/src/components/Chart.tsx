import { Fragment } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { font, useColors, useScheme } from '../theme';
import type { Entering } from './motion';

export type ChartPoint = { label: string; value: number; color?: string };
type Props = {
  kind: 'bar' | 'line' | 'area' | 'donut';
  data: ChartPoint[];
  /** Ce que montre le graphique, lu par les lecteurs d'écran. */
  alt: string;
  color?: string;
  testID?: string;
  entering?: Entering;
  style?: StyleProp<ViewStyle>;
};

/** Couleurs des parts d'un anneau, lisibles aussi par une personne daltonienne. */
const SLICES = {
  light: ['#257DE0', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17', '#6A4CE2', '#EC4647'],
  dark: ['#338CED', '#E76624', '#00A888', '#D28E05', '#E24D8B', '#0AAC23', '#9887EF', '#EB6263'],
};

const format = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

export function Chart({ kind, data, alt, color, testID, entering, style }: Props) {
  return (
    <Animated.View testID={testID} entering={entering} accessible accessibilityRole="image" accessibilityLabel={alt} style={[styles.box, style]}>
      {kind === 'donut' ? <Donut data={data} /> : <Axes kind={kind} data={data} color={color} />}
    </Animated.View>
  );
}

function Donut({ data }: { data: ChartPoint[] }) {
  const c = useColors();
  const palette = SLICES[useScheme()];
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const visible = data.filter((d) => d.value > 0).length;
  const round = 2 * Math.PI * 38;
  let from = 0;
  const slices = data.map((d, i) => {
    const share = total ? d.value / total : 0;
    const slice = { ...d, share, from, fill: d.color ?? palette[i] ?? c.muted };
    from += share;
    return slice;
  });
  return (
    <View style={styles.donut}>
      <Svg viewBox="0 0 100 100" style={styles.ring}>
        <Circle cx={50} cy={50} r={38} fill="none" stroke={c.border} strokeWidth={16} />
        {slices.map((s, i) => (
          <Circle
            key={i}
            cx={50}
            cy={50}
            r={38}
            fill="none"
            stroke={s.fill}
            strokeWidth={16}
            strokeDasharray={[Math.max(0, s.share - (visible > 1 ? 0.008 : 0)) * round, round]}
            strokeDashoffset={-s.from * round}
            transform="rotate(-90 50 50)"
          />
        ))}
      </Svg>
      <View style={styles.legend}>
        {slices.map((s, i) => (
          <View key={i} style={styles.item}>
            <View style={[styles.dot, { backgroundColor: s.fill }]} />
            <Text numberOfLines={1} style={[font.caption, styles.grow, { color: c.muted }]}>
              {s.label}
            </Text>
            <Text style={[font.caption, { color: c.text }]}>{format(s.value)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Axes({ kind, data, color }: { kind: 'bar' | 'line' | 'area'; data: ChartPoint[]; color?: string }) {
  const c = useColors();
  const main = color ?? c.primary;
  const max = Math.max(...data.map((d) => d.value)) || 1;
  const n = data.length;
  // Beaucoup de points : un nom sur deux, sur trois...
  const every = Math.ceil(n / 7);
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => 100 - (v / max) * 100;
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)} ${y(d.value)}`).join(' ');
  return (
    <>
      <Text style={[font.caption, { color: c.muted }]}>max. {format(max)}</Text>
      <View style={[styles.plot, { borderColor: c.border }]}>
        {kind === 'bar' ? (
          data.map((d, i) => (
            <View key={i} style={styles.slot}>
              <View style={[styles.bar, { height: `${(d.value / max) * 100}%`, backgroundColor: d.color ?? main }]} />
            </View>
          ))
        ) : (
          <>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
              {kind === 'area' ? <Path d={`${line} L${x(n - 1)} 100 L${x(0)} 100 Z`} fill={main} opacity={0.18} /> : null}
              <Path d={line} fill="none" stroke={main} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </Svg>
            {n > 14
              ? null
              : data.map((d, i) => (
                  <View key={i} style={[styles.point, { left: `${x(i)}%`, top: `${y(d.value)}%`, backgroundColor: d.color ?? main }]} />
                ))}
          </>
        )}
      </View>
      <View style={styles.names}>
        {data.map((d, i) => (
          <Fragment key={i}>
            {i % every === 0 ? (
              <Text numberOfLines={1} style={[font.caption, styles.name, { color: c.muted, flex: Math.min(every, n - i) }]}>
                {d.label}
              </Text>
            ) : null}
          </Fragment>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  box: { height: 190, gap: 6 },
  donut: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16 },
  ring: { width: '45%', height: '100%' },
  legend: { flex: 1, gap: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 3 },
  grow: { flex: 1 },
  plot: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: 1, borderBottomWidth: 1 },
  slot: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: '62%', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  point: { position: 'absolute', width: 8, height: 8, marginLeft: -4, marginTop: -4, borderRadius: 4 },
  names: { flexDirection: 'row' },
  name: { textAlign: 'center' },
});
