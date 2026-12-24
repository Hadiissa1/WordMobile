// Montants et quantités, tels qu'ils sont écrits dans un texte.

final _price = RegExp(
  r'[€$£]\s?\d(?:[\d.,]*\d)?|\d(?:[\d\s.,]*\d)?\s?(?:€|\$|£|(?:eur|usd|da|dh|mad|dzd|tnd|fcfa)\b)',
  caseSensitive: false,
);
final _number = RegExp(r'\d(?:[\d\s.,]*\d)?');
final _decimals = RegExp(r'([.,])(\d{1,2})$');
final quantityIn = RegExp(
  r'((?:quantit[ée]|quantity|qt[ée]|qty)\s*:?\s*)\d+|^([x×]\s?)\d+$',
  caseSensitive: false,
);

/// Vrai si le texte dit un prix.
bool isPriced(String text) => _price.hasMatch(text);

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

/// Un montant en centimes, comme « 12,50 € ».
String written(int cents, String currency) => withAmount(
  '0,00\u00a0€',
  cents / 100,
).replaceFirst('€', const {'EUR': '€', 'USD': r'$', 'GBP': '£'}[currency] ?? currency);
