import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shopyline_demo/main.dart';

void main() {
  testWidgets('affiche les textes de l’accueil ShopyLine', (tester) async {
    await tester.binding.setSurfaceSize(const Size(393, 852));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(const ShopyLineApp());
    await tester.pumpAndSettle();

    for (final text in [
      'ShopyLine',
      'Bonjour Hadi',
      'Rechercher un produit',
      '-30 % ce week-end',
      'Voir les offres',
      'Nouveautés',
      'Sneakers Urban',
      '59,90 €',
      'Sac Weekend',
      '89,00 €',
    ]) {
      expect(find.text(text), findsOneWidget);
    }

    expect(
      find.widgetWithText(OutlinedButton, 'Voir les offres'),
      findsOneWidget,
    );
    expect(
      find.byWidgetPredicate(
        (widget) =>
            widget is SingleChildScrollView &&
            widget.scrollDirection == Axis.horizontal,
      ),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('affiche les quatre onglets dans l’ordre du modèle', (
    tester,
  ) async {
    await tester.pumpWidget(const ShopyLineApp());
    await tester.pumpAndSettle();

    final bar = tester.widget<NavigationBar>(find.byType(NavigationBar));
    expect(bar.selectedIndex, 0);
    expect(find.byType(NavigationDestination), findsNWidgets(4));

    const tabs = [
      ('Accueil', Icons.home_outlined),
      ('Catégories', Icons.grid_view),
      ('Panier', Icons.shopping_cart_outlined),
      ('Profil', Icons.person_outline),
    ];
    for (final (index, (label, icon)) in tabs.indexed) {
      final destination = bar.destinations[index] as NavigationDestination;
      expect(destination.label, label);
      expect(find.text(label), findsOneWidget);
      expect((destination.icon as Icon).icon, icon);
    }
  });
}
