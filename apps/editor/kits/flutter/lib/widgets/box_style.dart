import 'package:material_ui/material_ui.dart';

/// Ce qu'un écran change à l'aspect d'un composant.
class BoxStyle {
  const BoxStyle({
    this.color,
    this.radius,
    this.border,
    this.shadow,
    this.padding,
    this.width,
    this.height,
  });

  final Color? color;
  final double? radius;
  final BoxBorder? border;
  final List<BoxShadow>? shadow;
  final EdgeInsets? padding;
  final double? width;
  final double? height;
}

abstract final class Shadows {
  static const sm = [
    BoxShadow(color: Color(0x14000000), blurRadius: 2, offset: Offset(0, 1)),
    BoxShadow(color: Color(0x0F000000), blurRadius: 3, offset: Offset(0, 1)),
  ];
  static const md = [
    BoxShadow(color: Color(0x1A000000), blurRadius: 10, offset: Offset(0, 4)),
  ];
  static const lg = [
    BoxShadow(color: Color(0x29000000), blurRadius: 28, offset: Offset(0, 12)),
  ];
}
