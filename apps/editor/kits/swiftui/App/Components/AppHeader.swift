import SwiftUI

struct HeaderAction {
    let icon: String
    let label: String
    /// Un cœur ou un signet qui s'allume, au lieu d'un bouton.
    var toggle: ToggleKind?
    /// Nom sous lequel il reste sur le téléphone.
    var saved: String?
    var action: () -> Void = {}
}

struct AppHeader: View {
    let title: String
    var onBack: (() -> Void)?
    var actions: [HeaderAction] = []
    var ink: Color?
    var box = BoxStyle()
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let c = AppColors.of(scheme)
        let color = ink ?? c.text
        HStack(spacing: 0) {
            if let onBack { button("chevron.left", "Retour", color, onBack) }
            Text(verbatim: title)
                .appText(AppText.subtitle)
                .foregroundStyle(color)
                .lineLimit(1)
                .padding(.horizontal, 4)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
            ForEach(actions.indices, id: \.self) { i in
                if let toggle = actions[i].toggle {
                    AppToggle(kind: toggle, label: actions[i].label, color: color, name: actions[i].saved)
                        .padding(EdgeInsets(x: 4, y: 10))
                } else {
                    button(actions[i].icon, actions[i].label, color, actions[i].action)
                }
            }
        }
        .box(box, color: c.surface, padding: EdgeInsets(x: 8), minHeight: 56)
        .overlay(alignment: .bottom) {
            if box.border == nil { Line(color: c.border) }
        }
    }

    private func button(_ icon: String, _ label: String, _ color: Color, _ action: @escaping () -> Void) -> some View {
        AppIcon(icon, color: color)
            .padding(EdgeInsets(x: 4, y: 10))
            .tap(label: label, action: action)
    }
}
