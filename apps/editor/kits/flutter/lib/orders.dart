import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/widgets.dart';
import 'package:url_launcher/url_launcher.dart';

import 'cart.dart';
import 'cart_items.dart';
import 'money.dart';
import 'saved.dart';
import 'server.dart';

bool _sending = false;

/// Garde la clé d'une commande restée sans réponse : la renvoyer ne la double
/// pas.
({String key, String body})? _last;

/// Ce que l'écran fait une fois la commande payée.
bool Function()? _done;
Timer? _watch;

String _newKey() {
  final random = Random.secure();
  return [
    for (var i = 0; i < 16; i++)
      random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ].join();
}

/// Envoie la commande, la fait payer si le serveur prend les cartes, puis
/// [done]. Si elle ne part pas ou n'est pas payée, l'écran et le panier restent.
/// [later] : le client paie à la livraison. [details] : son nom, son adresse, ce
/// qu'il a répondu.
Future<void> sendOrder(
  BuildContext context,
  VoidCallback done, {
  bool later = false,
  Map<String, String> details = const {},
}) async {
  if (!online) return done();
  if (_sending) return;
  _sending = true;
  try {
    final bought = cart.lines.where((l) => l.quantity > 0).toList();
    final order = <String, Object?>{
      'lines': [
        for (final l in bought)
          {'title': l.title, 'quantity': l.quantity, 'option': ?l.option},
      ],
      'later': later,
      'details': [
        for (final MapEntry(:key, :value) in details.entries)
          {'label': key, 'text': value},
      ],
      'shown_cents': bought.fold<int>(
        (fees * 100).round(),
        (n, l) => n + (amountOf(l.price) * 100).round() * l.quantity,
      ),
      'back': 'close',
    };
    final body = jsonEncode(order);
    final last = _last?.body == body ? _last! : (key: _newKey(), body: body);
    _last = last;
    final (:data, :error, status: _) = await ask('POST', '/orders', {
      'key': last.key,
      ...order,
    });
    if (data == null) {
      await say('Commande non envoyée', text: error);
      return;
    }
    bool finish() {
      if (!context.mounted) return false;
      done();
      return true;
    }

    if (data['pay_url'] case final String page) {
      _done = finish;
      saved['paying'] = {'id': data['id'], 'number': data['number']};
      await launchUrl(Uri.parse(page), mode: LaunchMode.inAppBrowserView);
      _follow();
      return;
    }
    _last = null;
    saved['placed'] = '${data['number']}';
    finish();
    refresh();
  } catch (_) {
    await say(
      'Commande non envoyée',
      text: 'La page de paiement ne s’ouvre pas. Réessayez.',
    );
  } finally {
    _sending = false;
  }
}

/// Demande où en est le paiement pendant que sa page est ouverte.
void _follow() {
  _watch?.cancel();
  _watch = Timer.periodic(const Duration(seconds: 3), (timer) {
    // Après vingt minutes, le retour dans l'application suffira.
    if (timer.tick > 400 || saved['paying'] == null) return timer.cancel();
    checkPayment();
  });
}

bool _checking = false;

/// Un paiement laissé en route (page fermée, application arrêtée) : son
/// résultat, dès qu'on le connaît.
Future<void> checkPayment() async {
  final paying = saved['paying'];
  if (_checking || paying is! Map<String, Object?>) return;
  _checking = true;
  final answer = await ask('GET', '/orders/${paying['id']}');
  _checking = false;
  final status = answer.data?['status'];
  // Entre-temps, une autre commande a pu partir.
  if (status == null || status == 'unpaid' || saved['paying'] != paying) return;
  _watch?.cancel();
  final done = _done;
  _done = null;
  saved['paying'] = null;
  await _closePage();
  if (status == 'expired') return;
  _last = null;
  saved['placed'] = '${paying['number']}';
  if (done == null || !done()) {
    cart.clear();
    unawaited(
      say(
        'Merci !',
        text: 'Votre commande nº ${paying['number']} est enregistrée.',
      ),
    );
  }
  refresh();
}

/// Referme la page de paiement, là où le téléphone le permet.
Future<void> _closePage() async {
  try {
    if (await supportsCloseForLaunchMode(LaunchMode.inAppBrowserView)) {
      await closeInAppWebView();
    }
  } catch (_) {
    // Le client la ferme lui-même.
  }
}

/// « Commande nº 1042 » dessiné, au numéro de la commande qui vient de partir.
String placed(String text) => switch (saved['placed']) {
  final String number => text.replaceFirst(RegExp(r'\d+'), number),
  _ => text,
};
