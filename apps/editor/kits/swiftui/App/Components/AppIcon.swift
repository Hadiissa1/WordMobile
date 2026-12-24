import SwiftUI

/// Une icône d'Apple (SF Symbols), dans un carré de `size` points.
struct AppIcon: View {
    let name: String
    var size: CGFloat = 24
    var color: Color?
    @Environment(\.colorScheme) private var scheme

    init(_ name: String, size: CGFloat = 24, color: Color? = nil) {
        self.name = name
        self.size = size
        self.color = color
    }

    var body: some View {
        Image(systemName: name)
            .resizable()
            .scaledToFit()
            .fontWeight(.medium)
            .foregroundStyle(color ?? AppColors.of(scheme).text)
            .frame(width: size * 0.84, height: size * 0.84)
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}
