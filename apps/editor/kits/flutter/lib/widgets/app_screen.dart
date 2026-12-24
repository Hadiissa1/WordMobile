import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// Ce qu'un écran montre : son contenu, ou un de ses états.
enum ScreenStatus { ready, loading, empty, error }

/// Le cadre d'un écran : à l'abri de l'encoche, clair ou sombre si le design
/// l'impose, sinon comme le téléphone.
class AppScreen extends StatelessWidget {
  const AppScreen({
    super.key,
    this.brightness,
    this.follows,
    required this.builder,
  });

  final Brightness? brightness;

  /// L'écran se redessine quand ceci change.
  final Listenable? follows;
  final Widget Function(BuildContext context, AppColors c) builder;

  @override
  Widget build(BuildContext context) {
    final brightness = this.brightness ?? Theme.of(context).brightness;
    return Theme(
      data: appTheme(brightness),
      child: Builder(
        builder: (context) {
          final c = AppColors.of(context);
          return AnnotatedRegion<SystemUiOverlayStyle>(
            value: brightness == Brightness.dark
                ? SystemUiOverlayStyle.light
                : SystemUiOverlayStyle.dark,
            child: Scaffold(
              backgroundColor: c.background,
              body: SafeArea(
                child: DefaultTextStyle(
                  style: AppText.body.copyWith(color: c.text),
                  child: SizedBox.expand(
                    child: ListenableBuilder(
                      listenable: follows ?? const AlwaysStoppedAnimation(0),
                      builder: (context, _) => builder(context, c),
                    ),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}
