import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'money.dart';
import 'saved.dart';
import 'server.dart';

const _safe = FlutterSecureStorage();
const _key = 'session';
const _status = {
  'pending': 'Reçue',
  'processing': 'Paiement en cours',
  'paid': 'Payée',
  'shipped': 'Envoyée',
  'cancelled': 'Annulée',
};
const _months = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', //
  'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

/// Relit la clé du client dans le coffre du téléphone, avant d'afficher
/// l'application.
Future<void> restoreSession() async {
  onSignedOut = forget;
  try {
    session = await _safe.read(key: _key);
  } catch (_) {
    session = null;
  }
}

Future<void> _hold(String? next) async {
  session = next;
  try {
    await (next == null
        ? _safe.delete(key: _key)
        : _safe.write(key: _key, value: next));
  } catch (_) {
    // Sans coffre, le client reste connecté jusqu'à la fermeture.
  }
}

/// Oublie le client sur ce téléphone.
Future<void> forget() async {
  saved['account'] = null;
  saved['orders'] = null;
  await _hold(null);
}

/// Relit le compte et ses commandes.
Future<void> refreshAccount() async {
  final key = session;
  if (!online || key == null) return;
  final (:data, status: _, error: _) = await ask('GET', '/account');
  if (data == null || session != key) return;
  saved['account'] = data['account'];
  saved['orders'] = data['orders'];
}

bool _busy = false;
Future<void> _enter(
  BuildContext context,
  String path,
  Map<String, String> form,
  VoidCallback done,
) async {
  if (!online) return done();
  if (_busy) return;
  _busy = true;
  try {
    final (:data, :error, status: _) = await ask('POST', path, form);
    if (data == null) {
      await say(error);
      return;
    }
    saved['orders'] = null;
    await _hold(data['token'] as String);
    saved['account'] = data['account'];
    await refreshAccount();
    if (context.mounted) done();
  } finally {
    _busy = false;
  }
}

/// Connecte, puis [done]. Si le serveur refuse, l'écran reste et dit pourquoi.
Future<void> signIn(
  BuildContext context,
  VoidCallback done, {
  required String email,
  required String password,
}) =>
    _enter(context, '/session', {'email': email, 'password': password}, done);

/// Crée le compte et connecte, puis [done]. [again] : le mot de passe répété.
Future<void> signUp(
  BuildContext context,
  VoidCallback done, {
  required String email,
  required String password,
  String? again,
  String name = '',
}) async {
  if (online && again != null && again != password) {
    await say('Les deux mots de passe sont différents.');
    return;
  }
  await _enter(context, '/account', {
    'email': email,
    'password': password,
    'name': name.trim(),
  }, done);
}

/// Demande un lien pour choisir un nouveau mot de passe, puis [done].
Future<void> forgotPassword(
  BuildContext context,
  VoidCallback done, {
  required String email,
}) async {
  if (!online) return done();
  if (_busy) return;
  _busy = true;
  try {
    final (:data, :error, status: _) = await ask('POST', '/password/forgot', {
      'email': email,
    });
    if (data == null) {
      await say(error);
      return;
    }
    await say(
      'Regardez vos e-mails',
      text:
          'Si cette adresse a un compte, un lien pour choisir un nouveau '
          'mot de passe vient de partir.',
    );
    if (context.mounted) done();
  } finally {
    _busy = false;
  }
}

Future<void> signOut(BuildContext context, VoidCallback done) async {
  if (online && session != null) {
    await ask('DELETE', '/session');
    await forget();
  }
  if (context.mounted) done();
}

/// Efface le compte, après une question.
Future<void> removeAccount(BuildContext context, VoidCallback done) async {
  if (!online) return done();
  if (session == null) {
    await say('Connectez-vous pour supprimer votre compte.');
    return;
  }
  final sure = await say(
    'Supprimer votre compte ?',
    text: 'Cette action est définitive.',
    yes: 'Supprimer',
  );
  if (!sure) return;
  final (:data, :error, status: _) = await ask('DELETE', '/account');
  if (data == null) {
    await say(error);
    return;
  }
  await forget();
  if (context.mounted) done();
}

/// Envoie la photo que rend [choose] ; rien si le client renonce.
Future<void> keepPhoto(Future<String?> Function() choose) async {
  if (!online || _busy) return;
  _busy = true;
  try {
    final String? photo;
    try {
      photo = await choose();
    } catch (_) {
      await say('Cette photo ne s’ouvre pas. Choisissez-en une autre.');
      return;
    }
    if (photo == null) return;
    final (:data, :error, status: _) = await ask('PUT', '/account/photo', {
      'photo': photo,
    });
    if (data == null) {
      await say(error);
      return;
    }
    await refreshAccount();
  } finally {
    _busy = false;
  }
}

/// Enlève la photo du client, après une question.
Future<void> removePhoto() async {
  final sure = await say(
    'Retirer votre photo ?',
    text: 'Vous pourrez en choisir une autre.',
    yes: 'Retirer',
  );
  if (!sure) return;
  final (:data, :error, status: _) = await ask('DELETE', '/account/photo');
  if (data == null) {
    await say(error);
    return;
  }
  await refreshAccount();
}

/// Le client connecté ; ses méthodes changent un texte du dessin en le sien.
class Account {
  Map<String, Object?>? get _mine => switch (saved['account']) {
    final Map<String, Object?> mine when online => mine,
    _ => null,
  };
  bool get signedIn => _mine != null;

  /// L'adresse de sa photo de profil, s'il en a une.
  String? get photo => photoUrl(_mine?['photo'] as String?);
  String get _email => '${_mine?['email'] ?? ''}';
  String get _name => switch (_mine?['name']) {
    final String name when name.isNotEmpty => name,
    _ => _email,
  };

  /// Ses commandes, de la plus récente à la plus ancienne.
  List<Item> get orders => [
    if (saved['orders'] case final List<Object?> list when online)
      for (final order in list)
        if (order case {
          'number': final Object number,
          'status': final String status,
          'total_cents': final int cents,
          'currency': final String currency,
          'created_at': final String created,
        })
          Item(
            'commande-$number',
            'Commande nº $number',
            written(cents, currency),
            '${_status[status] ?? status}, passée le ${_day(created)}',
          ),
  ];

  static String _day(String created) {
    final day = DateTime.parse(created).toLocal();
    return '${day.day} ${_months[day.month - 1]}';
  }

  String _own(String drawn, String Function() mine, String nobody) => !online
      ? drawn
      : signedIn
      ? mine()
      : nobody;

  String name(String text) => _own(text, () => _name, 'Non connecté');
  String email(String text) => _own(text, () => _email, '');
  String initials(String text) => _own(
    text,
    () => _name
        .split(RegExp(r'[\s-]+'))
        .where((word) => word.isNotEmpty)
        .take(2)
        .map((word) => word.characters.first.toUpperCase())
        .join(),
    '?',
  );
  String count(String text) => _own(text, () {
    final n = orders.length;
    return '$n commande${n > 1 ? 's' : ''}';
  }, 'Connectez-vous pour les voir');

  /// Le bouton qui déconnecte mène à la connexion quand personne ne l'est.
  String exit(String text) => _own(text, () => text, 'Se connecter');
}

final account = Account();
