import 'package:material_ui/material_ui.dart';

import '../added.dart';
import '../theme.dart';

/// Les lignes ajoutées par un formulaire, sous celles du design.
class AddedLines extends StatelessWidget {
  const AddedLines(this.added, {super.key});

  final Added added;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final l in added.lines)
          Container(
            padding: const EdgeInsets.symmetric(vertical: 8),
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: c.border)),
            ),
            child: Row(
              spacing: 12,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(l.title, style: AppText.body),
                      if (l.detail.isNotEmpty)
                        Text(
                          l.detail,
                          style: AppText.caption.copyWith(color: c.muted),
                        ),
                    ],
                  ),
                ),
                Semantics(
                  button: true,
                  label: 'Retirer ${l.title}',
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () => added.remove(l.i),
                    child: Padding(
                      padding: const EdgeInsets.all(8),
                      child: Icon(
                        Icons.delete_outline,
                        size: 20,
                        color: c.muted,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
