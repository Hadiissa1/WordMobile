import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// Couleur écrite pour du SVG.
String svgColor(Color c) {
  final argb = c.toARGB32();
  final rgb = (argb & 0xFFFFFF).toRadixString(16).padLeft(6, '0');
  return '#$rgb${(argb >>> 24).toRadixString(16).padLeft(2, '0')}';
}

/// Dessin vectoriel : des formes SVG dans un repère de [width] × [height].
class Drawing extends StatelessWidget {
  const Drawing({
    super.key,
    required this.alt,
    required this.width,
    required this.height,
    required this.shapes,
  });

  final String alt;
  final double width;
  final double height;
  final List<String> shapes;

  @override
  Widget build(BuildContext context) {
    final font = AppText.body.fontFamily ?? '';
    return AspectRatio(
      aspectRatio: width / height,
      child: SvgPicture.string(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 $width $height">'
        '<g font-family="$font">${shapes.join()}</g></svg>',
        semanticsLabel: alt,
      ),
    );
  }
}
