import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'box_style.dart';

enum InputKind { text, email, password, number, search }

class AppInput extends StatelessWidget {
  const AppInput({
    super.key,
    this.kind = InputKind.text,
    this.label,
    this.placeholder,
    this.controller,
    this.onChanged,
    this.onSubmitted,
    this.box = const BoxStyle(),
  });

  final InputKind kind;
  final String? label;
  final String? placeholder;
  final TextEditingController? controller;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final BoxStyle box;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final radius = BorderRadius.circular(box.radius ?? AppRadius.md);
    final border = OutlineInputBorder(
      borderRadius: radius,
      borderSide: BorderSide(color: c.border),
    );
    return Container(
      width: box.width,
      height: box.height,
      padding: box.padding,
      decoration: BoxDecoration(
        color: box.color ?? c.surface,
        borderRadius: radius,
        border: box.border,
        boxShadow: box.shadow,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 6,
        children: [
          if (label != null)
            Text(label!, style: AppText.caption.copyWith(color: c.text)),
          TextField(
            controller: controller,
            onChanged: onChanged,
            onSubmitted: onSubmitted,
            obscureText: kind == InputKind.password,
            keyboardType: switch (kind) {
              InputKind.email => TextInputType.emailAddress,
              InputKind.number => TextInputType.number,
              _ => TextInputType.text,
            },
            textInputAction: kind == InputKind.search
                ? TextInputAction.search
                : null,
            autofillHints: switch (kind) {
              InputKind.email => const [AutofillHints.email],
              InputKind.password => const [AutofillHints.password],
              _ => null,
            },
            style: AppText.body.copyWith(color: c.text),
            decoration: InputDecoration(
              isDense: true,
              constraints: const BoxConstraints(minHeight: 44),
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 14,
                vertical: 12,
              ),
              hintText: placeholder,
              hintStyle: AppText.body.copyWith(color: c.muted),
              prefixIcon: kind == InputKind.search
                  ? Icon(Icons.search, size: 18, color: c.muted)
                  : null,
              prefixIconConstraints: const BoxConstraints(minWidth: 40),
              enabledBorder: border,
              focusedBorder: border.copyWith(
                borderSide: BorderSide(color: c.primary),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
