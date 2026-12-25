import 'money.dart';
import 'saved.dart';

/// Ce qu'on a choisi ou tapé, gardé en validant, et redit par les pages d'après.
class Answers {
  void keep(Map<String, String> answers) {
    for (final MapEntry(:key, :value) in answers.entries) {
      saved['answers/$key'] = value;
    }
  }

  String read(String name) => switch (saved['answers/$name']) {
    final String kept => kept,
    _ => '',
  };

  /// [drawn] est la réponse écrite dans le dessin : celle gardée sous [name] la
  /// remplace.
  String say(String text, String name, String drawn) {
    final said = switch (saved['answers/$name']) {
      final String kept => kept.trim(),
      _ => '',
    };
    if (said.isEmpty) return text;
    if (!isPriced(drawn)) return text.replaceFirst(drawn, said);
    if (!said.contains(RegExp(r'\d'))) return text;
    return text.replaceFirst(drawn, withAmount(drawn, amountOf('$said €')));
  }
}

final answers = Answers();
