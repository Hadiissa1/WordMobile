import 'saved.dart';

/// [i] : son rang parmi toutes les lignes du formulaire. [article] : ce que sa
/// fiche ouvre.
typedef AddedLine = ({int i, String title, String detail, String article});

/// Un long numéro (carte, compte) ne garde que ses quatre derniers chiffres.
String _tidy(String text) => text
    .trim()
    .replaceAll(RegExp(r'\s+'), ' ')
    .replaceAllMapped(RegExp(r'\d(?:[ -]?\d){11,}'), (match) {
      final digits = match[0]!.replaceAll(RegExp(r'\D'), '');
      return '•••• ${digits.substring(digits.length - 4)}';
    });

/// Les lignes qu'un formulaire a ajoutées à une liste. [shows] : celles que la
/// recherche laisse.
class Added {
  const Added(this.form, [this.shows]);

  final String form;
  final bool Function(String text)? shows;

  String get _name => 'added/$form';

  List<AddedLine> get lines => [
    for (final (i, text) in saved.texts(_name).indexed)
      if (shows?.call(text) ?? true)
        (
          i: i,
          title: text.split('\n').first,
          detail: text.split('\n').skip(1).join(' '),
          article: '+$text',
        ),
  ];

  /// Le premier texte est le titre ; sans lui, rien n'est ajouté.
  void add(List<String> texts) {
    final [title, ...rest] = texts.map(_tidy).toList();
    if (title.isEmpty) return;
    final detail = rest.where((text) => text.isNotEmpty).join(', ');
    saved[_name] = [...saved.texts(_name), '$title\n$detail'];
  }

  void remove(int i) => saved[_name] = saved.texts(_name)..removeAt(i);
}
