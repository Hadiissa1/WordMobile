import 'package:material_ui/material_ui.dart';

import '../saved.dart';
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

/// Icône qui bascule au toucher. Avec [name], son état reste sur le
/// téléphone ; sans lui, il s'oublie avec l'écran.
class AppToggle extends StatefulWidget {
  const AppToggle(
    this.kind, {
    super.key,
    required this.label,
    required this.ink,
    this.size = 24,
    this.press,
    this.name,
  });

  final ToggleKind kind;
  final String label;
  final Color ink;
  final double size;
  final MotionToken? press;

  /// Nom sous lequel le choix est gardé.
  final String? name;

  @override
  State<AppToggle> createState() => _AppToggleState();
}

class _AppToggleState extends State<AppToggle> {
  bool _own = false;

  @override
  Widget build(BuildContext context) {
    final name = widget.name;
    final on = name == null ? _own : saved.isOn(name);
    return Semantics(
      toggled: on,
      child: Press(
        label: widget.label,
        press: widget.press,
        onTap: () => setState(() {
          _own = !on;
          if (name != null) saved[name] = !on;
        }),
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
