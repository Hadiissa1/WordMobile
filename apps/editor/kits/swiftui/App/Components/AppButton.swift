import SwiftUI

enum ButtonVariant {
    case primary, secondary, ghost
}

struct AppButton: View {
    let label: String
    var variant = ButtonVariant.primary
    var icon: String?
    /// Couleur du texte et de l'icône, à la place de celle de la variante.
    var ink: Color?
    var box = BoxStyle()
    var press: MotionToken?
    var action: () -> Void = {}
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let c = AppColors.of(scheme)
        let color = ink ?? text(c)
        HStack(spacing: 8) {
            if let icon { AppIcon(icon, size: 18, color: color) }
            Text(verbatim: label)
                .appText(AppText.button)
                .foregroundStyle(color)
                .multilineTextAlignment(.center)
        }
        .box(
            box,
            color: fill(c),
            radius: AppRadius.md,
            border: variant == .secondary ? AppBorder(color: c.border) : nil,
            padding: EdgeInsets(x: 16),
            minHeight: 44
        )
        .tap(press: press, action: action)
    }

    private func text(_ c: AppColors) -> Color {
        switch variant {
        case .primary: c.onPrimary
        case .secondary: c.text
        case .ghost: c.primary
        }
    }

    private func fill(_ c: AppColors) -> Color {
        switch variant {
        case .primary: c.primary
        case .secondary: c.surface
        case .ghost: .clear
        }
    }
}
