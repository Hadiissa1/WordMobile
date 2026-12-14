// Compare la démo au fichier du design lui-même (pas à une copie) :
// tokens, éléments (même id), textes, onglets et descriptions d'images.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shopyline_demo/main.dart';
import 'package:shopyline_demo/tokens.dart';

// flutter test s'exécute depuis demos/flutter.
final Map<String, dynamic> design = jsonDecode(
  File('../../examples/shopyline.wordmobile.json').readAsStringSync(),
) as Map<String, dynamic>;

Map<String, dynamic> get tokens => design['tokens'] as Map<String, dynamic>;

Map<String, dynamic> screen(String id) =>
    (design['screens'] as List).cast<Map<String, dynamic>>().firstWhere(
          (s) => s['id'] == id,
        )['root']
        as Map<String, dynamic>;

void walk(
  Map<String, dynamic> node,
  void Function(Map<String, dynamic>) visit,
) {
  visit(node);
  for (final child in (node['children'] as List? ?? const [])) {
    walk(child as Map<String, dynamic>, visit);
  }
}

Color hex(String value) =>
    Color(int.parse('FF${value.substring(1)}', radix: 16));

Future<void> pumpHome(WidgetTester tester) async {
  await tester.binding.setSurfaceSize(const Size(393, 852));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  await tester.pumpWidget(const ShopyLineApp());
  await tester.pumpAndSettle();
}

void main() {
  group('tokens identiques au design', () {
    test('couleurs claires et sombres', () {
      final color = tokens['color'] as Map<String, dynamic>;
      expect(AppColors.primary, hex(color['primary']));
      expect(AppColors.onPrimary, hex(color['onPrimary']));
      expect(AppColors.surface, hex(color['surface']));
      expect(AppColors.background, hex(color['background']));
      expect(AppColors.text, hex(color['text']));
      expect(AppColors.muted, hex(color['muted']));
      expect(AppColors.border, hex(color['border']));
      final dark =
          (tokens['dark'] as Map<String, dynamic>)['color']
              as Map<String, dynamic>;
      expect(dark.keys.toSet(), {'surface', 'background', 'text'});
      expect(AppColors.darkSurface, hex(dark['surface']));
      expect(AppColors.darkBackground, hex(dark['background']));
      expect(AppColors.darkText, hex(dark['text']));
    });

    test('espacements et rayons', () {
      expect([
        AppSpace.s0,
        AppSpace.s1,
        AppSpace.s2,
        AppSpace.s3,
        AppSpace.s4,
        AppSpace.s5,
        AppSpace.s6,
      ], (tokens['space'] as List).map((v) => (v as num).toDouble()).toList());
      final radius = tokens['radius'] as Map<String, dynamic>;
      expect(AppRadius.sm, radius['sm']);
      expect(AppRadius.md, radius['md']);
      expect(AppRadius.lg, radius['lg']);
      expect(AppRadius.full, radius['full']);
    });

    test('typographie (height = lineHeight / taille)', () {
      final font = tokens['font'] as Map<String, dynamic>;
      expect(AppFont.family, font['family']);
      final variants = font['variants'] as Map<String, dynamic>;
      final styles = {
        'title': AppFont.variants.headlineSmall!,
        'subtitle': AppFont.variants.titleMedium!,
        'body': AppFont.variants.bodyMedium!,
        'caption': AppFont.variants.labelSmall!,
      };
      expect(styles.keys.toSet(), variants.keys.toSet());
      for (final MapEntry(:key, :value) in styles.entries) {
        final v = variants[key] as Map<String, dynamic>;
        expect(value.fontSize, v['size'], reason: key);
        expect(
          value.fontWeight,
          FontWeight.values.firstWhere((w) => w.value == v['weight']),
          reason: key,
        );
        final lineHeight = v['lineHeight'] as num?;
        expect(
          value.height,
          lineHeight == null ? null : lineHeight / (v['size'] as num),
          reason: key,
        );
      }
    });

    test('animations : durées et courbes', () {
      final motion = tokens['motion'] as Map<String, dynamic>;
      // Courbes du profil Flutter ; spring : courbe avec rebond.
      const curves = {
        'linear': Curves.linear,
        'ease-in': Curves.easeIn,
        'ease-out': Curves.easeOut,
        'ease-in-out': Curves.easeInOut,
        'spring': Curves.easeOutBack,
      };
      final actual = {
        'fast': (AppMotion.fast, AppMotion.fastCurve),
        'normal': (AppMotion.normal, AppMotion.normalCurve),
        'slow': (AppMotion.slow, AppMotion.slowCurve),
        'bouncy': (AppMotion.bouncy, AppMotion.bouncyCurve),
      };
      expect(actual.keys.toSet(), motion.keys.toSet());
      for (final MapEntry(:key, value: (duration, curve)) in actual.entries) {
        final m = motion[key] as Map<String, dynamic>;
        expect(
          duration,
          Duration(milliseconds: m['duration'] as int),
          reason: key,
        );
        expect(curve, curves[m['easing']], reason: key);
      }
    });
  });

  group('écran Accueil comparé au design', () {
    final home = screen('home');

    testWidgets('chaque élément du design est à l\'écran (même id)', (
      tester,
    ) async {
      await pumpHome(tester);
      final ids = <String>[];
      walk(home, (n) => ids.add(n['id'] as String));
      expect(ids.length, greaterThan(10));
      for (final id in ids) {
        expect(find.byKey(ValueKey(id)), findsOneWidget, reason: id);
      }
    });

    testWidgets('tous les textes du design sont affichés', (tester) async {
      await pumpHome(tester);
      walk(home, (n) {
        final texts = switch (n['type']) {
          'text' => [n['content'] as String],
          'button' => [n['label'] as String],
          'header' => [n['title'] as String],
          'input' => [n['placeholder'] as String],
          'tabbar' =>
            (n['tabs'] as List)
                .map((t) => (t as Map)['label'] as String)
                .toList(),
          _ => const <String>[],
        };
        for (final text in texts) {
          expect(find.text(text), findsOneWidget, reason: text);
        }
      });
    });

    testWidgets('mêmes onglets et même onglet actif', (tester) async {
      await pumpHome(tester);
      late Map<String, dynamic> tabbar;
      walk(home, (n) {
        if (n['type'] == 'tabbar') tabbar = n;
      });
      final bar = tester.widget<NavigationBar>(
        find.byKey(const ValueKey('tabs')),
      );
      expect(bar.destinations.length, (tabbar['tabs'] as List).length);
      expect(bar.selectedIndex, tabbar['active']);
    });

    testWidgets('les images portent la description du design', (tester) async {
      await pumpHome(tester);
      final handle = tester.ensureSemantics();
      walk(home, (n) {
        if (n['type'] == 'image') {
          expect(
            tester.getSemantics(find.byKey(ValueKey(n['id'] as String))),
            isSemantics(label: n['alt'] as String, isImage: true),
            reason: n['id'] as String,
          );
        }
      });
      handle.dispose();
    });
  });
}
