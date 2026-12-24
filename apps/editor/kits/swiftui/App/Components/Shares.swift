import SwiftUI

extension View {
    /// Part de la place que prend cet élément dans un `Shares`.
    func share(_ part: CGFloat) -> some View {
        layoutValue(key: Part.self, value: part)
    }
}

private struct Part: LayoutValueKey {
    static let defaultValue: CGFloat = 0
}

/// Une ligne ou une colonne que ses éléments se partagent en parts inégales.
/// Ceux qui n'ont pas de part gardent leur taille.
struct Shares: Layout {
    enum Align: CGFloat {
        case start = 0, center = 0.5, end = 1
    }

    var axis = Axis.horizontal
    var align = Align.start
    var spacing: CGFloat = 0

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) -> CGSize {
        let across = axis == .horizontal ? proposal.height : proposal.width
        let given = axis == .horizontal ? proposal.width : proposal.height
        let lengths = self.lengths(given, across, subviews)
        let widest = zip(subviews, lengths).map { depth($0.sizeThatFits(propose($1, across))) }.max() ?? 0
        let length = given ?? lengths.reduce(gaps(subviews), +)
        return axis == .horizontal ? CGSize(width: length, height: widest) : CGSize(width: widest, height: length)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) {
        let across = depth(bounds.size)
        var at: CGFloat = 0
        for (view, length) in zip(subviews, lengths(self.length(bounds.size), across, subviews)) {
            let size = propose(length, across)
            let free = (across - depth(view.sizeThatFits(size))) * align.rawValue
            let point = axis == .horizontal ? CGPoint(x: bounds.minX + at, y: bounds.minY + free) : CGPoint(x: bounds.minX + free, y: bounds.minY + at)
            view.place(at: point, anchor: .topLeading, proposal: size)
            at += length + spacing
        }
    }

    /// Longueur de chaque élément, dans le sens de l'axe.
    private func lengths(_ given: CGFloat?, _ across: CGFloat?, _ subviews: Subviews) -> [CGFloat] {
        let natural = subviews.map { length($0.sizeThatFits(propose(nil, across))) }
        guard let given else { return natural }
        let parts = subviews.map { $0[Part.self] }
        let fixed = zip(natural, parts).reduce(0) { $0 + ($1.1 > 0 ? 0 : $1.0) }
        let free = max(0, given - gaps(subviews) - fixed)
        let total = max(parts.reduce(0, +), 0.001)
        return zip(natural, parts).map { $1 > 0 ? free * $1 / total : $0 }
    }

    private func gaps(_ subviews: Subviews) -> CGFloat { spacing * CGFloat(max(0, subviews.count - 1)) }
    private func length(_ size: CGSize) -> CGFloat { axis == .horizontal ? size.width : size.height }
    private func depth(_ size: CGSize) -> CGFloat { axis == .horizontal ? size.height : size.width }
    private func propose(_ length: CGFloat?, _ depth: CGFloat?) -> ProposedViewSize {
        axis == .horizontal ? ProposedViewSize(width: length, height: depth) : ProposedViewSize(width: depth, height: length)
    }
}
