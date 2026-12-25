// Un client dans l'application Flutter générée, avec le vrai serveur généré, sa
// base et un faux Stripe : articles de la base, inscription, paiement, commandes.
//   cp serveur_test.dart <projet>/test && node scripts/shop-server.mjs <projet> \
//     flutter test test/serveur_test.dart --dart-define=API_URL=http://127.0.0.1:4390
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker_platform_interface/image_picker_platform_interface.dart';
import 'package:ma_boutique/account.dart';
import 'package:ma_boutique/cart.dart';
import 'package:ma_boutique/catalog.dart';
import 'package:ma_boutique/main.dart' as app;
import 'package:ma_boutique/navigation.dart';
import 'package:ma_boutique/screens/account_screen.dart';
import 'package:ma_boutique/screens/catalog_screen.dart';
import 'package:ma_boutique/screens/checkout_screen.dart';
import 'package:ma_boutique/screens/forgot_screen.dart';
import 'package:ma_boutique/screens/login_screen.dart';
import 'package:ma_boutique/screens/orders_screen.dart';
import 'package:ma_boutique/screens/settings_screen.dart';
import 'package:ma_boutique/screens/signup_screen.dart';
import 'package:ma_boutique/server.dart';
import 'package:ma_boutique/theme.dart';
import 'package:ma_boutique/widgets/app_picture.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// La galerie du téléphone, où le client choisit toujours la même photo.
class Gallery extends ImagePickerPlatform {
  static final photo = base64Decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  );

  @override
  Future<XFile?> getImageFromSource({
    required ImageSource source,
    ImagePickerOptions options = const ImagePickerOptions(),
  }) async => XFile.fromData(photo);
}

void main() {
  testWidgets('la boutique marche avec son serveur', (t) async {
    HttpOverrides.global = null;
    ImagePickerPlatform.instance = Gallery();
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
    AppText.download = false;
    t.view.physicalSize = const Size(393, 1600);
    t.view.devicePixelRatio = 1;
    t.platformDispatcher.textScaleFactorTestValue = 0.5;
    addTearDown(t.view.reset);
    addTearDown(t.platformDispatcher.clearAllTestValues);
    // La page de paiement s'ouvre hors de l'application : on y paie, ou non.
    final pages = <String>[];
    t.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('plugins.flutter.io/url_launcher'),
      (call) async {
        if (call.method == 'launch') {
          pages.add((call.arguments as Map)['url'] as String);
        }
        return true;
      },
    );

    /// Attend [what], le temps que le serveur réponde.
    Future<void> see(Finder what) async {
      for (var i = 0; i < 100 && what.evaluate().isEmpty; i++) {
        await t.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 50)),
        );
        await t.pump(const Duration(milliseconds: 100));
      }
      expect(what, findsWidgets);
      await t.pump(const Duration(milliseconds: 500));
    }

    Future<void> go(Widget screen) async {
      openTab(navigatorKey.currentContext!, screen);
      await t.pump();
      await t.pump(const Duration(seconds: 1));
    }

    Future<void> press(Finder what) async {
      await t.ensureVisible(what.last);
      await t.tap(what.last);
      await t.pump(const Duration(milliseconds: 500));
      await t.pump(const Duration(milliseconds: 500));
    }

    Future<void> type(String label, String text) async {
      final column = find.ancestor(
        of: find.text(label),
        matching: find.byType(Column),
      );
      await t.enterText(
        find
            .descendant(of: column.first, matching: find.byType(TextField))
            .first,
        text,
      );
    }

    await t.runAsync(app.main);
    await t.pump();

    // Un vrai client commence avec un panier vide.
    expect(cart.empty, isTrue);

    // Les articles : un nom, un prix, un retrait, un ajout.
    await go(const CatalogScreen());
    await see(find.text('Bougie'));
    expect(find.text('Veste en jean'), findsOneWidget);
    expect(find.textContaining('Veste légère'), findsNothing);
    expect(
      find.byWidgetPredicate((w) => w is AppPicture && w.alt == 'Photo : Veste en jean'),
      findsOneWidget,
    );
    expect(find.text('Lampe de bureau'), findsNothing);
    expect(catalog.src('coussin-en-lin'), startsWith('$serverUrl/photos/'));
    expect(find.textContaining('42,00'), findsOneWidget);
    await t.enterText(find.byType(TextField), 'bougie');
    await t.pump();
    expect(find.text('Coussin en lin'), findsNothing);
    expect(find.textContaining('Aucun résultat'), findsNothing);
    await press(find.text('Bougie'));
    expect(find.textContaining(RegExp(r'^12\s€')), findsWidgets);
    await press(find.textContaining('Ajouter au panier'));
    expect(cart.added.single.title, 'Bougie');

    // Personne n'est connecté : ni nom, ni commande d'exemple.
    await go(const OrdersScreen());
    await see(find.text('Connectez-vous pour voir vos commandes.'));
    expect(find.textContaining('1041'), findsNothing);
    await go(const AccountScreen());
    await see(find.text('Non connecté'));

    final email = 'flutter-${DateTime.now().millisecondsSinceEpoch}@exemple.com';
    await go(const SignupScreen());
    await type('Nom complet', 'Lina Haddad');
    await type('E-mail', email);
    await type('Mot de passe', 'court');
    await press(find.text('Créer mon compte'));
    await see(find.text('OK'));
    expect(find.textContaining('8 caractères'), findsWidgets);
    await press(find.text('OK'));
    await type('Mot de passe', 'un bon mot de passe');
    await press(find.text('Créer mon compte'));
    await see(find.byKey(const Key('tabbar')));
    await go(const AccountScreen());
    await see(find.text('Lina Haddad'));
    expect(find.text(email), findsOneWidget);
    expect(find.text('0 commande'), findsOneWidget);

    // Il choisit sa photo, puis l'enlève.
    await press(find.bySemanticsLabel('Choisir votre photo'));
    await see(find.bySemanticsLabel('Retirer votre photo'));
    final shown = await t.runAsync(() async {
      final client = HttpClient();
      final request = await client.getUrl(Uri.parse(account.photo!));
      final answer = await request.close();
      final bytes = await answer.expand((part) => part).toList();
      client.close();
      return decodeImageFromList(Uint8List.fromList(bytes));
    });
    expect((shown!.width, shown.height), (400, 400));
    await press(find.bySemanticsLabel('Retirer votre photo'));
    await press(find.text('Retirer'));
    await see(find.bySemanticsLabel('Choisir votre photo'));

    // Il ouvre la page de paiement deux fois : une seule commande, une seule page.
    await go(const CheckoutScreen());
    await type('Nom complet', 'Lina Haddad');
    await type('Adresse', '12 rue des Lilas, Lyon');
    await press(find.textContaining('Payer'));
    await see(find.textContaining('Payer'));
    for (var i = 0; i < 100 && pages.isEmpty; i++) {
      await see(find.textContaining('Payer'));
      await t.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
    }
    expect(cart.empty, isFalse);
    await press(find.textContaining('Payer'));
    for (var i = 0; i < 100 && pages.length < 2; i++) {
      await t.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      await t.pump();
    }
    expect(pages.toSet(), hasLength(1));
    // Il paie : l'application le voit seule.
    await t.runAsync(() async {
      final client = HttpClient();
      final request = await client.getUrl(Uri.parse('${pages.first}?do=pay'));
      final answer = await request.close();
      await answer.drain<void>();
      client.close();
    });
    await t.pump(const Duration(seconds: 3));
    await see(find.textContaining('Merci'));
    expect(cart.empty, isTrue);
    expect(find.textContaining('1042'), findsNothing);

    await go(const OrdersScreen());
    await see(find.textContaining('Payée, passée le'));
    expect(find.textContaining(RegExp(r'12,00\s€')), findsOneWidget);
    await press(find.textContaining('Commande nº'));
    expect(find.textContaining(RegExp(r'12,00\s€')), findsWidgets);

    // À la livraison : pas de page de paiement.
    cart.add('Coussin en lin', '24,90 €');
    await go(const CheckoutScreen());
    await type('Nom complet', 'Lina Haddad');
    await type('Adresse', '12 rue des Lilas, Lyon');
    await press(find.text('Paiement à la livraison'));
    await press(find.textContaining('Payer'));
    await see(find.textContaining('Merci'));
    expect(pages, hasLength(2));

    await go(const AccountScreen());
    await see(find.text('2 commandes'));
    await press(find.text('Se déconnecter'));
    await see(find.byType(LoginScreen));
    await type('E-mail', email);
    await type('Mot de passe', 'pas le bon mot');
    await press(find.text('Se connecter'));
    await see(find.textContaining('incorrect'));
    await press(find.text('OK'));
    await press(find.textContaining('Mot de passe oublié'));
    await see(find.byType(ForgotScreen));
    await type('E-mail', email);
    await press(find.text('Recevoir le lien'));
    await see(find.text('Regardez vos e-mails'));
    await press(find.text('OK'));
    await see(find.text('Se connecter'));
    await type('Mot de passe', 'un bon mot de passe');
    await press(find.text('Se connecter'));
    await see(find.byKey(const Key('tabbar')));

    await go(const SettingsScreen());
    await press(find.text('Supprimer mon compte'));
    await see(find.textContaining('définitive'));
    await press(find.text('Supprimer'));
    await see(find.byType(LoginScreen));
    await go(const AccountScreen());
    await see(find.text('Non connecté'));
    expect(t.takeException(), isNull);
  });
}
