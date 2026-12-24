import SwiftUI

/// Ce qu'un écran montre : son contenu, ou un de ses états.
enum ScreenStatus {
    case ready, loading, empty, error
}

/// Le cadre d'un écran : à l'abri de l'encoche, clair ou sombre si le design
/// l'impose, sinon comme le téléphone. Un écran `fit` remplit le téléphone, et
/// défile seulement sur un plus petit.
struct AppScreen<Content: View>: View {
    var theme: ColorScheme?
    var fit = false
    @ViewBuilder let content: (AppColors) -> Content
    @Environment(\.colorScheme) private var phone

    var body: some View {
        let scheme = theme ?? phone
        let c = AppColors.of(scheme)
        Group {
            if fit {
                GeometryReader { space in
                    ScrollView {
                        FillLayout(height: space.size.height) { content(c) }
                    }
                    .scrollBounceBehavior(.basedOnSize)
                }
            } else {
                content(c)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .font(AppText.body.font)
        .foregroundStyle(c.text)
        .background(c.background.ignoresSafeArea())
        .environment(\.colorScheme, scheme)
        .preferredColorScheme(theme)
    }
}

/// Donne au contenu la hauteur de l'écran, ou plus s'il en a besoin.
private struct FillLayout: Layout {
    let height: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.replacingUnspecifiedDimensions().width
        let natural = subviews.map { $0.sizeThatFits(ProposedViewSize(width: width, height: nil)).height }.max() ?? 0
        return CGSize(width: width, height: max(height, natural))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for view in subviews {
            view.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size))
        }
    }
}
