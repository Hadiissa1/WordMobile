import 'cart_items.dart';
import 'money.dart';
import 'saved.dart';

class CartLine {
  const CartLine(
    this.id,
    this.title,
    this.price,
    this.quantity, [
    this.option,
  ]);

  final String id;
  final String title;

  /// Prix d'une unité, comme il est écrit.
  final String price;
  final int quantity;

  /// Couleur, taille… choisie.
  final String? option;

  CartLine times(int quantity) => CartLine(id, title, price, quantity, option);
}

double _sum(List<CartLine> lines) =>
    lines.fold(0, (n, l) => n + amountOf(l.price) * l.quantity);
String _name(String title) => title.trim().toLowerCase();

/// Le panier, le même dans tous les écrans, gardé sur le téléphone : les lignes
/// du design ([drawn]), leurs quantités du moment et les articles ajoutés.
class Cart {
  static const _key = 'cart';

  Map<String, Object?> get _changes => switch (saved[_key]) {
    final Map<String, Object?> map => map,
    _ => const {},
  };
  Map<String, Object?> get _quantities => switch (_changes['quantities']) {
    final Map<String, Object?> map => map,
    _ => const {},
  };

  /// Articles ajoutés depuis l'application.
  List<CartLine> get added => [
    if (_changes['added'] case final List<Object?> list)
      for (final l in list)
        if (l case {
          'title': final String title,
          'price': final String price,
          'quantity': final int quantity,
          'option': final String? option,
        })
          CartLine(_id(title, option), title, price, quantity, option),
  ];

  /// Toutes les lignes, avec leur quantité du moment.
  List<CartLine> get lines => [
    for (final l in drawn)
      l.times(switch (_quantities[l.id]) {
        final int n => n,
        _ => l.quantity,
      }),
    ...added,
  ];

  bool get empty => lines.every((l) => l.quantity == 0);
  CartLine? _line(String id) => lines.where((l) => l.id == id).firstOrNull;
  bool has(String id) => (_line(id)?.quantity ?? 0) > 0;

  void _keep(
    Map<String, Object?> quantities,
    List<CartLine> added, [
    double? paid,
  ]) {
    saved[_key] = {
      'quantities': quantities,
      'paid': paid,
      'added': [
        for (final l in added)
          if (l.quantity > 0)
            {
              'title': l.title,
              'price': l.price,
              'quantity': l.quantity,
              'option': l.option,
            },
      ],
    };
  }

  static String _id(String title, String? option) =>
      option == null ? '+$title' : '+$title/$option';

  /// Le panier après le paiement.
  void clear() =>
      _keep({for (final l in drawn) l.id: 0}, [], _sum(lines));

  /// Le même article dans une autre couleur ([option]) a sa propre ligne.
  void add(String title, String price, [String? option]) {
    final known = lines.where(
      (l) =>
          _name(l.title) == _name(title) &&
          (option == null ||
              l.option == null ||
              _name(l.option!) == _name(option)),
    );
    if (known.isNotEmpty) return change(known.first.id, 1);
    _keep(_quantities, [
      ...added,
      CartLine(_id(title, option), title, price, 1, option),
    ]);
  }

  /// [by] : un de plus, un de moins, ou 0 pour retirer la ligne.
  void change(String id, int by) {
    final now = _line(id)?.quantity ?? 0;
    final next = by == 0 || now + by < 0 ? 0 : now + by;
    if (drawn.any((l) => l.id == id)) {
      return _keep({..._quantities, id: next}, added);
    }
    _keep(_quantities, [
      for (final l in added) l.id == id ? l.times(next) : l,
    ]);
  }

  /// Un texte d'une ligne, avec sa quantité ou son prix du moment.
  String line(String id, String text) {
    final line = _line(id);
    if (line == null) return text;
    if (quantityIn.hasMatch(text)) {
      return text.replaceFirstMapped(
        quantityIn,
        (m) => '${m[1] ?? m[2]}${line.quantity}',
      );
    }
    return withAmount(text, amountOf(line.price) * line.quantity);
  }

  /// Un texte de la page qui suit le paiement : le montant payé.
  String paid(String text) {
    final sum = switch (_changes['paid']) {
      final num n => n,
      _ => _sum(lines),
    };
    return withAmount(text, amountOf(text) + sum - _sum(drawn));
  }

  /// Un texte qui dit le total ; les frais dessinés restent comptés, sauf pour
  /// un panier vide.
  String total(String text) {
    final sum = _sum(lines);
    return withAmount(text, sum == 0 ? 0 : amountOf(text) + sum - _sum(drawn));
  }

  /// Un texte qui dit les frais (livraison, service) : rien pour un panier vide.
  String fee(String text) => _sum(lines) == 0 ? withAmount(text, 0) : text;
}

final cart = Cart();
