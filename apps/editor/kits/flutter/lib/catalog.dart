import 'article.dart';
import 'articles.dart';
import 'money.dart';
import 'saved.dart';
import 'server.dart';

/// Un article, tel que le serveur le donne (`GET /articles`).
class Listed {
  Listed(Map<String, Object?> json)
    : id = '${json['id']}',
      title = '${json['title']}',
      detail = json['detail'] as String?,
      cents = json['price_cents'] as int?,
      image = photoUrl(json['image_url'] as String?),
      _price = json['price'] as String?,
      _currency = json['currency'] as String?;

  final String id;
  final String title;
  final String? detail;
  final int? cents;
  final String? image;
  final String? _price;
  final String? _currency;

  /// Le prix écrit dans la base, avec le montant que le serveur fera payer.
  String get price {
    final (cents, price) = (this.cents, _price);
    if (cents == null) return '';
    return price != null && isPriced(price)
        ? withAmount(price, cents / 100)
        : written(cents, _currency ?? 'EUR');
  }
}

/// Relit les articles. Sans connexion, les derniers lus restent ; un serveur
/// gratuit endormi met une minute à se réveiller, alors on redemande.
Future<void> refreshCatalog() async {
  for (var attempt = 1; attempt <= 5; attempt++) {
    final (:data, status: _, error: _) = await ask('GET', '/articles');
    if (data?['articles'] case final List<Object?> rows) {
      saved['catalog'] = rows;
      return;
    }
    if (attempt < 5) await Future<void>.delayed(const Duration(seconds: 5));
  }
}

/// Les articles de la base, les mêmes dans tous les écrans ; sans elle, ceux du
/// dessin.
class Catalog {
  Object? _read;
  List<Listed> _all = const [];
  Map<String, Listed> _byId = const {};

  List<Listed> get _rows {
    final list = online ? saved['catalog'] : null;
    if (!identical(list, _read)) {
      _read = list;
      _all = [
        if (list is List<Object?>)
          for (final json in list)
            if (json is Map<String, Object?>) Listed(json),
      ];
      _byId = {for (final row in _all) row.id: row};
    }
    return _all;
  }

  Listed? _row(String id) {
    _rows;
    return _byId[articles[id]?.row ?? id];
  }

  /// Faux pour un article retiré de la base. Une base vide ne retire rien, et
  /// les commandes d'exemple laissent la place aux vraies.
  bool has(String id) {
    final drawn = articles[id];
    if (drawn != null && drawn.order) return !online;
    return _rows.isEmpty ||
        (drawn != null && drawn.row == null) ||
        _row(id) != null;
  }

  /// L'article du moment ; sans la base, celui du dessin.
  Article? article(String id, [List<Item> orders = const []]) {
    final row = _row(id);
    final drawn = articles[id];
    if (row == null) {
      for (final o in orders) {
        if (o.id == id) return Article(o.title, o.price, detail: o.detail);
      }
      return drawn;
    }
    return Article(
      row.title,
      row.price,
      initials: drawn?.initials,
      detail: row.detail ?? drawn?.detail,
      src: row.image ?? drawn?.src,
      alt: drawn?.title == row.title ? drawn?.alt ?? row.title : row.title,
    );
  }

  String title(String id, String text) => _row(id)?.title ?? text;

  /// Une légende ne change que si elle a changé dans la base.
  String detail(String id, String text) {
    final now = _row(id)?.detail;
    return now == null || now == articles[id]?.detail ? text : now;
  }

  String price(String id, String text) {
    final row = _row(id);
    if (row == null || row.cents == null) return text;
    return text.trim() == articles[id]?.price
        ? row.price
        : withAmount(text, row.cents! / 100);
  }

  /// La description d'une photo suit le nom de l'article, s'il a changé dans la base.
  String alt(String id, String text) {
    final now = _row(id)?.title;
    final old = articles[id]?.title;
    if (now == null || old == null || now == old) return text;
    return text.contains(old) ? text.replaceAll(old, now) : now;
  }

  String? src(String id, [String? src]) => _row(id)?.image ?? src;

  /// Le texte où chercher cet article ; rien s'il n'est plus là.
  String text(String id, String text) {
    if (!has(id)) return '';
    final (drawn, now) = (articles[id], article(id));
    if (drawn == null || now == null || identical(drawn, now)) return text;
    var said = text.replaceFirst(drawn.title, now.title);
    if (drawn.detail case final old? when old.isNotEmpty) {
      said = said.replaceFirst(old, now.detail ?? '');
    }
    return drawn.price.isEmpty || now.price.isEmpty
        ? said
        : said.replaceFirst(drawn.price, now.price);
  }

  /// Les articles mis dans la base après le dessin, que [fits] laisse.
  List<Item> added([bool Function(String text)? fits]) {
    final ours = {for (final a in articles.values) a.row};
    return [
      for (final r in _rows)
        if (!ours.contains(r.id) &&
            (fits?.call('${r.title} ${r.detail ?? ''} ${r.price}') ?? true))
          Item(r.id, r.title, r.price, r.detail ?? '', r.image),
    ];
  }

  /// Le nom et le prix du moment, pour une ligne du panier.
  ({String title, String price}) line(String title, String price) {
    bool same(String other) =>
        other.trim().toLowerCase() == title.trim().toLowerCase();
    final known = articles.entries.where((e) => same(e.value.title));
    final row =
        (known.isEmpty ? null : _row(known.first.key)) ??
        _rows.where((r) => same(r.title)).firstOrNull;
    return row == null || row.cents == null
        ? (title: title, price: price)
        : (title: row.title, price: row.price);
  }
}

final catalog = Catalog();

/// Coupe une liste en rangées de [size].
List<List<Item>> rowsOf(List<Item> list, int size) => [
  for (var i = 0; i < list.length; i += size)
    list.sublist(i, i + size > list.length ? list.length : i + size),
];
