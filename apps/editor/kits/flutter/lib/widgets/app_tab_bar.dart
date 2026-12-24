import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'box_style.dart';

class AppTab {
  const AppTab(this.icon, this.label, [this.onTap]);

  final IconData icon;
  final String label;
  final VoidCallback? onTap;
}

class AppTabBar extends StatelessWidget {
  const AppTabBar({
    super.key,
    required this.tabs,
    this.active = 0,
    this.box = const BoxStyle(),
  });

  final List<AppTab> tabs;
  final int active;
  final BoxStyle box;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Container(
      width: box.width,
      height: box.height,
      constraints: const BoxConstraints(minHeight: 64),
      padding: box.padding,
      decoration: BoxDecoration(
        color: box.color ?? c.surface,
        border: box.border ?? Border(top: BorderSide(color: c.border)),
        borderRadius: box.radius == null
            ? null
            : BorderRadius.circular(box.radius!),
        boxShadow: box.shadow,
      ),
      child: Row(
        children: [
          for (final (i, tab) in tabs.indexed)
            Expanded(child: _tab(tab, i == active, c)),
        ],
      ),
    );
  }

  Widget _tab(AppTab tab, bool selected, AppColors c) {
    final color = selected ? c.primary : c.muted;
    return Semantics(
      button: true,
      selected: selected,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: tab.onTap ?? () {},
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            spacing: 2,
            children: [
              Icon(tab.icon, size: 22, color: color),
              Text(
                tab.label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.caption.copyWith(color: color),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
