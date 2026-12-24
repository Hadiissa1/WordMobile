import 'articles.dart';
import 'catalog.dart';
import 'money.dart';

class Article {
  const Article(
    this.title,
    this.price, {
    this.initials,
    this.detail,
    this.src,
    this.alt,
    this.row,
    this.order = false,
  });

  final String title;
  final String price;
  final String? initials;
  final String? detail;

  /// Photo de l'article : son adresse et sa description.
  final String? src;
  final String? alt;

  /// Son identifiant dans la table `articles`.
  final String? row;

  /// Une commande d'exemple.
  final bool order;
}

/// La fiche d'un article : celui qu'on a touché ([id]), dans une fiche dessinée
/// pour un autre ([drawnId]), au nom et au prix de la base.
class Sheet {
  Sheet(this.drawnId, String id) : id = _find(id) == null ? drawnId : id;

  final String drawnId;
  final String id;

  static Article? _find(String id) => catalog.article(id);

  Article get _drawn => articles[drawnId]!;
  Article get open => _find(id) ?? _drawn;
  bool get _same => id == drawnId;

  /// Un texte du dessin, pour l'article ouvert.
  String show(String text) {
    final (drawn, open) = (_drawn, this.open);
    if (identical(open, drawn)) return text;
    final said = text.replaceAll(RegExp(r'\s+'), ' ').trim();
    if (said == drawn.title) return open.title;
    if (said == drawn.detail) return open.detail ?? '';
    if (said == drawn.initials) return open.initials ?? '';
    if (said == drawn.price) return open.price;
    return open.price.isEmpty ? text : withAmount(text, amountOf(open.price));
  }

  /// Photo de l'article, ou celle du dessin.
  String? src([String? src]) =>
      open.src ?? (_same || open.alt == null ? src : null);
  String alt(String alt) => _same ? alt : open.alt ?? alt;

  /// Chaque article a son favori.
  String saved(String name) => _same ? name : '$name/$id';
}
