// Les mêmes gestes que e2e/live.mjs, joués dans l'aperçu et en React Native.
// Copié par check-flutter.mjs dans l'application qui réunit les projets.
import 'package:ensemble/m_ecommerce/cart.dart';
import 'package:ensemble/m_ecommerce/saved.dart';
import 'package:ensemble/m_ecommerce/screens/cart_screen.dart';
import 'package:ensemble/m_ecommerce/screens/catalog_screen.dart';
import 'package:ensemble/m_ecommerce/screens/checkout_screen.dart';
import 'package:ensemble/m_ecommerce/screens/product_screen.dart';
import 'package:ensemble/m_ecommerce/theme.dart' as shop;
import 'package:ensemble/m_health/saved.dart' as care;
import 'package:ensemble/m_health/screens/appointments_screen.dart';
import 'package:ensemble/m_health/screens/doctor_screen.dart';
import 'package:ensemble/m_health/theme.dart' as health;
import 'package:ensemble/m_messaging/saved.dart' as talk;
import 'package:ensemble/m_messaging/screens/chat_screen.dart';
import 'package:ensemble/m_messaging/screens/contact_screen.dart';
import 'package:ensemble/m_messaging/screens/contacts_screen.dart';
import 'package:ensemble/m_messaging/theme.dart' as chat;
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<void> show(WidgetTester t, ThemeData theme, Widget screen) async {
  shop.AppText.download = false;
  chat.AppText.download = false;
  health.AppText.download = false;
  t.view.physicalSize = const Size(393, 852);
  t.view.devicePixelRatio = 1;
  // La police des tests est deux fois plus large qu'une vraie police.
  t.platformDispatcher.textScaleFactorTestValue = 0.5;
  addTearDown(t.view.reset);
  addTearDown(t.platformDispatcher.clearAllTestValues);
  // Une application neuve : les écrans ouverts avant sont oubliés.
  await t.pumpWidget(const SizedBox());
  await t.pumpWidget(MaterialApp(theme: theme, home: screen));
  await t.pumpAndSettle();
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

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
    expect(find.text('Baskets blanches'), findsOneWidget);
    expect(find.text('74,00\u00a0€'), findsOneWidget);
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

  testWidgets('le panier se remplit, se vide et reste', (t) async {
    await saved.restore();
    await show(t, shop.appTheme(Brightness.light), const ProductScreen());
    await t.tap(find.text('Ajouter au panier'));
    await t.pumpAndSettle();
    expect(find.byType(CartScreen), findsOneWidget);
    expect(find.text('Sable, quantité 2'), findsOneWidget);
    expect(find.text('79,80\u00a0€'), findsOneWidget);
    expect(find.text('119,60\u00a0€'), findsNWidgets(2));

    // La fiche ouverte pour un autre article ajoute celui-là.
    await show(
      t,
      shop.appTheme(Brightness.light),
      const ProductScreen(article: 'tapis-de-sport'),
    );
    await t.tap(find.text('Ajouter au panier'));
    await t.pumpAndSettle();
    expect(find.text('Tapis de sport'), findsOneWidget);
    expect(find.text('153,60\u00a0€'), findsNWidgets(2));
    expect(find.text('Sable, quantité 1'), findsOneWidget);
    cart.change('+Tapis de sport/Sable', 0);

    // Une autre couleur a sa propre ligne.
    cart.add('Sac en toile', '39,90 €', 'Noir');
    await t.pumpAndSettle();
    expect(find.text('Noir, quantité 1'), findsOneWidget);
    expect(find.text('Sable, quantité 2'), findsOneWidget);
    cart.change('+Sac en toile/Noir', 0);

    // Un article qui n'est pas dans le design.
    cart.add('Veste légère', '1 089,00 €');
    cart.add('veste légère', '1 089,00 €');
    await t.pumpAndSettle();
    expect(find.text('2 178,00 €'), findsOneWidget);
    expect(find.text('2\u00a0297,60\u00a0€'), findsNWidgets(2));

    // Fermée puis rouverte, l'application a gardé le panier.
    await saved.restore();
    await t.pumpAndSettle();
    expect(find.text('Quantité 2'), findsOneWidget);

    await t.tap(find.byIcon(Icons.delete_outline).last);
    await t.pumpAndSettle();
    expect(find.text('Veste légère'), findsNothing);
    // Payer vide le panier.
    cart.clear();
    await t.pumpAndSettle();
    expect(find.text('Votre panier est vide.'), findsOneWidget);
    expect(find.text('0,00\u00a0€'), findsNWidgets(2));
  });

  testWidgets('un message part et le champ se vide', (t) async {
    await show(t, chat.appTheme(Brightness.light), const ChatScreen());
    await t.enterText(find.byType(TextField), 'Bonjour');
    await t.tap(find.byIcon(Icons.send_outlined));
    await t.pumpAndSettle();
    expect(find.text('Bonjour'), findsOneWidget);
    expect(t.widget<TextField>(find.byType(TextField)).controller!.text, '');

    // Une autre discussion porte son nom, et garde ses propres messages.
    await show(
      t,
      chat.appTheme(Brightness.light),
      const ChatScreen(article: 'paul-girard'),
    );
    expect(find.text('Paul Girard'), findsOneWidget);
    expect(find.text('Zoé Lambert'), findsNothing);
    expect(find.text('Bonjour'), findsNothing);
  });

  testWidgets('la fiche est celle de la personne touchée', (t) async {
    await show(
      t,
      chat.appTheme(Brightness.light),
      const ContactScreen(article: 'paul-girard'),
    );
    expect(find.text('Paul Girard'), findsOneWidget);
    expect(find.text('PG'), findsOneWidget);
    expect(find.text('Vu à 10 h 30'), findsOneWidget);
    expect(find.text('Zoé Lambert'), findsNothing);
    await t.tap(find.text('Écrire'));
    await t.pumpAndSettle();
    expect(find.byType(ChatScreen), findsOneWidget);
    expect(find.text('Paul Girard'), findsOneWidget);
  });

  testWidgets('toucher un moyen de paiement le choisit', (t) async {
    await show(t, shop.appTheme(Brightness.light), const CheckoutScreen());
    expect(find.byKey(const Key('choisi')), findsOneWidget);
    await t.tap(find.text('Paiement à la livraison'));
    await t.pumpAndSettle();
    expect(find.text('Choisi'), findsOneWidget);
    expect(find.byKey(const Key('choisi')), findsNothing);
  });

  testWidgets('un formulaire ajoute sa ligne à la liste', (t) async {
    await talk.saved.restore();
    await show(t, chat.appTheme(Brightness.light), const ContactsScreen());
    await t.tap(find.byIcon(Icons.add));
    await t.pumpAndSettle();
    await t.enterText(find.byType(TextField).first, 'Camille Durand');
    await t.enterText(find.byType(TextField).last, '06 12 34 56 78');
    await t.tap(find.text('Enregistrer le contact'));
    await t.pumpAndSettle();
    expect(find.text('Camille Durand'), findsOneWidget);
    expect(find.text('06 12 34 56 78'), findsOneWidget);

    // Touchée, elle ouvre sa propre fiche, puis sa propre discussion.
    await t.tap(find.text('Camille Durand'));
    await t.pumpAndSettle();
    expect(find.text('CD'), findsOneWidget);
    expect(find.text('06 12 34 56 78'), findsOneWidget);
    expect(find.text('Zoé Lambert'), findsNothing);
    await t.tap(find.byKey(const Key('ecrire')));
    await t.pumpAndSettle();
    expect(find.text('Camille Durand'), findsOneWidget);
    for (var i = 0; i < 2; i++) {
      await t.tap(find.bySemanticsLabel('Retour').hitTestable());
      await t.pumpAndSettle();
    }

    // La recherche la trouve comme les autres.
    await t.enterText(find.byType(TextField), 'camille');
    await t.pumpAndSettle();
    expect(find.text('Camille Durand'), findsOneWidget);
    expect(find.text('Paul Girard'), findsNothing);
    expect(find.textContaining('Aucun résultat'), findsNothing);
    await t.enterText(find.byType(TextField), 'paul');
    await t.pumpAndSettle();
    expect(find.text('Camille Durand'), findsNothing);
    await t.enterText(find.byType(TextField), '');
    await t.pumpAndSettle();

    // Fermée puis rouverte, l'application l'a gardée ; elle se retire.
    await talk.saved.restore();
    await t.pumpAndSettle();
    expect(find.text('Camille Durand'), findsOneWidget);
    await t.tap(find.byIcon(Icons.delete_outline));
    await t.pumpAndSettle();
    expect(find.text('Camille Durand'), findsNothing);
  });

  testWidgets("l'heure et le soignant choisis suivent", (t) async {
    await care.saved.restore();
    await show(
      t,
      health.appTheme(Brightness.light),
      const DoctorScreen(article: 'dr-paul-girard'),
    );
    await t.tap(find.text('11 h 40'));
    await t.pumpAndSettle();
    await t.tap(find.text('Prendre rendez-vous'));
    await t.pumpAndSettle();
    expect(find.text('Dr Paul Girard'), findsOneWidget);
    expect(find.text('Jeudi 12 juin à 11 h 40'), findsOneWidget);
    await t.enterText(find.byType(TextField), 'Mal de dents');
    await t.tap(find.text('Confirmer'));
    await t.pumpAndSettle();
    await t.tap(find.text('Voir mes rendez-vous'));
    await t.pumpAndSettle();
    expect(find.byType(AppointmentsScreen), findsOneWidget);
    expect(find.text('Jeudi 12 juin à 11 h 40'), findsOneWidget);
    expect(find.text('Mal de dents'), findsOneWidget);
    expect(find.text('Dr Inès Moreau'), findsNothing);
  });
}
