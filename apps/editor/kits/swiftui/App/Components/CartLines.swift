import SwiftUI

/// Les articles ajoutés depuis l'application, sous ceux du design.
struct CartLines: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let c = AppColors.of(scheme)
        let added = cart.added
        if cart.isEmpty {
            Text(verbatim: "Votre panier est vide.").appText(AppText.body).foregroundStyle(c.muted)
        } else if !added.isEmpty {
            VStack(spacing: 0) {
                ForEach(added, id: \.id) { row($0, c) }
            }
        }
    }

    private func row(_ line: CartLine, _ c: AppColors) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: line.title).appText(AppText.body)
                Text(verbatim: line.option.map { "\($0), quantité \(line.quantity)" } ?? "Quantité \(line.quantity)").appText(AppText.caption).foregroundStyle(c.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(verbatim: withAmount(line.price, amountOf(line.price) * Double(line.quantity))).appText(AppText.body)
            AppIcon("trash", size: 20, color: c.muted)
                .padding(8)
                .tap(label: "Retirer \(line.title)") { cart.change(line.id, by: 0) }
        }
        .padding(.vertical, 8)
        .overlay(alignment: .top) { Line(color: c.border) }
    }
}
