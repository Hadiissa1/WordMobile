import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// Texte dont le nombre défile de zéro à sa valeur.
class CountUp extends StatelessWidget {
  const CountUp(
    this.text, {
    super.key,
    required this.timing,
    this.delay = 0,
    this.style,
  });

  final String text;
  final MotionToken timing;

  /// En millisecondes.
  final int delay;
  final TextStyle? style;

  /// Le premier nombre à la part [p] de sa valeur ; espaces, virgule et unité
  /// restent.
  static String at(String text, double p) {
    final found = RegExp(r'\d(?:[\d\s.,]*\d)?').firstMatch(text)?.group(0);
    if (found == null || p >= 1) return text;
    final digits = found.replaceAll(RegExp(r'\D'), '');
    if (digits.length > 15) return text;
    final decimals =
        RegExp(r'[.,](\d{1,2})$').firstMatch(found)?.group(1)!.length ?? 0;
    var left = (int.parse(digits) * p).round().toString().padLeft(
      decimals + 1,
      '0',
    );
    var out = '';
    for (var i = found.length - 1; i >= 0 && left.isNotEmpty; i--) {
      if (RegExp(r'\d').hasMatch(found[i])) {
        out = left[left.length - 1] + out;
        left = left.substring(0, left.length - 1);
      } else {
        out = found[i] + out;
      }
    }
    return text.replaceFirst(found, out);
  }

  @override
  Widget build(BuildContext context) {
    final still = MediaQuery.disableAnimationsOf(context);
    final total = delay + timing.duration.inMilliseconds;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: still ? 1 : 0, end: 1),
      duration: Duration(milliseconds: total),
      curve: Interval(
        total == 0 ? 0 : delay / total,
        1,
        curve: Curves.easeOutCubic,
      ),
      builder: (_, p, _) => Text(
        at(text, p),
        semanticsLabel: text,
        style: (style ?? const TextStyle()).copyWith(
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
    );
  }
}
