import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'app_toggle.dart';
import 'box_style.dart';

class HeaderAction {
  const HeaderAction(IconData this.icon, this.label, [this.onTap])
    : toggle = null,
      name = null;

  /// Une icône qui s'allume et s'éteint.
  const HeaderAction.toggle(
    ToggleKind this.toggle,
    this.label,
    String this.name,
  )
    : icon = null,
      onTap = null;

  final IconData? icon;
  final ToggleKind? toggle;

  /// Nom sous lequel le choix est gardé.
  final String? name;
  final String label;
  final VoidCallback? onTap;
}

class AppHeader extends StatelessWidget {
  const AppHeader({
    super.key,
    required this.title,
    this.onBack,
    this.actions = const [],
    this.ink,
    this.box = const BoxStyle(),
  });

  final String title;
  final VoidCallback? onBack;
  final List<HeaderAction> actions;
  final Color? ink;
  final BoxStyle box;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final color = ink ?? c.text;
    Widget button(IconData icon, String label, VoidCallback? onTap) => Semantics(
      button: true,
      label: label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap ?? () {},
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
          child: Icon(icon, size: 24, color: color),
        ),
      ),
    );
    return Container(
      width: box.width,
      height: box.height,
      constraints: const BoxConstraints(minHeight: 56),
      padding: box.padding ?? const EdgeInsets.symmetric(horizontal: 8),
      decoration: BoxDecoration(
        color: box.color ?? c.surface,
        border: box.border ?? Border(bottom: BorderSide(color: c.border)),
        borderRadius: box.radius == null
            ? null
            : BorderRadius.circular(box.radius!),
        boxShadow: box.shadow,
      ),
      child: Row(
        children: [
          if (onBack != null) button(Icons.chevron_left, 'Retour', onBack),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: Text(
                title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.subtitle.copyWith(color: color),
              ),
            ),
          ),
          for (final a in actions)
            if (a.toggle case final kind?)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: AppToggle(
                  kind,
                  label: a.label,
                  ink: color,
                  name: a.name,
                ),
              )
            else
              button(a.icon!, a.label, a.onTap),
        ],
      ),
    );
  }
}
