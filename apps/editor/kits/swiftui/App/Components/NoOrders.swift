import SwiftUI

/// À la place des commandes, quand le client n'en a pas.
struct NoOrders: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        if server.isOn && account.orders.isEmpty {
            Text(verbatim: account.signedIn ? "Vous n'avez pas encore de commande." : "Connectez-vous pour voir vos commandes.")
                .appText(AppText.body)
                .foregroundStyle(AppColors.of(scheme).muted)
        }
    }
}
