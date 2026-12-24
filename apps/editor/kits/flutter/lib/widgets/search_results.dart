import 'package:material_ui/material_ui.dart';

import '../search.dart';
import '../theme.dart';

/// Un élément d'une autre page, que la recherche trouve aussi.
class OtherPage {
  const OtherPage({
    required this.title,
    required this.page,
    required this.text,
    required this.onTap,
  });

  final String title;
  final String page;
  final String text;
  final VoidCallback onTap;
}

/// Sous la recherche : dit que rien n'est trouvé ici, et ce qui l'est dans les
/// autres pages.
class SearchResults extends StatelessWidget {
  const SearchResults({
    super.key,
    this.query = '',
    required this.none,
    this.others = const [],
  });

  final String query;
  final bool none;
  final List<OtherPage> others;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final asked = query.trim();
    final found = asked.isEmpty
        ? const <OtherPage>[]
        : others.where((o) => matches(o.text, asked)).take(5).toList();
    return Semantics(
      liveRegion: true,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          if (none)
            Text(
              asked.isEmpty
                  ? 'Aucun résultat.'
                  : 'Aucun résultat ici pour « $asked ».',
              style: AppText.body.copyWith(color: c.muted),
            ),
          if (found.isNotEmpty)
            Text(
              'Dans les autres pages',
              style: AppText.caption.copyWith(color: c.muted),
            ),
          for (final o in found)
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: o.onTap,
              child: Container(
                constraints: const BoxConstraints(minHeight: 44),
                padding: const EdgeInsets.only(top: 8),
                decoration: BoxDecoration(
                  border: Border(top: BorderSide(color: c.border)),
                ),
                child: Row(
                  spacing: 8,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            o.title,
                            style: AppText.body.copyWith(color: c.text),
                          ),
                          Text(
                            o.page,
                            style: AppText.caption.copyWith(color: c.muted),
                          ),
                        ],
                      ),
                    ),
                    Icon(Icons.chevron_right, size: 20, color: c.muted),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
