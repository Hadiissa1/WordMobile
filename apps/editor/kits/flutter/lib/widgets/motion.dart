import 'package:material_ui/material_ui.dart';

import '../theme.dart';

enum EnterEffect { fade, fadeUp, slideUp, scaleIn }

/// Animation d'apparition, coupée si le téléphone demande moins d'animations.
class Enter extends StatefulWidget {
  const Enter({
    super.key,
    required this.effect,
    required this.timing,
    this.delay = 0,
    required this.child,
  });

  final EnterEffect effect;
  final MotionToken timing;

  /// En millisecondes.
  final int delay;
  final Widget child;

  @override
  State<Enter> createState() => _EnterState();
}

class _EnterState extends State<Enter> with SingleTickerProviderStateMixin {
  late final int _total = widget.delay + widget.timing.duration.inMilliseconds;
  late final _controller = AnimationController(
    vsync: this,
    duration: Duration(milliseconds: _total),
  );
  // Le délai fait partie de l'animation : rien à annuler si l'écran se ferme.
  late final _progress = _controller.drive(
    CurveTween(
      curve: Interval(
        _total == 0 ? 0 : widget.delay / _total,
        1,
        curve: widget.timing.curve,
      ),
    ),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _controller.value = 1;
    } else if (_controller.isDismissed) {
      _controller.forward();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final height = MediaQuery.sizeOf(context).height;
    return AnimatedBuilder(
      animation: _progress,
      child: widget.child,
      builder: (_, child) {
        final p = _progress.value;
        final move = switch (widget.effect) {
          EnterEffect.fadeUp => Matrix4.translationValues(0, 16 * (1 - p), 0),
          EnterEffect.slideUp => Matrix4.translationValues(
            0,
            height * (1 - p),
            0,
          ),
          EnterEffect.scaleIn => Matrix4.diagonal3Values(
            0.9 + 0.1 * p,
            0.9 + 0.1 * p,
            1,
          ),
          EnterEffect.fade => Matrix4.identity(),
        };
        return Opacity(
          opacity: widget.effect == EnterEffect.slideUp ? 1 : p.clamp(0, 1),
          child: Transform(
            transform: move,
            alignment: Alignment.center,
            child: child,
          ),
        );
      },
    );
  }
}

/// Zone à toucher, qui rétrécit un peu sous le doigt si [press] est donné.
class Press extends StatefulWidget {
  const Press({
    super.key,
    this.onTap,
    this.press,
    this.label,
    required this.child,
  });

  final VoidCallback? onTap;
  final MotionToken? press;

  /// Lu par les lecteurs d'écran, quand le contenu ne suffit pas.
  final String? label;
  final Widget child;

  @override
  State<Press> createState() => _PressState();
}

class _PressState extends State<Press> {
  bool _down = false;

  void _set(bool down) => setState(() => _down = down);

  @override
  Widget build(BuildContext context) {
    final press = widget.press;
    final still = press == null || MediaQuery.disableAnimationsOf(context);
    return Semantics(
      button: true,
      label: widget.label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.onTap ?? () {},
        onTapDown: still ? null : (_) => _set(true),
        onTapUp: still ? null : (_) => _set(false),
        onTapCancel: still ? null : () => _set(false),
        child: still
            ? widget.child
            : AnimatedScale(
                scale: _down ? 0.97 : 1,
                duration: press.duration,
                curve: press.curve,
                child: widget.child,
              ),
      ),
    );
  }
}

/// Bloc de chargement : l'opacité va et vient tant qu'il est affiché.
class Pulse extends StatefulWidget {
  const Pulse({super.key, required this.timing, required this.child});

  final MotionToken timing;
  final Widget child;

  @override
  State<Pulse> createState() => _PulseState();
}

class _PulseState extends State<Pulse> with SingleTickerProviderStateMixin {
  late final _controller = AnimationController(
    vsync: this,
    duration: widget.timing.duration,
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: _controller
          .drive(CurveTween(curve: widget.timing.curve))
          .drive(Tween(begin: 1, end: 0.45)),
      child: widget.child,
    );
  }
}
