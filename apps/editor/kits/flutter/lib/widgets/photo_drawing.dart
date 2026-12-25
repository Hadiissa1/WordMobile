import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

import '../photos.dart';

/// Dessin d'exemple d'une photo : ses mots, son fond et ses formes SVG.
class PhotoDrawingData {
  const PhotoDrawingData({
    required this.words,
    required this.sky,
    this.scene = false,
    required this.shapes,
  });

  /// Mots qui l'appellent, sans accents ni majuscules.
  final String words;

  /// Dégradé du fond.
  final List<Color> sky;

  /// Le dessin remplit le cadre ; sinon il y tient en entier.
  final bool scene;
  final List<String> shapes;
}

const _accents = {
  'à': 'a', 'â': 'a', 'ä': 'a', 'á': 'a', 'ã': 'a', //
  'ç': 'c', 'ñ': 'n',
  'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
  'î': 'i', 'ï': 'i', 'í': 'i',
  'ô': 'o', 'ö': 'o', 'ó': 'o', 'õ': 'o',
  'ù': 'u', 'û': 'u', 'ü': 'u', 'ú': 'u',
};

/// Le dessin d'exemple qui correspond à la description d'une photo.
PhotoDrawingData? drawingFor(String alt) {
  final words = alt.toLowerCase().split('').map((l) => _accents[l] ?? l).join();
  for (final photo in photos) {
    if (RegExp(photo.words).hasMatch(words)) return photo;
  }
  return null;
}

/// Dessin d'exemple, tant que la vraie photo manque. Il remplit sa boîte sans
/// l'agrandir.
class PhotoDrawing extends StatelessWidget {
  const PhotoDrawing(this.drawing, {super.key});

  final PhotoDrawingData drawing;

  @override
  Widget build(BuildContext context) {
    final frame = drawing.scene ? '0 0 100 100' : '-8 -8 116 116';
    return Stack(
      fit: StackFit.passthrough,
      children: [
        const SizedBox(width: 48, height: 48),
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: const Alignment(-0.5, -1),
                end: const Alignment(0.5, 1),
                colors: drawing.sky,
              ),
            ),
            child: SvgPicture.string(
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="$frame">'
              '<g fill="none" stroke-linecap="round" stroke-linejoin="round">'
              '${drawing.shapes.join()}</g></svg>',
              fit: drawing.scene ? BoxFit.cover : BoxFit.contain,
              excludeFromSemantics: true,
            ),
          ),
        ),
      ],
    );
  }
}
