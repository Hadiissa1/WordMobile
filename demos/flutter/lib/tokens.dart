import 'package:material_ui/material_ui.dart';

abstract final class AppColors {
  static const primary = Color(0xFFFF6B00);
  static const onPrimary = Color(0xFFFFFFFF);
  static const surface = Color(0xFFFFFFFF);
  static const background = Color(0xFFF5F5F7);
  static const text = Color(0xFF111827);
  static const muted = Color(0xFF6B7280);
  static const border = Color(0xFFE5E7EB);

  static const darkSurface = Color(0xFF1F2937);
  static const darkBackground = Color(0xFF111827);
  static const darkText = Color(0xFFF9FAFB);
}

abstract final class AppSpace {
  static const s0 = 0.0;
  static const s1 = 4.0;
  static const s2 = 8.0;
  static const s3 = 12.0;
  static const s4 = 16.0;
  static const s5 = 24.0;
  static const s6 = 32.0;
}

abstract final class AppRadius {
  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 20.0;
  static const full = 999.0;
}

abstract final class AppFont {
  static const family = 'Inter';
  static const variants = TextTheme(
    headlineSmall: TextStyle(
      fontSize: 24,
      fontWeight: FontWeight.w700,
      height: 32 / 24,
      letterSpacing: 0,
      leadingDistribution: TextLeadingDistribution.even,
    ),
    titleMedium: TextStyle(
      fontSize: 17,
      fontWeight: FontWeight.w600,
      letterSpacing: 0,
    ),
    bodyMedium: TextStyle(
      fontSize: 15,
      fontWeight: FontWeight.w400,
      height: 22 / 15,
      letterSpacing: 0,
      leadingDistribution: TextLeadingDistribution.even,
    ),
    labelSmall: TextStyle(
      fontSize: 12,
      fontWeight: FontWeight.w500,
      letterSpacing: 0,
    ),
  );
}

abstract final class AppMotion {
  static const fast = Duration(milliseconds: 150);
  static const fastCurve = Curves.easeOut;
  static const normal = Duration(milliseconds: 250);
  static const normalCurve = Curves.easeOut;
  static const slow = Duration(milliseconds: 400);
  static const slowCurve = Curves.easeInOut;
  static const bouncy = Duration(milliseconds: 350);
  static const bouncyCurve = Curves.easeOutBack;
}

ThemeData shopyLineTheme(Brightness brightness) {
  final isDark = brightness == Brightness.dark;
  final textColor = isDark ? AppColors.darkText : AppColors.text;
  final colorScheme =
      ColorScheme.fromSeed(
        seedColor: AppColors.primary,
        brightness: brightness,
      ).copyWith(
        primary: AppColors.primary,
        onPrimary: AppColors.onPrimary,
        surface: isDark ? AppColors.darkSurface : AppColors.surface,
        onSurface: textColor,
        onSurfaceVariant: AppColors.muted,
        outline: AppColors.border,
        outlineVariant: AppColors.border,
      );
  final theme = ThemeData(
    useMaterial3: true,
    colorScheme: colorScheme,
    scaffoldBackgroundColor: isDark
        ? AppColors.darkBackground
        : AppColors.background,
    fontFamily: AppFont.family,
  );
  final textTheme = theme.textTheme.merge(
    AppFont.variants.apply(bodyColor: textColor, displayColor: textColor),
  );

  return theme.copyWith(
    textTheme: textTheme,
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: colorScheme.surface,
      indicatorColor: colorScheme.primary,
      labelTextStyle: WidgetStatePropertyAll(textTheme.labelSmall),
      iconTheme: WidgetStateProperty.resolveWith((states) {
        return IconThemeData(
          color: states.contains(WidgetState.selected)
              ? colorScheme.onPrimary
              : colorScheme.onSurfaceVariant,
        );
      }),
    ),
  );
}
