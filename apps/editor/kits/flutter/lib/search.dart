const _accents = {
  'à': 'a', 'á': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'å': 'a', 'ç': 'c', //
  'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e', 'ì': 'i', 'í': 'i', 'î': 'i', //
  'ï': 'i', 'ñ': 'n', 'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', //
  'ù': 'u', 'ú': 'u', 'û': 'u', 'ü': 'u', 'ý': 'y', 'ÿ': 'y',
};
final _accent = RegExp('[${_accents.keys.join()}]');
final _separators = RegExp('[\\s.,;:!?\'’"«»()/+-]+');
final _marks = RegExp('[\u0300-\u036f]');

/// Sans accents ni majuscules, coupé en mots.
List<String> _words(String text) => text
    .toLowerCase()
    .replaceAll(_marks, '')
    .replaceAllMapped(_accent, (m) => _accents[m[0]]!)
    .split(_separators)
    .where((word) => word.isNotEmpty)
    .toList();

String _stem(String word) => word.length > 3 && RegExp(r'[sx]$').hasMatch(word)
    ? word.substring(0, word.length - 1)
    : word;

/// Chaque mot cherché commence un mot du texte ; « Pizzas » trouve « pizza ».
bool matches(String text, String query) {
  final words = _words(text);
  return _words(query).every((q) => words.any((w) => w.startsWith(_stem(q))));
}

/// Cherche dans les éléments d'un écran ([texts] : nom → textes où chercher).
/// Une demande vide montre tout ; plusieurs demandes s'ajoutent.
class Search {
  Search(List<String> queries, Map<String, String> texts)
    : _asked = queries.where((q) => q.trim().isNotEmpty).toList() {
    for (final MapEntry(key: name, value: text) in texts.entries) {
      if (fits(text)) _shown.add(name);
    }
  }

  final List<String> _asked;
  final _shown = <String>{};

  /// Vrai pour un texte que les demandes laissent.
  bool fits(String text) => _asked.every((q) => matches(text, q));

  /// Vrai si l'un de ces éléments reste affiché.
  bool shows(List<String> names) => names.any(_shown.contains);

  /// On cherche, et rien ne reste.
  bool get none => _asked.isNotEmpty && _shown.isEmpty;
}
