import 'cart_items.dart';
import 'saved.dart';

class CartLine {
  const CartLine(this.id, this.title, this.price, this.quantity);

  final String id;
  final String title;

  /// Prix d'une unité, comme il est écrit.
  final String price;
  final int quantity;

  CartLine times(int quantity) => CartLine(id, title, price, quantity);
}

final _price = RegExp(
  r'[€$£]\s?\d(?:[\d.,]*\d)?|\d(?:[\d\s.,]*\d)?\s?(?:€|\$|£|(?:eur|usd|da|dh|mad|dzd|tnd|fcfa)\b)',
  caseSensitive: false,
);
final _number = RegExp(r'\d(?:[\d\s.,]*\d)?');
final _decimals = RegExp(r'([.,])(\d{1,2})$');
final _quantity = RegExp(
  r'((?:quantit[ée]|quantity|qt[ée]|qty)\s*:?\s*)\d+|^([x×]\s?)\d+$',
  caseSensitive: false,
);

/// « Payer 1 299,90 € » → 1299.9
double amountOf(String text) {
  final price = _price.firstMatch(text)?[0] ?? '0';
  final number = _number.firstMatch(price)![0]!.replaceAll(RegExp(r'\s'), '');
  final decimals = _decimals.firstMatch(number);
  final whole = number.substring(0, decimals?.start).replaceAll(RegExp('[.,]'), '');
  return double.parse('$whole.${decimals?[2] ?? 0}');
}

/// Le même texte avec un autre montant, écrit de la même façon.
String withAmount(String text, double amount) =>
    text.replaceFirstMapped(_price, (price) {
      return price[0]!.replaceFirstMapped(_number, (match) {
        final number = match[0]!;
        final decimals = _decimals.firstMatch(number);
        final mark = decimals?[1] ?? ',';
        final round = (amount * 100).round() % 100 == 0;
        final parts = amount
            .toStringAsFixed(decimals != null || !round ? 2 : 0)
            .split('.');
        final between =
            RegExp(r'\d([\s.,])\d{3}(?!\d)').firstMatch(number)?[1] ??
            (mark == ',' ? '\u00a0' : ',');
        final whole = parts[0].replaceAllMapped(
          RegExp(r'\B(?=(\d{3})+$)'),
          (_) => between,
        );
        return parts.length > 1 ? '$whole$mark${parts[1]}' : whole;
      });
    });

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
        })
          CartLine('+$title', title, price, quantity),
  ];
  List<CartLine> get _lines => [
    for (final l in drawn)
      l.times(switch (_quantities[l.id]) {
        final int n => n,
        _ => l.quantity,
      }),
    ...added,
  ];

  bool get empty => _lines.every((l) => l.quantity == 0);
  CartLine? _line(String id) => _lines.where((l) => l.id == id).firstOrNull;
  bool has(String id) => (_line(id)?.quantity ?? 0) > 0;

  void _keep(Map<String, Object?> quantities, List<CartLine> added) {
    saved[_key] = {
      'quantities': quantities,
      'added': [
        for (final l in added)
          if (l.quantity > 0)
            {'title': l.title, 'price': l.price, 'quantity': l.quantity},
      ],
    };
  }

  void add(String title, String price) {
    final known = _lines.where((l) => _name(l.title) == _name(title));
    if (known.isNotEmpty) return change(known.first.id, 1);
    _keep(_quantities, [...added, CartLine('+$title', title, price, 1)]);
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
    if (_quantity.hasMatch(text)) {
      return text.replaceFirstMapped(
        _quantity,
        (m) => '${m[1] ?? m[2]}${line.quantity}',
      );
    }
    return withAmount(text, amountOf(line.price) * line.quantity);
  }

  /// Un texte qui dit le total ; les frais dessinés restent comptés.
  String total(String text) =>
      withAmount(text, amountOf(text) + _sum(_lines) - _sum(drawn));
}

final cart = Cart();
