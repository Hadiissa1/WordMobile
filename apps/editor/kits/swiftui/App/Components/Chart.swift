import SwiftUI

enum ChartKind {
    case bar, line, area, donut
}

struct ChartPoint {
    let label: String
    let value: Double
    var color: Color?

    init(_ label: String, _ value: Double, _ color: Color? = nil) {
        self.label = label
        self.value = value
        self.color = color
    }
}

/// Graphique ; il remplit la hauteur que lui donne l'écran. `alt` dit ce qu'il montre.
struct Chart: View {
    let kind: ChartKind
    let data: [ChartPoint]
    let alt: String
    var color: Color?
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let c = AppColors.of(scheme)
        Group {
            if kind == .donut {
                donut(c)
            } else {
                axes(c)
            }
        }
        .accessibilityElement()
        .accessibilityLabel(alt)
        .accessibilityAddTraits(.isImage)
    }

    /// Couleurs des parts d'un anneau, lisibles aussi par une personne daltonienne.
    private static let light: [UInt32] = [
        0x257DE0FF, 0xF47230FF, 0x00B894FF, 0xF2A600FF, 0xEE7FACFF, 0x008A17FF, 0x6A4CE2FF, 0xEC4647FF,
    ]
    private static let dark: [UInt32] = [
        0x338CEDFF, 0xE76624FF, 0x00A888FF, 0xD28E05FF, 0xE24D8BFF, 0x0AAC23FF, 0x9887EFFF, 0xEB6263FF,
    ]

    /// 1234.5 → « 1 234,5 ».
    private func format(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(0...2)).locale(Locale(identifier: "fr_FR")))
    }

    private func small(_ text: String, _ color: Color) -> some View {
        Text(verbatim: text).appText(AppText.caption).foregroundStyle(color).lineLimit(1)
    }

    private func axes(_ c: AppColors) -> some View {
        let top = data.map(\.value).max() ?? 0
        let max = top > 0 ? top : 1
        // Beaucoup de points : un nom sur deux, sur trois...
        let every = (data.count + 6) / 7
        return VStack(alignment: .leading, spacing: 6) {
            small("max. \(format(max))", c.muted)
            Canvas { context, size in
                plot(context, size, max, color ?? c.primary)
            }
            .overlay(alignment: .top) { Line(color: c.border) }
            .overlay(alignment: .bottom) { Line(color: c.border) }
            HStack(spacing: 0) {
                ForEach(Array(stride(from: 0, to: data.count, by: every)), id: \.self) { i in
                    small(data[i].label, c.muted).frame(maxWidth: .infinity)
                }
            }
        }
    }

    private func plot(_ context: GraphicsContext, _ size: CGSize, _ max: Double, _ color: Color) {
        let step = size.width / CGFloat(data.count)
        let points = data.enumerated().map { i, d in
            CGPoint(x: (CGFloat(i) + 0.5) * step, y: (1 - d.value / max) * size.height)
        }
        if kind == .bar {
            for (point, d) in zip(points, data) {
                let bar = CGRect(x: point.x - step * 0.31, y: point.y, width: step * 0.62, height: size.height - point.y)
                let path = UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4).path(in: bar)
                context.fill(path, with: .color(d.color ?? color))
            }
            return
        }
        var line = Path()
        line.addLines(points)
        if kind == .area, let first = points.first, let last = points.last {
            var area = line
            area.addLine(to: CGPoint(x: last.x, y: size.height))
            area.addLine(to: CGPoint(x: first.x, y: size.height))
            area.closeSubpath()
            context.fill(area, with: .color(color.opacity(0.18)))
        }
        context.stroke(line, with: .color(color), style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
        guard data.count <= 14 else { return }
        for (point, d) in zip(points, data) {
            let dot = CGRect(x: point.x - 4, y: point.y - 4, width: 8, height: 8)
            context.fill(Path(ellipseIn: dot), with: .color(d.color ?? color))
        }
    }

    private func donut(_ c: AppColors) -> some View {
        let parts = (scheme == .dark ? Self.dark : Self.light).map { Color(rgba: $0) }
        let colors = data.enumerated().map { i, d in d.color ?? (i < parts.count ? parts[i] : c.muted) }
        return HStack(spacing: 16) {
            Canvas { context, size in
                ring(context, size, colors, c.border)
            }
            VStack(spacing: 6) {
                ForEach(data.indices, id: \.self) { i in
                    HStack(spacing: 8) {
                        RoundedRectangle(cornerRadius: 3).fill(colors[i]).frame(width: 10, height: 10)
                        small(data[i].label, c.muted).frame(maxWidth: .infinity, alignment: .leading)
                        small(format(data[i].value), c.text).layoutPriority(1)
                    }
                }
            }
        }
    }

    private func ring(_ context: GraphicsContext, _ size: CGSize, _ colors: [Color], _ track: Color) {
        let unit = min(size.width, size.height) / 100
        let center = CGPoint(x: size.width / 2, y: size.height / 2)
        func arc(_ from: Double, _ to: Double, _ color: Color) {
            var path = Path()
            path.addArc(
                center: center,
                radius: 38 * unit,
                startAngle: .degrees(from * 360 - 90),
                endAngle: .degrees(to * 360 - 90),
                clockwise: false
            )
            context.stroke(path, with: .color(color), lineWidth: 16 * unit)
        }
        arc(0, 1, track)
        let total = data.reduce(0) { $0 + $1.value }
        guard total > 0 else { return }
        let gap = data.filter { $0.value > 0 }.count > 1 ? 0.008 : 0
        var from = 0.0
        for (d, color) in zip(data, colors) {
            let share = d.value / total
            if share > gap { arc(from, from + share - gap, color) }
            from += share
        }
    }
}
