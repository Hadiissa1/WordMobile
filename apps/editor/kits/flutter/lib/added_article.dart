import 'article.dart';

/// La fiche d'une ligne ajoutée par un formulaire : son identifiant est « + »,
/// puis son texte.
Article? addedArticle(String id) {
  if (!id.startsWith('+')) return null;
  final [title, ...rest] = id.substring(1).split('\n');
  final words = title
      .split(RegExp(r'[\s-]+'))
      .where((word) => RegExp(r'^\p{L}', unicode: true).hasMatch(word))
      .toList();
  return Article(
    title,
    '',
    initials: words
        .skip(words.length > 2 ? words.length - 2 : 0)
        .map((word) => word[0].toUpperCase())
        .join(),
    detail: rest.join(' '),
    alt: title,
  );
}
