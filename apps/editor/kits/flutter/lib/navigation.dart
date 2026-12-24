import 'package:material_ui/material_ui.dart';

/// Comment l'écran arrive.
enum Transition { push, modal, fade, none }

Route<void> _route(Widget screen, Transition transition) {
  if (transition == Transition.push) {
    return MaterialPageRoute<void>(builder: (_) => screen);
  }
  final still = transition == Transition.none;
  return PageRouteBuilder<void>(
    pageBuilder: (_, _, _) => screen,
    transitionDuration: Duration(milliseconds: still ? 0 : 300),
    reverseTransitionDuration: Duration(milliseconds: still ? 0 : 250),
    transitionsBuilder: (_, animation, _, child) => switch (transition) {
      Transition.modal => SlideTransition(
        position: animation
            .drive(CurveTween(curve: Curves.easeOutCubic))
            .drive(Tween(begin: const Offset(0, 1), end: Offset.zero)),
        child: child,
      ),
      Transition.fade => FadeTransition(opacity: animation, child: child),
      _ => child,
    },
  );
}

/// Ouvre un écran par-dessus celui-ci.
void open(
  BuildContext context,
  Widget screen, [
  Transition transition = Transition.push,
]) {
  Navigator.of(context).push(_route(screen, transition));
}

/// Un onglet change de section : il remplace la pile d'écrans.
void openTab(BuildContext context, Widget screen) {
  Navigator.of(
    context,
  ).pushAndRemoveUntil(_route(screen, Transition.none), (_) => false);
}

void goBack(BuildContext context) => Navigator.of(context).maybePop();
