import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Ce que l'application garde sur le téléphone : favoris, messages, panier.
class Saved extends ChangeNotifier {
  static const _key = 'saved';
  Map<String, Object?> _values = {};

  /// Relit ce qui était gardé, avant d'afficher l'application.
  Future<void> restore() async {
    try {
      final store = await SharedPreferences.getInstance();
      _values = jsonDecode(store.getString(_key) ?? '{}') as Map<String, Object?>;
    } catch (_) {
      // Rien de lisible : on repart de l'application telle que dessinée.
      _values = {};
    }
    notifyListeners();
  }

  Object? operator [](String name) => _values[name];

  void operator []=(String name, Object? value) {
    _values[name] = value;
    notifyListeners();
    _write();
  }

  bool isOn(String name) => _values[name] == true;

  List<String> texts(String name) => switch (_values[name]) {
    final List<Object?> list => list.whereType<String>().toList(),
    _ => const [],
  };

  Future<void> _write() async {
    try {
      final store = await SharedPreferences.getInstance();
      await store.setString(_key, jsonEncode(_values));
    } catch (_) {
      // Sans mémoire (essais), les valeurs restent jusqu'à la fermeture.
    }
  }
}

final saved = Saved();
