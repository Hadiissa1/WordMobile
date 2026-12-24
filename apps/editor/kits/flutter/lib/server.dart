import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

/// Adresse du serveur (dossier server/), donnée au lancement :
/// `flutter run --dart-define=API_URL=https://votre-serveur`. Sans elle,
/// l'application marche seule, avec ce qui est dessiné.
final serverUrl = const String.fromEnvironment(
  'API_URL',
).replaceFirst(RegExp(r'/+$'), '');
bool get online => serverUrl.isNotEmpty;

/// L'adresse complète d'une photo : celles du serveur commencent par « / ».
String? photoUrl(String? path) =>
    path != null && path.startsWith('/') ? '$serverUrl$path' : path;

/// Un article de la base ou une commande du client, prêt à s'afficher.
class Item {
  const Item(this.id, this.title, this.price, this.detail, [this.src]);

  final String id;
  final String title;
  final String price;
  final String detail;
  final String? src;
}

/// La clé du client connecté ; `null` si personne ne l'est.
String? session;

/// Appelé quand le serveur ne connaît plus cette clé.
void Function()? onSignedOut;

/// Ce qu'il faut relire à l'ouverture, et au retour dans l'application.
final refreshers = <Future<void> Function()>[];
void refresh() {
  if (!online) return;
  for (final read in refreshers) {
    read();
  }
}

/// `status` vaut 0 si le serveur n'a pas répondu.
typedef Answer = ({int status, Map<String, Object?>? data, String error});

Future<Answer> ask(String method, String path, [Object? body]) async {
  final key = session;
  final request = http.Request(method, Uri.parse('$serverUrl$path'));
  if (key != null) request.headers['Authorization'] = 'Bearer $key';
  if (body != null) {
    request.headers['Content-Type'] = 'application/json';
    request.body = jsonEncode(body);
  }
  final client = http.Client();
  try {
    final answer = await client
        .send(request)
        .then(http.Response.fromStream)
        .timeout(const Duration(seconds: 30));
    final status = answer.statusCode;
    // Entre-temps, le client a pu se déconnecter.
    if (status == 401 && key != null && key == session) onSignedOut?.call();
    final data = answer.bodyBytes.isEmpty
        ? <String, Object?>{}
        : jsonDecode(utf8.decode(answer.bodyBytes)) as Map<String, Object?>;
    if (status >= 200 && status < 300) {
      return (status: status, data: data, error: '');
    }
    return (
      status: status,
      data: null,
      error: switch (data['error']) {
        final String said => said,
        _ => 'Le serveur a refusé la demande.',
      },
    );
  } catch (_) {
    return (
      status: 0,
      data: null,
      error: 'Vérifiez la connexion, puis réessayez.',
    );
  } finally {
    client.close();
  }
}

/// Donné à `MaterialApp`, pour parler au client depuis n'importe où.
final navigatorKey = GlobalKey<NavigatorState>();

/// Un message, avec un bouton pour le fermer ; `yes` : une question. Répond vrai
/// si le client accepte.
Future<bool> say(String title, {String text = '', String? yes}) async {
  final context = navigatorKey.currentContext;
  if (context == null) return false;
  final answer = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: text.isEmpty ? null : Text(text),
      actions: [
        if (yes != null)
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Annuler'),
          ),
        TextButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: Text(yes ?? 'OK'),
        ),
      ],
    ),
  );
  return answer ?? false;
}
