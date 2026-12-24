import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../theme.dart';

enum ChartKind { bar, line, area, donut }

class ChartPoint {
  const ChartPoint(this.label, this.value, [this.color]);

  final String label;
  final double value;
  final Color? color;
}

/// Graphique ; il remplit la hauteur que lui donne l'écran.
class Chart extends StatelessWidget {
  const Chart({
    super.key,
    required this.kind,
    required this.data,
    required this.alt,
    this.color,
  });

  final ChartKind kind;
  final List<ChartPoint> data;

  /// Ce que montre le graphique, lu par les lecteurs d'écran.
  final String alt;
  final Color? color;

  /// Couleurs des parts d'un anneau, lisibles aussi par une personne
  /// daltonienne.
  static const _light = [
    Color(0xFF257DE0),
    Color(0xFFF47230),
    Color(0xFF00B894),
    Color(0xFFF2A600),
    Color(0xFFEE7FAC),
    Color(0xFF008A17),
    Color(0xFF6A4CE2),
    Color(0xFFEC4647),
  ];
  static const _dark = [
    Color(0xFF338CED),
    Color(0xFFE76624),
    Color(0xFF00A888),
    Color(0xFFD28E05),
    Color(0xFFE24D8B),
    Color(0xFF0AAC23),
    Color(0xFF9887EF),
    Color(0xFFEB6263),
  ];

  /// 1234.5 → « 1 234,5 ».
  static String _format(double v) {
    final parts = v.toStringAsFixed(2).split('.');
    final whole = parts[0].replaceAllMapped(
      RegExp(r'\B(?=(\d{3})+$)'),
      (_) => '\u202f',
    );
    final rest = parts[1].replaceFirst(RegExp(r'0+$'), '');
    return rest.isEmpty ? whole : '$whole,$rest';
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      image: true,
      label: alt,
      excludeSemantics: true,
      child: kind == ChartKind.donut ? _donut(context) : _axes(context),
    );
  }

  Widget _donut(BuildContext context) {
    final c = AppColors.of(context);
    final palette = Theme.of(context).brightness == Brightness.dark
        ? _dark
        : _light;
    final colors = [
      for (final (i, d) in data.indexed)
        d.color ?? (i < palette.length ? palette[i] : c.muted),
    ];
    return Row(
      spacing: 16,
      children: [
        Expanded(
          flex: 45,
          child: CustomPaint(
            size: Size.infinite,
            painter: _Ring(data, colors, c.border),
          ),
        ),
        Expanded(
          flex: 55,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: 6,
            children: [
              for (final (i, d) in data.indexed)
                Row(
                  spacing: 8,
                  children: [
                    Container(
                      width: 10,
                      height: 10,
                      decoration: BoxDecoration(
                        color: colors[i],
                        borderRadius: BorderRadius.circular(3),
                      ),
                    ),
                    Expanded(
                      child: Text(
                        d.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.caption.copyWith(color: c.muted),
                      ),
                    ),
                    Text(
                      _format(d.value),
                      style: AppText.caption.copyWith(color: c.text),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _axes(BuildContext context) {
    final c = AppColors.of(context);
    final main = color ?? c.primary;
    final top = data.map((d) => d.value).reduce(math.max);
    final max = top == 0 ? 1.0 : top;
    final small = AppText.caption.copyWith(color: c.muted);
    // Beaucoup de points : un nom sur deux, sur trois...
    final every = (data.length / 7).ceil();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 6,
      children: [
        Text('max. ${_format(max)}', style: small),
        Expanded(
          child: DecoratedBox(
            decoration: BoxDecoration(
              border: Border.symmetric(horizontal: BorderSide(color: c.border)),
            ),
            child: kind == ChartKind.bar
                ? Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (final d in data)
                        Expanded(
                          child: FractionallySizedBox(
                            alignment: Alignment.bottomCenter,
                            widthFactor: 0.62,
                            heightFactor: d.value / max,
                            child: DecoratedBox(
                              decoration: BoxDecoration(
                                color: d.color ?? main,
                                borderRadius: const BorderRadius.vertical(
                                  top: Radius.circular(4),
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  )
                : CustomPaint(
                    painter: _Line(data, max, main, kind == ChartKind.area),
                  ),
          ),
        ),
        Row(
          children: [
            for (var i = 0; i < data.length; i += every)
              Expanded(
                flex: math.min(every, data.length - i),
                child: Text(
                  data[i].label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: small,
                ),
              ),
          ],
        ),
      ],
    );
  }
}

class _Line extends CustomPainter {
  const _Line(this.data, this.max, this.color, this.filled);

  final List<ChartPoint> data;
  final double max;
  final Color color;
  final bool filled;

  @override
  void paint(Canvas canvas, Size size) {
    final points = [
      for (final (i, d) in data.indexed)
        Offset(
          (i + 0.5) / data.length * size.width,
          (1 - d.value / max) * size.height,
        ),
    ];
    if (filled) {
      final area = Path()
        ..addPolygon([
          ...points,
          Offset(points.last.dx, size.height),
          Offset(points.first.dx, size.height),
        ], true);
      canvas.drawPath(area, Paint()..color = color.withValues(alpha: 0.18));
    }
    canvas.drawPath(
      Path()..addPolygon(points, false),
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeJoin = StrokeJoin.round
        ..strokeCap = StrokeCap.round,
    );
    if (data.length > 14) return;
    for (final (i, p) in points.indexed) {
      canvas.drawCircle(p, 4, Paint()..color = data[i].color ?? color);
    }
  }

  @override
  bool shouldRepaint(_Line old) =>
      old.data != data || old.color != color || old.filled != filled;
}

class _Ring extends CustomPainter {
  const _Ring(this.data, this.colors, this.track);

  final List<ChartPoint> data;
  final List<Color> colors;
  final Color track;

  @override
  void paint(Canvas canvas, Size size) {
    final unit = size.shortestSide / 100;
    final rect = Rect.fromCircle(
      center: size.center(Offset.zero),
      radius: 38 * unit,
    );
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 16 * unit;
    canvas.drawArc(rect, 0, 2 * math.pi, false, paint..color = track);
    final total = data.fold(0.0, (sum, d) => sum + d.value);
    if (total == 0) return;
    final gap = data.where((d) => d.value > 0).length > 1 ? 0.008 : 0.0;
    var from = 0.0;
    for (final (i, d) in data.indexed) {
      final share = d.value / total;
      if (share > gap) {
        canvas.drawArc(
          rect,
          (from - 0.25) * 2 * math.pi,
          (share - gap) * 2 * math.pi,
          false,
          paint..color = colors[i],
        );
      }
      from += share;
    }
  }

  @override
  bool shouldRepaint(_Ring old) => old.data != data || old.track != track;
}
