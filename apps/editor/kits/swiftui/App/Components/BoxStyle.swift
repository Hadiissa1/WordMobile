import SwiftUI

/// Ce qu'un écran change à l'aspect d'un composant.
struct BoxStyle {
    var color: Color?
    var radius: CGFloat?
    var border: AppBorder?
    var shadow: AppShadow?
    var padding: EdgeInsets?
    var width: CGFloat?
    var height: CGFloat?
    /// Toute la largeur, ou toute la hauteur, que laisse l'écran.
    var fillWidth = false
    var fillHeight = false
}

struct AppBorder {
    let color: Color
    var width: CGFloat = 1
}

enum AppShadow {
    case sm, md, lg
}

extension EdgeInsets {
    init(all: CGFloat) {
        self.init(top: all, leading: all, bottom: all, trailing: all)
    }

    init(x: CGFloat = 0, y: CGFloat = 0) {
        self.init(top: y, leading: x, bottom: y, trailing: x)
    }
}

extension View {
    func appBorder(_ color: Color, width: CGFloat = 1, radius: CGFloat = 0) -> some View {
        overlay(RoundedRectangle(cornerRadius: radius).strokeBorder(color, lineWidth: width))
    }

    @ViewBuilder
    func appShadow(_ shadow: AppShadow?) -> some View {
        switch shadow {
        case .sm: self.shadow(color: .black.opacity(0.1), radius: 1.5, y: 1)
        case .md: self.shadow(color: .black.opacity(0.1), radius: 5, y: 4)
        case .lg: self.shadow(color: .black.opacity(0.16), radius: 14, y: 12)
        case nil: self
        }
    }

    /// Espace intérieur, taille, fond, bordure et ombre d'un composant.
    func box(
        _ box: BoxStyle,
        color: Color = .clear,
        radius: CGFloat = 0,
        border: AppBorder? = nil,
        padding: EdgeInsets = EdgeInsets(),
        minHeight: CGFloat? = nil,
        alignment: Alignment = .center
    ) -> some View {
        let radius = box.radius ?? radius
        let border = box.border ?? border
        return self
            .padding(box.padding ?? padding)
            .frame(
                maxWidth: box.fillWidth ? .infinity : nil,
                minHeight: box.height == nil ? minHeight : nil,
                maxHeight: box.fillHeight ? .infinity : nil,
                alignment: alignment
            )
            .frame(width: box.width, height: box.height, alignment: alignment)
            .background(box.color ?? color, in: RoundedRectangle(cornerRadius: radius))
            .appBorder(border?.color ?? .clear, width: border?.width ?? 0, radius: radius)
            .appShadow(box.shadow)
    }
}

/// Trait fin entre deux éléments.
struct Line: View {
    let color: Color

    var body: some View {
        Rectangle().fill(color).frame(height: 1)
    }
}
