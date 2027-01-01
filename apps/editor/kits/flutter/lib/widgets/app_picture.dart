import 'package:material_ui/material_ui.dart';

import '../photos.dart';
import '../theme.dart';
import 'box_style.dart';
import 'motion.dart';

const _accents = {
  'à': 'a', 'â': 'a', 'ä': 'a', 'á': 'a', 'ã': 'a', //
  'ç': 'c', 'ñ': 'n',
  'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
  'î': 'i', 'ï': 'i', 'í': 'i',
  'ô': 'o', 'ö': 'o', 'ó': 'o', 'õ': 'o',
  'ù': 'u', 'û': 'u', 'ü': 'u', 'ú': 'u',
};

/// La photo d'exemple qui correspond à la description d'une image.
String? sampleFor(String alt) {
  final words = alt.toLowerCase().split('').map((l) => _accents[l] ?? l).join();
  for (final sample in samples.entries) {
    if (RegExp(sample.key).hasMatch(words)) return sample.value;
  }
  return null;
}

/// Image : une adresse, ou une photo du dossier `photos`. Sans l'une ni
/// l'autre, une photo d'exemple ou un emplacement coloré.
class AppPicture extends StatelessWidget {
  const AppPicture({
    super.key,
    this.src,
    required this.alt,
    this.fit = BoxFit.cover,
    this.ink,
    this.box = const BoxStyle(),
    this.press,
    this.onTap,
  });

  final String? src;
  final String alt;
  final BoxFit fit;
  final Color? ink;
  final BoxStyle box;
  final MotionToken? press;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final color = ink ?? AppColors.of(context).muted;
    final small = (box.width ?? 100) < 100;
    final sample = sampleFor(alt);
    final frame = Center(
      widthFactor: 1,
      heightFactor: 1,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        spacing: 4,
        children: [
          Icon(Icons.image_outlined, size: 28, color: color),
          if (!small)
            Flexible(
              child: Text(
                alt,
                textAlign: TextAlign.center,
                overflow: TextOverflow.ellipsis,
                style: AppText.caption.copyWith(color: color),
              ),
            ),
        ],
      ),
    );
    final empty = sample == null ? frame : Image.asset(sample, fit: fit);
    final picture = Container(
      width: box.width,
      height: box.height,
      constraints: const BoxConstraints(minHeight: 48),
      padding: box.padding,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: box.color ?? const Color(0x29808080),
        borderRadius: BorderRadius.circular(box.radius ?? 0),
        border: box.border,
        boxShadow: box.shadow,
      ),
      child: src == null
          ? empty
          : src!.startsWith('photos/')
          ? Image.asset(src!, fit: fit, errorBuilder: (_, _, _) => empty)
          : Image.network(src!, fit: fit, errorBuilder: (_, _, _) => empty),
    );
    return Semantics(
      image: true,
      label: alt,
      excludeSemantics: true,
      child: onTap == null && press == null
          ? picture
          : Press(onTap: onTap, press: press, child: picture),
    );
  }
}
