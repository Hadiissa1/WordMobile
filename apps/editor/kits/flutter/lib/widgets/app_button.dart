import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'box_style.dart';
import 'motion.dart';

enum ButtonVariant { primary, secondary, ghost }

class AppButton extends StatelessWidget {
  const AppButton({
    super.key,
    required this.label,
    this.variant = ButtonVariant.primary,
    this.icon,
    this.ink,
    this.box = const BoxStyle(),
    this.press,
    this.onTap,
  });

  final String label;
  final ButtonVariant variant;
  final IconData? icon;

  /// Couleur du texte et de l'icône, à la place de celle de la variante.
  final Color? ink;
  final BoxStyle box;
  final MotionToken? press;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final (text, fill, border) = switch (variant) {
      ButtonVariant.primary => (c.onPrimary, c.primary, null),
      ButtonVariant.secondary => (
        c.text,
        c.surface,
        Border.all(color: c.border),
      ),
      ButtonVariant.ghost => (c.primary, null, null),
    };
    final color = ink ?? text;
    return Press(
      onTap: onTap,
      press: press,
      child: Container(
        width: box.width,
        height: box.height,
        constraints: const BoxConstraints(minHeight: 44),
        padding: box.padding ?? const EdgeInsets.symmetric(horizontal: 16),
        decoration: BoxDecoration(
          color: box.color ?? fill,
          borderRadius: BorderRadius.circular(box.radius ?? AppRadius.md),
          border: box.border ?? border,
          boxShadow: box.shadow,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          spacing: 8,
          children: [
            if (icon != null) Icon(icon, size: 18, color: color),
            Flexible(
              child: Text(
                label,
                textAlign: TextAlign.center,
                style: AppText.button.copyWith(color: color),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
