import 'package:material_ui/material_ui.dart';

import '../account.dart';
import '../server.dart';
import '../theme.dart';

/// À la place des commandes, quand le client n'en a pas.
class NoOrders extends StatelessWidget {
  const NoOrders({super.key});

  @override
  Widget build(BuildContext context) {
    if (!online || account.orders.isNotEmpty) return const SizedBox.shrink();
    return Text(
      account.signedIn
          ? 'Vous n’avez pas encore de commande.'
          : 'Connectez-vous pour voir vos commandes.',
      style: AppText.body.copyWith(color: AppColors.of(context).muted),
    );
  }
}
