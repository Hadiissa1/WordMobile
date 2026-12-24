import 'package:material_ui/material_ui.dart';

import '../cart.dart';
import '../money.dart';
import '../theme.dart';

/// Les articles ajoutés depuis l'application, sous ceux du design.
class CartLines extends StatelessWidget {
  const CartLines({super.key});

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    if (cart.empty) {
      return Text(
        'Votre panier est vide.',
        style: AppText.body.copyWith(color: c.muted),
      );
    }
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final l in cart.added)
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
                      Text(
                        l.option == null
                            ? 'Quantité ${l.quantity}'
                            : '${l.option}, quantité ${l.quantity}',
                        style: AppText.caption.copyWith(color: c.muted),
                      ),
                    ],
                  ),
                ),
                Text(
                  withAmount(l.price, amountOf(l.price) * l.quantity),
                  style: AppText.body,
                ),
                Semantics(
                  button: true,
                  label: 'Retirer ${l.title}',
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () => cart.change(l.id, 0),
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
