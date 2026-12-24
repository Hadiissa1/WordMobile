import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// Les messages envoyés depuis cet écran, à droite. Le dernier vient à l'écran.
class Sent extends StatefulWidget {
  const Sent(this.messages, {super.key});

  final List<String> messages;

  @override
  State<Sent> createState() => _SentState();
}

class _SentState extends State<Sent> {
  int _seen = 0;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    if (widget.messages.length != _seen) {
      _seen = widget.messages.length;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        Scrollable.ensureVisible(
          this.context,
          alignment: 1,
          duration: const Duration(milliseconds: 200),
        );
      });
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      mainAxisSize: MainAxisSize.min,
      spacing: 8,
      children: [
        for (final message in widget.messages)
          FractionallySizedBox(
            widthFactor: 0.82,
            child: Align(
              alignment: Alignment.centerRight,
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: c.primary,
                  borderRadius: BorderRadius.circular(18),
                ),
                child: Text(
                  message,
                  style: AppText.body.copyWith(color: c.onPrimary),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
