// Les mêmes gestes que e2e/live.mjs, joués dans l'aperçu et en React Native.
// Copié par check-flutter.mjs dans l'application qui réunit les projets.
import 'package:ensemble/m_ecommerce/screens/catalog_screen.dart';
import 'package:ensemble/m_ecommerce/screens/product_screen.dart';
import 'package:ensemble/m_ecommerce/theme.dart' as shop;
import 'package:ensemble/m_messaging/screens/chat_screen.dart';
import 'package:ensemble/m_messaging/theme.dart' as chat;
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

Future<void> show(WidgetTester t, ThemeData theme, Widget screen) async {
  shop.AppText.download = false;
  chat.AppText.download = false;
  t.view.physicalSize = const Size(393, 852);
  t.view.devicePixelRatio = 1;
  // La police des tests est deux fois plus large qu'une vraie police.
  t.platformDispatcher.textScaleFactorTestValue = 0.5;
  addTearDown(t.view.reset);
  addTearDown(t.platformDispatcher.clearAllTestValues);
  await t.pumpWidget(MaterialApp(theme: theme, home: screen));
  await t.pumpAndSettle();
}

void main() {
  testWidgets('on cherche, on filtre, on met en favori', (t) async {
    await show(t, shop.appTheme(Brightness.light), const CatalogScreen());
    final field = find.byType(TextField);
    await t.enterText(field, 'LEGERES');
    await t.pumpAndSettle();
    expect(find.text('Veste légère'), findsOneWidget);
    expect(find.text('Lampe de bureau'), findsNothing);

    // Rien ici, mais l'accueil l'a : le résultat ouvre la fiche.
    await t.enterText(field, 'baskets');
    await t.pumpAndSettle();
    expect(find.textContaining('Aucun résultat ici'), findsOneWidget);
    await t.tap(find.text('Baskets blanches'));
    await t.pumpAndSettle();
    expect(find.byType(ProductScreen), findsOneWidget);
    await t.tap(find.byIcon(Icons.favorite_border));
    await t.pumpAndSettle();
    expect(find.byIcon(Icons.favorite), findsOneWidget);

    // Au retour, la recherche est restée.
    await t.tap(find.byIcon(Icons.chevron_left));
    await t.pumpAndSettle();
    expect(find.text('baskets'), findsOneWidget);
    await t.enterText(field, '');
    await t.tap(find.text('Sport'));
    await t.pumpAndSettle();
    expect(find.text('Tapis de sport'), findsOneWidget);
    expect(find.text('Lampe de bureau'), findsNothing);
  });

  testWidgets('un message part et le champ se vide', (t) async {
    await show(t, chat.appTheme(Brightness.light), const ChatScreen());
    await t.enterText(find.byType(TextField), 'Bonjour');
    await t.tap(find.byIcon(Icons.send_outlined));
    await t.pumpAndSettle();
    expect(find.text('Bonjour'), findsOneWidget);
    expect(t.widget<TextField>(find.byType(TextField)).controller!.text, '');
  });
}
