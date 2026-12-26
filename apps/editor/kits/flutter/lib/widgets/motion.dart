import 'package:material_ui/material_ui.dart';

import '../theme.dart';

enum EnterEffect {
  fade,
  fadeUp,
  slideUp,
  scaleIn,
  slideLeft,
  slideRight,
  dropIn,
  flipIn,
}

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
          EnterEffect.slideLeft => Matrix4.translationValues(
            40 * (1 - p),
            0,
            0,
          ),
          EnterEffect.slideRight => Matrix4.translationValues(
            -40 * (1 - p),
            0,
            0,
          ),
          EnterEffect.dropIn => Matrix4.translationValues(0, -40 * (1 - p), 0),
          EnterEffect.flipIn =>
            Matrix4.identity()
              ..setEntry(3, 2, 0.0015)
              ..rotateX(1.4 * (1 - p)),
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

/// Une animation qui va et vient tant que l'élément est affiché.
class _Loop extends StatefulWidget {
  const _Loop({required this.timing, required this.child, required this.build});

  final MotionToken timing;
  final Widget child;
  final Widget Function(Animation<double> at, Widget child) build;

  @override
  State<_Loop> createState() => _LoopState();
}

class _LoopState extends State<_Loop> with SingleTickerProviderStateMixin {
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
  Widget build(BuildContext context) => widget.build(
    _controller.drive(CurveTween(curve: widget.timing.curve)),
    widget.child,
  );
}

/// Bloc de chargement : l'opacité va et vient.
class Pulse extends StatelessWidget {
  const Pulse({super.key, required this.timing, required this.child});

  final MotionToken timing;
  final Widget child;

  @override
  Widget build(BuildContext context) => _Loop(
    timing: timing,
    build: (at, child) => FadeTransition(
      opacity: at.drive(Tween(begin: 1, end: 0.45)),
      child: child,
    ),
    child: child,
  );
}

/// Monte et descend doucement.
class Floating extends StatelessWidget {
  const Floating({super.key, required this.timing, required this.child});

  final MotionToken timing;
  final Widget child;

  @override
  Widget build(BuildContext context) => _Loop(
    timing: timing,
    build: (at, child) => AnimatedBuilder(
      animation: at,
      builder: (_, child) =>
          Transform.translate(offset: Offset(0, -8 * at.value), child: child),
      child: child,
    ),
    child: child,
  );
}
