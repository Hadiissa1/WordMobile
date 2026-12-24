import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'motion.dart';

/// Cœur et signet se remplissent ; lecture et pause s'échangent.
enum ToggleKind {
  heart(Icons.favorite_border, Icons.favorite),
  bookmark(Icons.bookmark_border, Icons.bookmark),
  play(Icons.play_arrow, Icons.pause),
  pause(Icons.pause, Icons.play_arrow);

  const ToggleKind(this.off, this.on);

  final IconData off;
  final IconData on;

  bool get fills => this == heart || this == bookmark;
}

/// Icône qui bascule au toucher. Sans [on], elle garde elle-même son état.
class AppToggle extends StatefulWidget {
  const AppToggle(
    this.kind, {
    super.key,
    required this.label,
    required this.ink,
    this.size = 24,
    this.press,
    this.on,
    this.onChanged,
  });

  final ToggleKind kind;
  final String label;
  final Color ink;
  final double size;
  final MotionToken? press;

  /// Pour garder le choix : [on] dit s'il est allumé, [onChanged] quand il change.
  final bool? on;
  final ValueChanged<bool>? onChanged;

  @override
  State<AppToggle> createState() => _AppToggleState();
}

class _AppToggleState extends State<AppToggle> {
  bool _own = false;

  @override
  Widget build(BuildContext context) {
    final on = widget.on ?? _own;
    return Semantics(
      toggled: on,
      child: Press(
        label: widget.label,
        press: widget.press,
        onTap: () {
          setState(() => _own = !on);
          widget.onChanged?.call(!on);
        },
        child: Icon(
          on ? widget.kind.on : widget.kind.off,
          size: widget.size,
          color: on && widget.kind.fills
              ? AppColors.of(context).primary
              : widget.ink,
        ),
      ),
    );
  }
}
