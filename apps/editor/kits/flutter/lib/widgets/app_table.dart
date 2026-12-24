import 'package:material_ui/material_ui.dart';

import '../theme.dart';

class AppTable extends StatelessWidget {
  const AppTable({
    super.key,
    required this.columns,
    required this.rows,
    this.ink,
  });

  final List<String> columns;
  final List<List<String>> rows;
  final Color? ink;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    Widget row(List<String> cells, TextStyle style) => Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final cell in cells)
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
              child: Text(cell, style: style),
            ),
          ),
      ],
    );
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        row(columns, AppText.caption.copyWith(color: c.muted)),
        for (final cells in rows)
          DecoratedBox(
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: c.border)),
            ),
            child: row(cells, AppText.body.copyWith(color: ink ?? c.text)),
          ),
      ],
    );
  }
}
