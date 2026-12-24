import 'articles.dart';
import 'money.dart';

class Article {
  const Article(this.title, this.price, {this.initials, this.detail, this.src, this.alt});

  final String title;
  final String price;
  final String? initials;
  final String? detail;

  /// Photo de l'article : son adresse et sa description.
  final String? src;
  final String? alt;
}

/// La fiche d'un article : celui qu'on a touché ([id]), dans une fiche dessinée
/// pour un autre ([drawnId]).
class Sheet {
  Sheet(this.drawnId, String id) : id = _find(id) == null ? drawnId : id;

  final String drawnId;
  final String id;

  static Article? _find(String id) => articles[id];

  Article get open => _find(id)!;
  bool get _same => id == drawnId;

  /// Un texte du dessin, pour l'article ouvert.
  String show(String text) {
    if (_same) return text;
    final drawn = articles[drawnId]!;
    final said = text.replaceAll(RegExp(r'\s+'), ' ').trim();
    if (said == drawn.title) return open.title;
    if (said == drawn.detail) return open.detail ?? '';
    if (said == drawn.initials) return open.initials ?? '';
    return open.price.isEmpty ? text : withAmount(text, amountOf(open.price));
  }

  /// Photo de l'article, ou celle du dessin.
  String? src([String? src]) => _same || open.alt == null ? src : open.src;
  String alt(String alt) => _same ? alt : open.alt ?? alt;

  /// Chaque article a son favori.
  String saved(String name) => _same ? name : '$name/$id';
}
